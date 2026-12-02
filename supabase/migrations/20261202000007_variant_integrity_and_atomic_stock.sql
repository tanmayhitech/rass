-- ============================================================================
-- Migration: 20261202000007_variant_integrity_and_atomic_stock.sql
-- Description:
--   1. Enforce strict available stock (on_hand - reserved) and active-variant
--      checks inside deduct_inventory_atomic and adjust_inventory_atomic.
--   2. Add create_order_atomic to insert orders, order_items, and deduct
--      multi-item inventory in one single PostgreSQL transaction (no deadlocks).
--   3. Scope variant SKU lookups in fail_payment_and_release_atomic strictly by
--      (product_variant_id, product_id_snapshot, sku_snapshot).
-- ============================================================================

CREATE OR REPLACE FUNCTION adjust_inventory_atomic(
    p_variant_id TEXT,
    p_delta INT,
    p_movement_type TEXT DEFAULT 'inventory_adjustment',
    p_reference_id TEXT DEFAULT 'MANUAL-ADJ',
    p_notes TEXT DEFAULT 'Admin inventory adjustment'
)
RETURNS JSONB AS $$
DECLARE
    v_item inventory_items%ROWTYPE;
    v_available INT;
    v_new_qty INT;
BEGIN
    SELECT * INTO v_item
    FROM inventory_items
    WHERE variant_id = p_variant_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'message', 'Inventory item not found for variant ' || p_variant_id);
    END IF;

    v_available := COALESCE(v_item.quantity_on_hand, 0) - GREATEST(0, COALESCE(v_item.quantity_reserved, 0));
    IF p_delta < 0 AND (v_available + p_delta) < 0 THEN
        RETURN jsonb_build_object(
            'success', false,
            'message', 'Insufficient unreserved stock: available ' || GREATEST(0, v_available) || ', requested delta ' || p_delta
        );
    END IF;

    v_new_qty := COALESCE(v_item.quantity_on_hand, 0) + p_delta;
    IF v_new_qty < 0 THEN
        RETURN jsonb_build_object(
            'success', false,
            'message', 'Insufficient stock: available ' || COALESCE(v_item.quantity_on_hand, 0) || ', requested delta ' || p_delta
        );
    END IF;

    UPDATE inventory_items
    SET quantity_on_hand = v_new_qty,
        updated_at = NOW()
    WHERE id = v_item.id;

    INSERT INTO inventory_movements (
        inventory_item_id,
        movement_type,
        quantity_change,
        quantity_after,
        reference_id,
        notes
    ) VALUES (
        v_item.id,
        p_movement_type,
        p_delta,
        v_new_qty,
        p_reference_id,
        p_notes
    );

    RETURN jsonb_build_object('success', true, 'newQuantity', v_new_qty);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION deduct_inventory_atomic(
    p_order_id TEXT,
    p_variant_id TEXT,
    p_quantity INT
)
RETURNS JSONB AS $$
DECLARE
    v_item inventory_items%ROWTYPE;
    v_is_active BOOLEAN;
    v_available INT;
    v_new_on_hand INT;
    v_new_reserved INT;
