-- ============================================================================
-- Migration: 20261202000008_product_atomic_and_gallery.sql
-- Description:
--   1. Enforce at most one primary image per product on product_images.
--   2. Add product_variants to supabase_realtime for multi-tab variant sync.
--   3. Add create_product_atomic & update_product_atomic RPCs for single-
--      transaction product, variant, inventory, slug, and gallery writes.
-- ============================================================================

-- 0. Add optional per-product SEO metadata columns cleanly
ALTER TABLE products
    ADD COLUMN IF NOT EXISTS seo_title TEXT,
    ADD COLUMN IF NOT EXISTS seo_description TEXT;

-- 1. Enforce at most one primary row per product
CREATE UNIQUE INDEX IF NOT EXISTS idx_product_images_one_primary
    ON product_images (product_id)
    WHERE is_primary = TRUE;

-- 2. Publish product_variants changes over Supabase Realtime
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'product_variants'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE product_variants;
    END IF;
END
$$;

-- 3. Atomic single-transaction product creation (insert-only, collision-safe slug)
CREATE OR REPLACE FUNCTION create_product_atomic(
    p_product JSONB,
    p_variant JSONB,
    p_inventory JSONB,
    p_images JSONB DEFAULT '[]'::jsonb
)
RETURNS JSONB AS $$
DECLARE
    v_product_id TEXT;
    v_variant_id TEXT;
    v_sku TEXT;
    v_base_slug TEXT;
    v_candidate_slug TEXT;
    v_suffix TEXT;
    v_attempt INT := 0;
    v_inserted BOOLEAN := FALSE;
    v_constraint TEXT;
    v_err_msg TEXT;
    v_stock INT;
    v_threshold INT;
    v_inv_id UUID;
    v_img JSONB;
    v_img_idx INT := 0;
    v_has_primary BOOLEAN := FALSE;
    v_is_primary BOOLEAN;
    v_primary_url TEXT := '';
    v_clean_url TEXT := '';
