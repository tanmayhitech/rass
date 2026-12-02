-- ============================================================================
-- Migration: 20261201000006_realtime_and_atomic_stock.sql
-- Description: Enable Supabase Realtime on core tables & add single-transaction
--              stock adjustment RPC (quantity + immutable movement ledger).
-- ============================================================================

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'products'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE products;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'inventory_items'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE inventory_items;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'orders'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE orders;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'coupons'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE coupons;
  END IF;
END
$$;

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
    v_new_qty INT;
BEGIN
    SELECT * INTO v_item
    FROM inventory_items
    WHERE variant_id = p_variant_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'message', 'Inventory item not found for variant ' || p_variant_id);
    END IF;

    v_new_qty := v_item.quantity_on_hand + p_delta;
    IF v_new_qty < 0 THEN
        RETURN jsonb_build_object(
            'success', false,
            'message', 'Insufficient stock: available ' || v_item.quantity_on_hand || ', requested delta ' || p_delta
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

CREATE UNIQUE INDEX IF NOT EXISTS idx_coupon_redemptions_coupon_order
  ON coupon_redemptions(coupon_id, order_id);

CREATE OR REPLACE FUNCTION redeem_coupon_atomic(
    p_coupon_id UUID,
    p_order_id TEXT,
    p_customer_email TEXT,
    p_discount_applied NUMERIC DEFAULT 0
)
RETURNS JSONB AS $$
DECLARE
    v_coupon coupons%ROWTYPE;
    v_cust_count INT;
    v_existing_id UUID;
BEGIN
    SELECT * INTO v_coupon
    FROM coupons
    WHERE id = p_coupon_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'message', 'Coupon not found in database.');
    END IF;

    -- Idempotent retry check: if this order already redeemed/reserved this coupon, return success
    SELECT id INTO v_existing_id
    FROM coupon_redemptions
    WHERE coupon_id = p_coupon_id
      AND order_id = p_order_id
    LIMIT 1;

    IF v_existing_id IS NOT NULL THEN
        RETURN jsonb_build_object(
            'success', true,
            'idempotent', true,
            'redemptionCount', COALESCE(v_coupon.redemption_count, 0)
        );
    END IF;

    IF NOT v_coupon.is_active THEN
        RETURN jsonb_build_object('success', false, 'message', 'Coupon is currently inactive.');
    END IF;

    IF v_coupon.start_date IS NOT NULL AND v_coupon.start_date > NOW() THEN
        RETURN jsonb_build_object('success', false, 'message', 'This coupon is not active yet.');
    END IF;

    IF v_coupon.expiry_date IS NOT NULL AND v_coupon.expiry_date < NOW() THEN
        RETURN jsonb_build_object('success', false, 'message', 'Coupon has expired.');
    END IF;

    IF v_coupon.max_redemptions IS NOT NULL AND COALESCE(v_coupon.redemption_count, 0) >= v_coupon.max_redemptions THEN
        RETURN jsonb_build_object('success', false, 'message', 'Coupon global redemption limit reached.');
    END IF;

    SELECT COUNT(*) INTO v_cust_count
    FROM coupon_redemptions
    WHERE coupon_id = p_coupon_id
      AND LOWER(customer_email) = LOWER(p_customer_email);

    IF v_coupon.max_per_customer IS NOT NULL AND v_cust_count >= v_coupon.max_per_customer THEN
        RETURN jsonb_build_object('success', false, 'message', 'Per-customer coupon limit reached.');
    END IF;

    INSERT INTO coupon_redemptions (
        coupon_id,
        order_id,
        customer_email,
        discount_applied
    ) VALUES (
        p_coupon_id,
        p_order_id,
        LOWER(p_customer_email),
        p_discount_applied
    );

    UPDATE coupons
    SET redemption_count = COALESCE(redemption_count, 0) + 1,
        updated_at = NOW()
    WHERE id = p_coupon_id;

    RETURN jsonb_build_object(
        'success', true,
        'redemptionCount', COALESCE(v_coupon.redemption_count, 0) + 1
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION release_coupon_redemption_atomic(
    p_order_id TEXT
)
RETURNS JSONB AS $$
DECLARE
    v_coupon_id UUID;
    v_released_count INT := 0;
BEGIN
    FOR v_coupon_id IN
        DELETE FROM coupon_redemptions
        WHERE order_id = p_order_id
        RETURNING coupon_id
    LOOP
        UPDATE coupons
        SET redemption_count = GREATEST(0, COALESCE(redemption_count, 0) - 1),
            updated_at = NOW()
        WHERE id = v_coupon_id;
        v_released_count := v_released_count + 1;
    END LOOP;

    RETURN jsonb_build_object(
        'success', true,
        'releasedCount', v_released_count
    );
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
            SELECT product_id_snapshot, sku_snapshot, quantity
            FROM order_items
            WHERE order_id = p_order_id
        LOOP
            IF COALESCE(v_item.quantity, 0) <= 0 THEN
                CONTINUE;
            END IF;

            v_variant_id := NULL;
            IF v_item.sku_snapshot IS NOT NULL THEN
                SELECT id INTO v_variant_id
                FROM product_variants
                WHERE sku = v_item.sku_snapshot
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