BEGIN
    IF p_quantity IS NULL OR p_quantity <= 0 THEN
        RETURN jsonb_build_object('success', false, 'message', 'Invalid deduction quantity.');
    END IF;

    SELECT pv.is_active INTO v_is_active
    FROM product_variants pv
    WHERE pv.id = p_variant_id;

    IF NOT FOUND OR v_is_active IS FALSE THEN
        RETURN jsonb_build_object('success', false, 'message', 'Variant is inactive or does not exist.');
    END IF;

    SELECT * INTO v_item
    FROM inventory_items
    WHERE variant_id = p_variant_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'message', 'Variant inventory not found');
    END IF;

    v_available := COALESCE(v_item.quantity_on_hand, 0) - GREATEST(0, COALESCE(v_item.quantity_reserved, 0));
    IF v_available < p_quantity THEN
        RETURN jsonb_build_object(
            'success', false,
            'message', 'Insufficient stock available. Requested: ' || p_quantity || ', Available: ' || GREATEST(0, v_available)
        );
    END IF;

    v_new_on_hand := COALESCE(v_item.quantity_on_hand, 0) - p_quantity;
    v_new_reserved := GREATEST(0, COALESCE(v_item.quantity_reserved, 0) - p_quantity);

    UPDATE inventory_items
    SET quantity_on_hand = v_new_on_hand,
        quantity_reserved = v_new_reserved,
        updated_at = NOW()
    WHERE id = v_item.id;

    INSERT INTO inventory_movements (
        inventory_item_id,
        movement_type,
        quantity_change,
        quantity_after,
        reference_id,
        notes
    ) VALUES (
        v_item.id,
        'order_deduction',
        -p_quantity,
        v_new_on_hand,
        p_order_id,
        'Order payment initialized and stock deducted atomically'
    );

    RETURN jsonb_build_object('success', true, 'message', 'Stock deducted successfully', 'newQuantity', v_new_on_hand);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION create_order_atomic(
    p_order JSONB,
    p_items JSONB
)
RETURNS JSONB AS $$
DECLARE
    v_order_id TEXT;
    v_agg RECORD;
    v_inv inventory_items%ROWTYPE;
    v_is_active BOOLEAN;
    v_available INT;
    v_new_on_hand INT;
    v_item JSONB;