BEGIN
    v_product_id := NULLIF(TRIM(p_product->>'id'), '');
    v_variant_id := NULLIF(TRIM(p_variant->>'id'), '');
    v_sku := UPPER(NULLIF(TRIM(p_variant->>'sku'), ''));

    IF v_product_id IS NULL OR v_variant_id IS NULL OR v_sku IS NULL THEN
        RETURN jsonb_build_object('success', false, 'status', 400, 'message', 'Missing product ID, variant ID, or SKU.');
    END IF;

    v_base_slug := NULLIF(
        TRIM(BOTH '-' FROM REGEXP_REPLACE(LOWER(COALESCE(p_product->>'slug', p_product->>'title', v_product_id)), '[^a-z0-9]+', '-', 'g')),
        ''
    );
    IF v_base_slug IS NULL THEN
        v_base_slug := LOWER(v_product_id);
    END IF;

    v_suffix := LOWER(RIGHT(REGEXP_REPLACE(v_product_id, '[^a-zA-Z0-9]', '', 'g'), 5));
    IF v_suffix = '' THEN
        v_suffix := SUBSTR(MD5(RANDOM()::TEXT), 1, 5);
    END IF;

    -- Insert product with collision-safe slug resolution (insert-only; existing ID returns 409)
    WHILE NOT v_inserted AND v_attempt < 12 LOOP
        IF v_attempt = 0 THEN
            v_candidate_slug := v_base_slug;
        ELSIF v_attempt = 1 THEN
            v_candidate_slug := v_base_slug || '-' || v_suffix;
        ELSE
            v_candidate_slug := v_base_slug || '-' || v_suffix || '-' || v_attempt::TEXT;
        END IF;

        IF EXISTS (SELECT 1 FROM products WHERE slug = v_candidate_slug) THEN
            v_attempt := v_attempt + 1;
            CONTINUE;
        END IF;

        BEGIN
            INSERT INTO products (
                id,
                category_id,
                title,
                slug,
                short_description,
                long_description,
                base_price,
                compare_at_price,
                cost_price,
                metal_type,
                gemstones,
                dimensions,
                weight_grams,
                details,
                is_bestseller,
                is_new,
                status,
                seo_title,
                seo_description,
                created_at,
                updated_at
            ) VALUES (
                v_product_id,
                COALESCE(NULLIF(p_product->>'category_id', ''), 'western'),
                TRIM(COALESCE(p_product->>'title', '')),
                v_candidate_slug,
                COALESCE(p_product->>'short_description', ''),
                COALESCE(p_product->>'long_description', ''),
                COALESCE((p_product->>'base_price')::NUMERIC, 0),
                CASE WHEN p_product->>'compare_at_price' IS NULL OR p_product->>'compare_at_price' = '' THEN NULL ELSE (p_product->>'compare_at_price')::NUMERIC END,
                CASE WHEN p_product->>'cost_price' IS NULL OR p_product->>'cost_price' = '' THEN NULL ELSE (p_product->>'cost_price')::NUMERIC END,
                COALESCE(NULLIF(p_product->>'metal_type', ''), '18k Gold Vermeil'),
                COALESCE(p_product->>'gemstones', ''),
                COALESCE(p_product->>'dimensions', ''),
                COALESCE((p_product->>'weight_grams')::NUMERIC, 10),
                COALESCE(p_product->'details', '[]'::jsonb),
                COALESCE((p_product->>'is_bestseller')::BOOLEAN, FALSE),
                COALESCE((p_product->>'is_new')::BOOLEAN, FALSE),
                COALESCE(NULLIF(p_product->>'status', ''), 'published'),
                NULLIF(TRIM(COALESCE(p_product->>'seo_title', '')), ''),
                NULLIF(TRIM(COALESCE(p_product->>'seo_description', '')), ''),
                NOW(),
                NOW()
            );
            v_inserted := TRUE;
        EXCEPTION
            WHEN unique_violation THEN
                GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME, v_err_msg = MESSAGE_TEXT;
                IF v_constraint ILIKE '%slug%' OR v_err_msg ILIKE '%slug%' THEN
                    v_attempt := v_attempt + 1;
                ELSE
                    RAISE;
                END IF;
        END;
    END LOOP;

    IF NOT v_inserted THEN
        RETURN jsonb_build_object('success', false, 'status', 409, 'message', 'Unable to allocate a unique product slug. Please retry.');
    END IF;

    INSERT INTO product_variants (
        id,
        product_id,
        sku,
        variant_name,
        option_type,
        option_value,
        price_override,
        is_active,
        created_at,
        updated_at
    ) VALUES (
        v_variant_id,
        v_product_id,
        v_sku,
        COALESCE(NULLIF(p_variant->>'variant_name', ''), 'Standard'),
        COALESCE(NULLIF(p_variant->>'option_type', ''), 'Standard'),
        COALESCE(NULLIF(p_variant->>'option_value', ''), 'Standard'),
        CASE WHEN p_variant->>'price_override' IS NULL OR p_variant->>'price_override' = '' THEN NULL ELSE (p_variant->>'price_override')::NUMERIC END,
        COALESCE((p_variant->>'is_active')::BOOLEAN, TRUE),
        NOW(),
        NOW()
    );

    v_stock := GREATEST(0, COALESCE((p_inventory->>'quantity_on_hand')::INT, 0));
    v_threshold := GREATEST(0, COALESCE((p_inventory->>'low_stock_threshold')::INT, 3));

    INSERT INTO inventory_items (
        variant_id,
        quantity_on_hand,
        quantity_reserved,
        low_stock_threshold,
        updated_at
    ) VALUES (
        v_variant_id,
        v_stock,
        0,
        v_threshold,
        NOW()
    )
    RETURNING id INTO v_inv_id;

    IF v_stock > 0 THEN
        INSERT INTO inventory_movements (
            inventory_item_id,
            movement_type,
            quantity_change,
            quantity_after,
            reference_id,
            notes,
            created_by,
            created_at
        ) VALUES (
            v_inv_id,
            'purchase_receipt',
            v_stock,
            v_stock,
            'INIT-CREATE',
            'Initial catalog creation stock',
            COALESCE(NULLIF(p_product->>'created_by', ''), 'admin'),
            NOW()
        );
    END IF;

    IF jsonb_typeof(p_images) = 'array' AND jsonb_array_length(p_images) > 0 THEN
        FOR v_img IN SELECT * FROM jsonb_array_elements(p_images)
        LOOP
            IF NULLIF(TRIM(v_img->>'image_url'), '') IS NULL THEN
                CONTINUE;
            END IF;

            v_is_primary := COALESCE((v_img->>'is_primary')::BOOLEAN, FALSE);
            IF v_has_primary THEN
                v_is_primary := FALSE;
            ELSIF v_is_primary OR v_img_idx = 0 THEN
                v_is_primary := TRUE;
                v_has_primary := TRUE;
            END IF;

            IF v_is_primary THEN
                v_primary_url := TRIM(v_img->>'image_url');
                v_clean_url := COALESCE(NULLIF(TRIM(v_img->>'clean_image_url'), ''), v_primary_url);
            END IF;

            INSERT INTO product_images (
                product_id,
                image_url,
                clean_image_url,
                alt_text,
                display_order,
                is_primary,
                created_at
            ) VALUES (
                v_product_id,
                TRIM(v_img->>'image_url'),
                COALESCE(NULLIF(TRIM(v_img->>'clean_image_url'), ''), TRIM(v_img->>'image_url')),
                COALESCE(NULLIF(TRIM(v_img->>'alt_text'), ''), TRIM(COALESCE(p_product->>'title', v_product_id))),
                COALESCE((v_img->>'display_order')::INT, v_img_idx),
                v_is_primary,
                NOW()
            );

            v_img_idx := v_img_idx + 1;
        END LOOP;
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'id', v_product_id,
        'slug', v_candidate_slug,
        'primaryImageUrl', v_primary_url,
        'cleanImageUrl', v_clean_url
    );
EXCEPTION
    WHEN unique_violation THEN
        GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME, v_err_msg = MESSAGE_TEXT;
        IF v_constraint ILIKE '%sku%' OR v_err_msg ILIKE '%sku%' THEN
            RETURN jsonb_build_object('success', false, 'status', 409, 'message', 'SKU "' || v_sku || '" is already in use.');
        END IF;
        RETURN jsonb_build_object('success', false, 'status', 409, 'message', 'Duplicate product or variant identifier detected. Please retry.');
    WHEN foreign_key_violation THEN
        RETURN jsonb_build_object('success', false, 'status', 400, 'message', 'Invalid product category reference.');
    WHEN check_violation THEN
        RETURN jsonb_build_object('success', false, 'status', 400, 'message', 'Invalid product pricing, stock, or status values.');
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- 4. Atomic single-transaction product update + gallery replacement + slug sync
CREATE OR REPLACE FUNCTION update_product_atomic(
    p_product_id TEXT,
    p_updates JSONB,
    p_sync_images BOOLEAN DEFAULT FALSE,
    p_images JSONB DEFAULT '[]'::jsonb
)
RETURNS JSONB AS $$
DECLARE
    v_existing products%ROWTYPE;
    v_base_slug TEXT;
    v_candidate_slug TEXT;
    v_suffix TEXT;
    v_attempt INT := 0;
    v_updated BOOLEAN := FALSE;
    v_constraint TEXT;
    v_err_msg TEXT;
    v_img JSONB;
    v_img_idx INT := 0;
    v_has_primary BOOLEAN := FALSE;
    v_is_primary BOOLEAN;