BEGIN
    v_order_id := p_order->>'id';
    IF v_order_id IS NULL OR v_order_id = '' THEN
        RETURN jsonb_build_object('success', false, 'status', 400, 'message', 'Missing order id.');
    END IF;

    IF jsonb_typeof(p_items) IS DISTINCT FROM 'array' OR jsonb_array_length(p_items) = 0 THEN
        RETURN jsonb_build_object('success', false, 'status', 400, 'message', 'Order must contain at least one item.');
    END IF;

    -- Pass 1: Lock and validate ALL variants in deterministic order BEFORE any write (zero partial state)
    FOR v_agg IN
        SELECT
            elem->>'product_variant_id' AS variant_id,
            MAX(elem->>'product_title_snapshot') AS product_title,
            SUM((elem->>'quantity')::INT) AS total_qty
        FROM jsonb_array_elements(p_items) AS elem
        GROUP BY elem->>'product_variant_id'
        ORDER BY elem->>'product_variant_id'
    LOOP
        IF v_agg.variant_id IS NULL OR v_agg.total_qty <= 0 THEN
            RETURN jsonb_build_object(
                'success', false,
                'status', 400,
                'message', 'Invalid variant or quantity for "' || COALESCE(v_agg.product_title, 'Unknown item') || '".'
            );
        END IF;

        SELECT pv.is_active INTO v_is_active
        FROM product_variants pv
        WHERE pv.id = v_agg.variant_id;

        IF NOT FOUND OR v_is_active IS FALSE THEN
            RETURN jsonb_build_object(
                'success', false,
                'status', 409,
                'message', 'Variant is inactive or unavailable for "' || COALESCE(v_agg.product_title, 'Product') || '".'
            );
        END IF;

        SELECT * INTO v_inv
        FROM inventory_items
        WHERE variant_id = v_agg.variant_id
        FOR UPDATE;

        IF NOT FOUND THEN
            RETURN jsonb_build_object(
                'success', false,
                'status', 409,
                'message', 'Inventory item not found for "' || COALESCE(v_agg.product_title, 'Product') || '".'
            );
        END IF;

        v_available := COALESCE(v_inv.quantity_on_hand, 0) - GREATEST(0, COALESCE(v_inv.quantity_reserved, 0));
        IF v_available < v_agg.total_qty THEN
            RETURN jsonb_build_object(
                'success', false,
                'status', 409,
                'message', 'Insufficient stock for "' || COALESCE(v_agg.product_title, 'Product') || '". Requested: ' || v_agg.total_qty || ', Available: ' || GREATEST(0, v_available) || '.'
            );
        END IF;
    END LOOP;

    -- 2. Insert order header (duplicate order ID fails here before any inventory deduction)
    INSERT INTO orders (
        id,
        customer_name,
        customer_email,
        customer_phone,
        shipping_address_line1,
        shipping_city,
        shipping_state,
        shipping_pincode,
        shipping_country,
        subtotal,
        discount_amount,
        shipping_fee,
        tax_amount,
        total_amount,
        applied_coupon_code,
        payment_method,
        payment_status,
        fulfilment_status,
        razorpay_order_id,
        razorpay_payment_id,
        razorpay_signature,
        created_at,
        updated_at
    ) VALUES (
        v_order_id,
        p_order->>'customer_name',
        p_order->>'customer_email',
        p_order->>'customer_phone',
        p_order->>'shipping_address_line1',
        p_order->>'shipping_city',
        p_order->>'shipping_state',
        p_order->>'shipping_pincode',
        COALESCE(NULLIF(p_order->>'shipping_country', ''), 'India'),
        (p_order->>'subtotal')::NUMERIC,
        (p_order->>'discount_amount')::NUMERIC,
        (p_order->>'shipping_fee')::NUMERIC,
        (p_order->>'tax_amount')::NUMERIC,
        (p_order->>'total_amount')::NUMERIC,
        NULLIF(p_order->>'applied_coupon_code', ''),
        p_order->>'payment_method',
        COALESCE(NULLIF(p_order->>'payment_status', ''), 'pending'),
        COALESCE(NULLIF(p_order->>'fulfilment_status', ''), 'unfulfilled'),
        NULL,
        NULL,
        NULL,
        COALESCE((p_order->>'created_at')::TIMESTAMPTZ, NOW()),
        NOW()
    );

    -- Pass 2: Deduct all validated & locked inventory items and log movements
    FOR v_agg IN
        SELECT
            elem->>'product_variant_id' AS variant_id,
            SUM((elem->>'quantity')::INT) AS total_qty
        FROM jsonb_array_elements(p_items) AS elem
        GROUP BY elem->>'product_variant_id'
        ORDER BY elem->>'product_variant_id'
    LOOP
        SELECT * INTO v_inv
        FROM inventory_items
        WHERE variant_id = v_agg.variant_id
        FOR UPDATE;

        v_new_on_hand := COALESCE(v_inv.quantity_on_hand, 0) - v_agg.total_qty;

        UPDATE inventory_items
        SET quantity_on_hand = v_new_on_hand,
            updated_at = NOW()
        WHERE id = v_inv.id;

        INSERT INTO inventory_movements (
            inventory_item_id,
            movement_type,
            quantity_change,
            quantity_after,
            reference_id,
            notes
        ) VALUES (
            v_inv.id,
            'order_deduction',
            -v_agg.total_qty,
            v_new_on_hand,
            v_order_id,
            'Sold via Order ' || v_order_id
        );
    END LOOP;

    -- 3. Insert order line items
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
    LOOP
        INSERT INTO order_items (
            order_id,
            product_variant_id,
            product_id_snapshot,
            product_title_snapshot,
            variant_name_snapshot,
            sku_snapshot,
            image_url_snapshot,
            unit_price,
            quantity,
            line_subtotal,
            created_at
        ) VALUES (
            v_order_id,
            v_item->>'product_variant_id',
            v_item->>'product_id_snapshot',
            v_item->>'product_title_snapshot',
            COALESCE(NULLIF(v_item->>'variant_name_snapshot', ''), 'Standard'),
            v_item->>'sku_snapshot',
            NULLIF(v_item->>'image_url_snapshot', ''),
            (v_item->>'unit_price')::NUMERIC,
            (v_item->>'quantity')::INT,
            (v_item->>'line_subtotal')::NUMERIC,
            NOW()
        );
    END LOOP;

    RETURN jsonb_build_object('success', true, 'orderId', v_order_id);
EXCEPTION
    WHEN unique_violation THEN
        RETURN jsonb_build_object('success', false, 'status', 409, 'message', 'Duplicate order ID detected. Please retry checkout.');
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION fail_payment_and_release_atomic(
    p_order_id TEXT,
    p_reason TEXT DEFAULT 'Payment failed or abandoned'
)
RETURNS JSONB AS $$
DECLARE
    v_order orders%ROWTYPE;
    v_already_restocked BOOLEAN := FALSE;
    v_item RECORD;
    v_variant_id TEXT;
    v_inv inventory_items%ROWTYPE;
    v_new_qty INT;
    v_restored INT := 0;
    v_coupon_id UUID;
    v_coupons_released INT := 0;
BEGIN
    SELECT * INTO v_order
    FROM orders
    WHERE id = p_order_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'status', 404, 'message', 'Order not found.');
    END IF;

    IF v_order.payment_status = 'captured' THEN
        RETURN jsonb_build_object('success', false, 'status', 409, 'message', 'Cannot fail an already captured order.');
    END IF;

    SELECT EXISTS (
        SELECT 1 FROM inventory_movements
        WHERE reference_id = p_order_id
          AND movement_type = 'order_restock'
    ) INTO v_already_restocked;

    IF NOT v_already_restocked THEN
        FOR v_item IN
            SELECT product_variant_id, product_id_snapshot, sku_snapshot, quantity
            FROM order_items
            WHERE order_id = p_order_id
        LOOP
            IF COALESCE(v_item.quantity, 0) <= 0 THEN
                CONTINUE;
            END IF;

            v_variant_id := NULL;
            IF v_item.product_variant_id IS NOT NULL THEN
                SELECT id INTO v_variant_id
                FROM product_variants
                WHERE id = v_item.product_variant_id
                  AND product_id = v_item.product_id_snapshot
                LIMIT 1;
            END IF;

            IF v_variant_id IS NULL AND v_item.sku_snapshot IS NOT NULL AND v_item.product_id_snapshot IS NOT NULL THEN
                SELECT id INTO v_variant_id
                FROM product_variants
                WHERE product_id = v_item.product_id_snapshot
                  AND sku = v_item.sku_snapshot
                LIMIT 1;
            END IF;

            IF v_variant_id IS NULL AND v_item.product_id_snapshot IS NOT NULL THEN
                SELECT id INTO v_variant_id
                FROM product_variants
                WHERE product_id = v_item.product_id_snapshot
                LIMIT 1;
            END IF;

            IF v_variant_id IS NOT NULL THEN
                SELECT * INTO v_inv
                FROM inventory_items
                WHERE variant_id = v_variant_id
                FOR UPDATE;

                IF FOUND THEN
                    v_new_qty := COALESCE(v_inv.quantity_on_hand, 0) + v_item.quantity;
                    UPDATE inventory_items
                    SET quantity_on_hand = v_new_qty,
                        updated_at = NOW()
                    WHERE id = v_inv.id;

                    INSERT INTO inventory_movements (
                        inventory_item_id,
                        movement_type,
                        quantity_change,
                        quantity_after,
                        reference_id,
                        notes
                    ) VALUES (
                        v_inv.id,
                        'order_restock',
                        v_item.quantity,
                        v_new_qty,
                        p_order_id,
                        'Auto-restocked after payment failure/cancellation: ' || COALESCE(p_reason, 'Incomplete payment')
                    );
                    v_restored := v_restored + 1;
                END IF;
            END IF;
        END LOOP;
    END IF;

    FOR v_coupon_id IN
        DELETE FROM coupon_redemptions
        WHERE order_id = p_order_id
        RETURNING coupon_id
    LOOP
        UPDATE coupons
        SET redemption_count = GREATEST(0, COALESCE(redemption_count, 0) - 1),
            updated_at = NOW()
        WHERE id = v_coupon_id;
        v_coupons_released := v_coupons_released + 1;
    END LOOP;

    UPDATE orders
    SET payment_status = 'failed',
        fulfilment_status = 'unfulfilled',
        admin_notes = 'Payment Failed: ' || COALESCE(p_reason, 'Transaction aborted'),
        updated_at = NOW()
    WHERE id = p_order_id;

    RETURN jsonb_build_object(
        'success', true,
        'restocked', v_restored > 0,
        'alreadyRestocked', v_already_restocked,
        'restoredCount', v_restored,
        'couponsReleased', v_coupons_released
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