BEGIN
    SELECT * INTO v_existing
    FROM products
    WHERE id = p_product_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'status', 404, 'message', 'Product not found.');
    END IF;

    IF p_updates ? 'slug' AND NULLIF(TRIM(p_updates->>'slug'), '') IS NOT NULL THEN
        v_base_slug := NULLIF(
            TRIM(BOTH '-' FROM REGEXP_REPLACE(LOWER(p_updates->>'slug'), '[^a-z0-9]+', '-', 'g')),
            ''
        );
    ELSE
        v_base_slug := v_existing.slug;
    END IF;

    IF v_base_slug IS NULL THEN
        v_base_slug := LOWER(p_product_id);
    END IF;

    v_suffix := LOWER(RIGHT(REGEXP_REPLACE(p_product_id, '[^a-zA-Z0-9]', '', 'g'), 5));
    IF v_suffix = '' THEN
        v_suffix := SUBSTR(MD5(RANDOM()::TEXT), 1, 5);
    END IF;

    WHILE NOT v_updated AND v_attempt < 12 LOOP
        IF v_attempt = 0 THEN
            v_candidate_slug := v_base_slug;
        ELSIF v_attempt = 1 THEN
            v_candidate_slug := v_base_slug || '-' || v_suffix;
        ELSE
            v_candidate_slug := v_base_slug || '-' || v_suffix || '-' || v_attempt::TEXT;
        END IF;

        IF EXISTS (SELECT 1 FROM products WHERE slug = v_candidate_slug AND id <> p_product_id) THEN
            v_attempt := v_attempt + 1;
            CONTINUE;
        END IF;

        BEGIN
            UPDATE products
            SET
                title = COALESCE(NULLIF(TRIM(p_updates->>'title'), ''), v_existing.title),
                slug = v_candidate_slug,
                category_id = COALESCE(NULLIF(p_updates->>'category_id', ''), v_existing.category_id),
                base_price = COALESCE((p_updates->>'base_price')::NUMERIC, v_existing.base_price),
                compare_at_price = CASE
                    WHEN p_updates ? 'compare_at_price' THEN
                        CASE WHEN p_updates->>'compare_at_price' IS NULL OR p_updates->>'compare_at_price' = '' THEN NULL ELSE (p_updates->>'compare_at_price')::NUMERIC END
                    ELSE v_existing.compare_at_price
                END,
                cost_price = CASE
                    WHEN p_updates ? 'cost_price' THEN
                        CASE WHEN p_updates->>'cost_price' IS NULL OR p_updates->>'cost_price' = '' THEN NULL ELSE (p_updates->>'cost_price')::NUMERIC END
                    ELSE v_existing.cost_price
                END,
                short_description = COALESCE(p_updates->>'short_description', v_existing.short_description),
                long_description = COALESCE(p_updates->>'long_description', v_existing.long_description),
                metal_type = COALESCE(NULLIF(p_updates->>'metal_type', ''), v_existing.metal_type),
                gemstones = COALESCE(p_updates->>'gemstones', v_existing.gemstones),
                dimensions = COALESCE(p_updates->>'dimensions', v_existing.dimensions),
                weight_grams = COALESCE((p_updates->>'weight_grams')::NUMERIC, v_existing.weight_grams),
                details = COALESCE(p_updates->'details', v_existing.details),
                status = COALESCE(NULLIF(p_updates->>'status', ''), v_existing.status),
                is_bestseller = COALESCE((p_updates->>'is_bestseller')::BOOLEAN, v_existing.is_bestseller),
                is_new = COALESCE((p_updates->>'is_new')::BOOLEAN, v_existing.is_new),
                seo_title = CASE
                    WHEN p_updates ? 'seo_title' THEN NULLIF(TRIM(COALESCE(p_updates->>'seo_title', '')), '')
                    ELSE v_existing.seo_title
                END,
                seo_description = CASE
                    WHEN p_updates ? 'seo_description' THEN NULLIF(TRIM(COALESCE(p_updates->>'seo_description', '')), '')
                    ELSE v_existing.seo_description
                END,
                updated_at = NOW()
            WHERE id = p_product_id;

            v_updated := TRUE;
        EXCEPTION
            WHEN unique_violation THEN
                GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME, v_err_msg = MESSAGE_TEXT;
                IF v_constraint ILIKE '%slug%' OR v_err_msg ILIKE '%slug%' THEN
                    v_attempt := v_attempt + 1;
                ELSE
                    RAISE;
                END IF;
        END;
    END LOOP;

    IF NOT v_updated THEN
        RETURN jsonb_build_object('success', false, 'status', 409, 'message', 'Unable to allocate a unique product slug.');
    END IF;

    IF p_sync_images THEN
        DELETE FROM product_images WHERE product_id = p_product_id;

        IF jsonb_typeof(p_images) = 'array' AND jsonb_array_length(p_images) > 0 THEN
            FOR v_img IN SELECT * FROM jsonb_array_elements(p_images)
            LOOP
                IF NULLIF(TRIM(v_img->>'image_url'), '') IS NULL THEN
                    CONTINUE;
                END IF;

                v_is_primary := COALESCE((v_img->>'is_primary')::BOOLEAN, FALSE);
                IF v_has_primary THEN
                    v_is_primary := FALSE;
                ELSIF v_is_primary OR v_img_idx = 0 THEN
                    v_is_primary := TRUE;
                    v_has_primary := TRUE;
                END IF;

                INSERT INTO product_images (
                    product_id,
                    image_url,
                    clean_image_url,
                    alt_text,
                    display_order,
                    is_primary,
                    created_at
                ) VALUES (
                    p_product_id,
                    TRIM(v_img->>'image_url'),
                    COALESCE(NULLIF(TRIM(v_img->>'clean_image_url'), ''), TRIM(v_img->>'image_url')),
                    COALESCE(NULLIF(TRIM(v_img->>'alt_text'), ''), NULLIF(TRIM(p_updates->>'title'), ''), v_existing.title),
                    COALESCE((v_img->>'display_order')::INT, v_img_idx),
                    v_is_primary,
                    NOW()
                );

                v_img_idx := v_img_idx + 1;
            END LOOP;
        END IF;
    END IF;

    RETURN jsonb_build_object('success', true, 'id', p_product_id, 'slug', v_candidate_slug);
EXCEPTION
    WHEN foreign_key_violation THEN
        RETURN jsonb_build_object('success', false, 'status', 400, 'message', 'Invalid category reference.');
    WHEN check_violation THEN
        RETURN jsonb_build_object('success', false, 'status', 400, 'message', 'Invalid pricing or status value.');
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- 5. Atomic variant management (add/update variants + per-variant stock & movement ledger)
CREATE OR REPLACE FUNCTION save_product_variants_atomic(
    p_product_id TEXT,
    p_variants JSONB
)
RETURNS JSONB AS $$
DECLARE
    v_prod products%ROWTYPE;
    v_var JSONB;
    v_var_id TEXT;
    v_sku TEXT;
    v_existing_var product_variants%ROWTYPE;
    v_inv inventory_items%ROWTYPE;
    v_desired_avail INT;
    v_target_on_hand INT;
    v_delta INT;
    v_threshold INT;
    v_inv_id UUID;
    v_active_count INT := 0;
    v_constraint TEXT;
    v_err_msg TEXT;
BEGIN
    SELECT * INTO v_prod
    FROM products
    WHERE id = p_product_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'status', 404, 'message', 'Product not found.');
    END IF;

    IF jsonb_typeof(p_variants) IS DISTINCT FROM 'array' OR jsonb_array_length(p_variants) = 0 THEN
        RETURN jsonb_build_object('success', false, 'status', 400, 'message', 'At least one variant is required.');
    END IF;

    FOR v_var IN SELECT * FROM jsonb_array_elements(p_variants)
    LOOP
        v_var_id := NULLIF(TRIM(v_var->>'id'), '');
        v_sku := UPPER(NULLIF(TRIM(v_var->>'sku'), ''));
        IF v_sku IS NULL THEN
            RETURN jsonb_build_object('success', false, 'status', 400, 'message', 'Every variant must have a non-empty SKU.');
        END IF;

        IF COALESCE((v_var->>'is_active')::BOOLEAN, TRUE) THEN
            v_active_count := v_active_count + 1;
        END IF;

        v_desired_avail := GREATEST(0, COALESCE((v_var->>'stock_quantity')::INT, 0));
        v_threshold := GREATEST(0, COALESCE((v_var->>'low_stock_threshold')::INT, 3));

        IF v_var_id IS NOT NULL THEN
            SELECT * INTO v_existing_var
            FROM product_variants
            WHERE id = v_var_id AND product_id = p_product_id
            FOR UPDATE;
        END IF;

        IF v_var_id IS NOT NULL AND FOUND THEN
            UPDATE product_variants
            SET sku = v_sku,
                variant_name = COALESCE(NULLIF(TRIM(v_var->>'variant_name'), ''), v_existing_var.variant_name),
                option_type = COALESCE(NULLIF(TRIM(v_var->>'option_type'), ''), v_existing_var.option_type),
                option_value = COALESCE(NULLIF(TRIM(v_var->>'option_value'), ''), v_existing_var.option_value),
                price_override = CASE
                    WHEN v_var->>'price_override' IS NULL OR v_var->>'price_override' = '' THEN NULL
                    ELSE (v_var->>'price_override')::NUMERIC
                END,
                is_active = COALESCE((v_var->>'is_active')::BOOLEAN, TRUE),
                updated_at = NOW()
            WHERE id = v_var_id AND product_id = p_product_id;

            SELECT * INTO v_inv
            FROM inventory_items
            WHERE variant_id = v_var_id
            FOR UPDATE;

            IF FOUND THEN
                v_target_on_hand := v_desired_avail + GREATEST(0, COALESCE(v_inv.quantity_reserved, 0));
                v_delta := v_target_on_hand - COALESCE(v_inv.quantity_on_hand, 0);

                UPDATE inventory_items
                SET quantity_on_hand = v_target_on_hand,
                    low_stock_threshold = v_threshold,
                    updated_at = NOW()
                WHERE id = v_inv.id;

                IF v_delta <> 0 THEN
                    INSERT INTO inventory_movements (
                        inventory_item_id,
                        movement_type,
                        quantity_change,
                        quantity_after,
                        reference_id,
                        notes,
                        created_by,
                        created_at
                    ) VALUES (
                        v_inv.id,
                        CASE WHEN v_delta > 0 THEN 'purchase_receipt' ELSE 'manual_adjustment' END,
                        v_delta,
                        v_target_on_hand,
                        'VAR-MGMT',
                        'Admin variant stock update (' || v_sku || ')',
                        'admin',
                        NOW()
                    );
                END IF;
            ELSE
                INSERT INTO inventory_items (variant_id, quantity_on_hand, quantity_reserved, low_stock_threshold, updated_at)
                VALUES (v_var_id, v_desired_avail, 0, v_threshold, NOW())
                RETURNING id INTO v_inv_id;

                IF v_desired_avail > 0 THEN
                    INSERT INTO inventory_movements (
                        inventory_item_id, movement_type, quantity_change, quantity_after, reference_id, notes, created_by, created_at
                    ) VALUES (
                        v_inv_id, 'purchase_receipt', v_desired_avail, v_desired_avail, 'VAR-MGMT', 'Initial variant stock (' || v_sku || ')', 'admin', NOW()
                    );
                END IF;
            END IF;
        ELSE
            IF v_var_id IS NULL THEN
                v_var_id := 'var-' || p_product_id || '-' || SUBSTR(MD5(RANDOM()::TEXT || clock_timestamp()::TEXT), 1, 6);
            END IF;

            INSERT INTO product_variants (
                id, product_id, sku, variant_name, option_type, option_value, price_override, is_active, created_at, updated_at
            ) VALUES (
                v_var_id,
                p_product_id,
                v_sku,
                COALESCE(NULLIF(TRIM(v_var->>'variant_name'), ''), NULLIF(TRIM(v_var->>'option_value'), ''), 'Standard'),
                COALESCE(NULLIF(TRIM(v_var->>'option_type'), ''), 'Size'),
                COALESCE(NULLIF(TRIM(v_var->>'option_value'), ''), 'Standard'),
                CASE WHEN v_var->>'price_override' IS NULL OR v_var->>'price_override' = '' THEN NULL ELSE (v_var->>'price_override')::NUMERIC END,
                COALESCE((v_var->>'is_active')::BOOLEAN, TRUE),
                NOW(),
                NOW()
            );

            INSERT INTO inventory_items (variant_id, quantity_on_hand, quantity_reserved, low_stock_threshold, updated_at)
            VALUES (v_var_id, v_desired_avail, 0, v_threshold, NOW())
            RETURNING id INTO v_inv_id;

            IF v_desired_avail > 0 THEN
                INSERT INTO inventory_movements (
                    inventory_item_id, movement_type, quantity_change, quantity_after, reference_id, notes, created_by, created_at
                ) VALUES (
                    v_inv_id, 'purchase_receipt', v_desired_avail, v_desired_avail, 'VAR-MGMT', 'New variant opening stock (' || v_sku || ')', 'admin', NOW()
                );
            END IF;
        END IF;
    END LOOP;

    IF v_active_count = 0 THEN
        RAISE EXCEPTION 'ZERO_ACTIVE_VARIANTS';
    END IF;

    RETURN jsonb_build_object('success', true, 'productId', p_product_id);
EXCEPTION
    WHEN unique_violation THEN
        GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME, v_err_msg = MESSAGE_TEXT;
        IF v_constraint ILIKE '%sku%' OR v_err_msg ILIKE '%sku%' THEN
            RETURN jsonb_build_object('success', false, 'status', 409, 'message', 'Duplicate SKU detected (' || COALESCE(v_sku, '') || '). Each variant needs a unique SKU.');
        END IF;
        RETURN jsonb_build_object('success', false, 'status', 409, 'message', 'Duplicate variant ID or SKU detected.');
    WHEN check_violation THEN
        RETURN jsonb_build_object('success', false, 'status', 400, 'message', 'Stock quantity, threshold, or price override must be non-negative.');
    WHEN OTHERS THEN
        IF SQLERRM = 'ZERO_ACTIVE_VARIANTS' THEN
            RETURN jsonb_build_object('success', false, 'status', 400, 'message', 'At least one variant must remain active.');
        END IF;
        RAISE;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- 6. Restrict server-only SECURITY DEFINER RPCs exclusively to service_role and pin search_path
REVOKE ALL ON FUNCTION create_product_atomic(JSONB, JSONB, JSONB, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION create_product_atomic(JSONB, JSONB, JSONB, JSONB) TO service_role;

REVOKE ALL ON FUNCTION update_product_atomic(TEXT, JSONB, BOOLEAN, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION update_product_atomic(TEXT, JSONB, BOOLEAN, JSONB) TO service_role;

REVOKE ALL ON FUNCTION save_product_variants_atomic(TEXT, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION save_product_variants_atomic(TEXT, JSONB) TO service_role;

DO $$
DECLARE
    v_sig TEXT;
    v_sigs TEXT[] := ARRAY[
        'create_order_atomic(JSONB, JSONB)',
        'adjust_inventory_atomic(TEXT, INT, TEXT, TEXT, TEXT)',
        'deduct_inventory_atomic(TEXT, TEXT, INT)',
        'fail_payment_and_release_atomic(TEXT, TEXT)',
        'redeem_coupon_atomic(UUID, TEXT, TEXT, NUMERIC)',
        'release_coupon_redemption_atomic(TEXT)'
    ];
BEGIN
    FOREACH v_sig IN ARRAY v_sigs LOOP
        BEGIN
            EXECUTE format('ALTER FUNCTION %s SET search_path = public, pg_temp', v_sig);
            EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', v_sig);
            EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', v_sig);
        EXCEPTION
            WHEN undefined_function THEN
                NULL;
        END;
    END LOOP;
END
$$;
