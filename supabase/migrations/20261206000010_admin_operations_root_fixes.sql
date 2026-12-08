-- ============================================================================
-- Migration: 20261206000010_admin_operations_root_fixes.sql
-- Description:
--   1. Ensure all canonical storefront categories (including western, tribal,
--      kadas, accessories, toran) exist in public.categories.
--   2. Idempotently seed the 6 Toran collection items, primary images,
--      variants, and opening inventory rows so admin stock/edit/orders work
--      end-to-end against PostgreSQL.
--   3. Add cancel_order_atomic(p_order_id, p_reason, p_actor) RPC to cancel
--      orders, restore exact variant stock atomically, release unpaid coupon
--      reservations, and record attributed inventory audit movements in one
--      transaction.
-- ============================================================================

-- 1. Ensure all catalog categories exist
INSERT INTO categories (id, name, slug, description, display_order, is_active) VALUES
('rings', 'Rings', 'rings', 'Cocktail rings, solitaires, and statement bands handcrafted in gold vermeil.', 1, TRUE),
('earrings', 'Earrings', 'earrings', 'Chandeliers, drops, and studs crafted with fine gemstones.', 2, TRUE),
('jhumka', 'Dome Jhumka', 'jhumka', 'Iconic bell-shaped Mughal architecture silhouettes with pearl fringes.', 3, TRUE),
('kangan-sets', 'Kangan Sets', 'kangan-sets', 'Harmonized bridal and celebratory bangle sets.', 4, TRUE),
('kangna', 'Kangna', 'kangna', 'Pierced jaali and open-worked heritage bangles.', 5, TRUE),
('necklaces', 'Necklaces', 'necklaces', 'Torque collars, chokers, and multi-tier cascades.', 6, TRUE),
('bracelets', 'Bracelets', 'bracelets', 'Multi-strand gemstone cuffs and delicate link chains.', 7, TRUE),
('western', 'Western Jewellery', 'western', 'Contemporary sculpted statement silhouettes and everyday modern pieces.', 8, TRUE),
('tribal', 'Tribal Jewellery', 'tribal', 'Artisanal oxidised silver hasalis, coin chokers, and heritage tribal silhouettes.', 9, TRUE),
('kadas', 'Kadas', 'kadas', 'Handcrafted statement cuffs and heirloom kadas.', 10, TRUE),
('accessories', 'Earpins & Bugadi', 'accessories', 'Signature earpins, bugadi cuffs, and curated ear accents.', 11, TRUE),
('toran', 'Toran', 'toran', 'Handcrafted festive doorway bandhanwars and floral torans.', 12, TRUE)
ON CONFLICT (id) DO NOTHING;

-- 2. Idempotently seed the 6 canonical Toran products, images, variants & inventory
INSERT INTO products (
    id, category_id, title, slug, short_description, long_description,
    base_price, compare_at_price, cost_price, metal_type, gemstones,
    dimensions, weight_grams, details, status, is_bestseller, is_new
) VALUES
(
    'rass-trn-01', 'toran', 'Marigold & Pearl Garland Toran', 'marigold-and-pearl-garland-toran',
    'An asymmetric doorway garland pairing burnt-orange and butter-yellow roses with golden botanical leaves, draped pearl strands, and flowing organza ribbons.',
    'An asymmetric doorway garland pairing burnt-orange and butter-yellow roses with golden botanical leaves, draped pearl strands, and flowing organza ribbons.',
    2450.00, 3100.00, 1100.00, 'Gold-Toned Filigree Accents & Wire Armature', 'Faux Pearls, Silk Florals & Organza Ribbons',
    '36-40 inches standard doorway width', 420.00,
    '["Handcrafted asymmetrical floral clusters with velvet roses, marigolds, and metallic gold foliage","Dual-strand lustrous pearl swag accented with ribbed gold beads","Finished with scalloped gold heart charms and sheer silver-edged organza ribbons","Lightweight hanging loops for effortless doorway or pooja mandir installation","Reusable heirloom-grade festive decor"]'::jsonb,
    'published', TRUE, TRUE
),
(
    'rass-trn-02', 'toran', 'Plum & Blush Magnolia Toran', 'plum-and-blush-magnolia-toran',
    'A contemporary couture toran blending deep plum dahlias, slate-blue blooms, and gold-dusted blush magnolias framed by striped pastel hoops.',
    'A contemporary couture toran blending deep plum dahlias, slate-blue blooms, and gold-dusted blush magnolias framed by striped pastel hoops.',
    2850.00, 3600.00, 1280.00, 'Gilded Floral Wire & Metallic Leaf Accents', 'Faux Pearls, Velvet & Shimmer Silk Blooms',
    '36-40 inches standard doorway width', 510.00,
    '["Layered multi-tonal plum dahlias and slate-blue florals with pearl-clustered centers","Oversized blush-and-gold shimmer magnolia blossoms mounted on striped rings","Accented with gilded pine cones, gold leaves, and laser-cut scallop medallions","Designed for modern main entrances, wedding backdrops, and festive interiors","Hand-assembled in small artisan batches"]'::jsonb,
    'published', TRUE, TRUE
),
(
    'rass-trn-03', 'toran', 'Beaded Lotus & Pearl Tassel Toran', 'beaded-lotus-and-pearl-tassel-toran',
    'An opulent festive bandhanwar featuring hand-beaded pink and yellow lotuses, fresh-style yellow roses, silver bell drops, and a central pearl latkan.',
    'An opulent festive bandhanwar featuring hand-beaded pink and yellow lotuses, fresh-style yellow roses, silver bell drops, and a central pearl latkan.',
    3250.00, 4100.00, 1460.00, 'Gold-Toned Filigree Medallion & Silver-Plated Bells', 'Seed Beads, Faux Pearls & Silk Tassels',
    '36-40 inches standard doorway width', 580.00,
    '["Intricate seed-bead lotus motifs in rose-pink and saffron-yellow palettes","Central gold filigree mandala medallion with a lush cascading pearl tassel","Flanked by blush-pink silk tassels with engraved silver bells and embroidered lantern drops","Lush greenery and sunshine-yellow roses frame the upper doorway edge","Ideal for Diwali, Griha Pravesh, and wedding entrances"]'::jsonb,
    'published', TRUE, TRUE
),
(
    'rass-trn-04', 'toran', 'Royal Sunburst & Saffron Toran', 'royal-sunburst-and-saffron-toran',
    'A regal temple-inspired toran centered with a crimson-and-gold Surya medallion, flanked by golden lotuses, vibrant roses, and a sheer saffron valance.',
    'A regal temple-inspired toran centered with a crimson-and-gold Surya medallion, flanked by golden lotuses, vibrant roses, and a sheer saffron valance.',
    3450.00, 4400.00, 1550.00, 'Antique Gold-Toned Filigree & Zari Trim', 'Crimson & Gold Seed Beads, Faux Pearls & Organza',
    '36-40 inches standard doorway width', 610.00,
    '["Statement central sunburst emblem encrusted with red and gold beadwork","Symmetrical golden lotus arches, white dahlias, and tangerine-yellow rose clusters","Finished with a pleated sheer saffron-gold organza valance with metallic trim","Brings auspicious warmth and royal grandeur to main doorways","Handcrafted by master artisans"]'::jsonb,
    'published', TRUE, TRUE
),
(
    'rass-trn-05', 'toran', 'Kamadhenu & Turquoise Lotus Toran', 'kamadhenu-and-turquoise-lotus-toran',
    'A traditional auspicious bandhanwar showcasing sacred white Kamadhenu cows beneath golden lotuses, turquoise-magenta beaded florals, and pearl jhumka drops.',
    'A traditional auspicious bandhanwar showcasing sacred white Kamadhenu cows beneath golden lotuses, turquoise-magenta beaded florals, and pearl jhumka drops.',
    3650.00, 4600.00, 1640.00, 'Gold-Toned Jhumka Drop & Beaded Wirework', 'Turquoise & Magenta Seed Beads, Faux Pearls',
    '36-40 inches standard doorway width', 640.00,
    '["Hand-painted sacred Kamadhenu cow motifs adorned with gold ceremonial trappings","Vibrant turquoise, rani-pink, and gold beaded floral medallions with pearl centers","Framed by lavender and sky-blue blossom clusters with cascading pearl tassels","Central miniature gold-and-pearl jhumka bell drop for traditional charm","Perfect for pooja rooms, festive welcome doors, and auspicious gifting"]'::jsonb,
    'published', TRUE, TRUE
),
(
    'rass-trn-06', 'toran', 'Pastel Evil Eye & Dahlia Toran', 'pastel-evil-eye-and-dahlia-toran',
    'A dreamy pastel protective toran featuring three hand-woven ivory mandala discs with beaded evil-eye centers, framed by blush dahlias and powder-blue blooms.',
    'A dreamy pastel protective toran featuring three hand-woven ivory mandala discs with beaded evil-eye centers, framed by blush dahlias and powder-blue blooms.',
    2750.00, 3500.00, 1240.00, 'Silver-Dusted Foil Leaves & Concealed Hanging Loops', 'Woven Cotton Cord, Glass Seed Beads & Silk Florals',
    '36-40 inches standard doorway width', 480.00,
    '["Three woven ivory macrame-style circular discs with pink and blue beaded nazar centers","Lush clusters of pastel pink dahlias, powder-blue ranunculus, and cream roses","Accented with frosted silver glitter leaves for subtle festive shimmer","Combines protective evil-eye symbolism with soft modern pastel aesthetics","Lightweight and ready to hang on any standard doorway"]'::jsonb,
    'published', FALSE, TRUE
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO product_images (product_id, image_url, clean_image_url, alt_text, display_order, is_primary)
SELECT v.product_id, v.image_url, v.image_url, v.alt_text, 0, TRUE
FROM (VALUES
    ('rass-trn-01', '/images/toran/marigold-pearl-garland-toran.webp', 'Marigold & Pearl Garland Toran'),
    ('rass-trn-02', '/images/toran/plum-blush-magnolia-toran.webp', 'Plum & Blush Magnolia Toran'),
    ('rass-trn-03', '/images/toran/lotus-beaded-tassel-toran.webp', 'Beaded Lotus & Pearl Tassel Toran'),
    ('rass-trn-04', '/images/toran/royal-sunburst-saffron-toran.webp', 'Royal Sunburst & Saffron Toran'),
    ('rass-trn-05', '/images/toran/kamadhenu-turquoise-lotus-toran.webp', 'Kamadhenu & Turquoise Lotus Toran'),
    ('rass-trn-06', '/images/toran/pastel-evil-eye-dahlia-toran.webp', 'Pastel Evil Eye & Dahlia Toran')
) AS v(product_id, image_url, alt_text)
WHERE EXISTS (SELECT 1 FROM products p WHERE p.id = v.product_id)
  AND NOT EXISTS (SELECT 1 FROM product_images pi WHERE pi.product_id = v.product_id);

INSERT INTO product_variants (id, product_id, sku, variant_name, option_type, option_value, is_active) VALUES
('var-trn-01-std', 'rass-trn-01', 'RASS-TRN-001', 'Standard Doorway (36-40 in)', 'Size', 'Standard', TRUE),
('var-trn-02-std', 'rass-trn-02', 'RASS-TRN-002', 'Standard Doorway (36-40 in)', 'Size', 'Standard', TRUE),
('var-trn-03-std', 'rass-trn-03', 'RASS-TRN-003', 'Standard Doorway (36-40 in)', 'Size', 'Standard', TRUE),
('var-trn-04-std', 'rass-trn-04', 'RASS-TRN-004', 'Standard Doorway (36-40 in)', 'Size', 'Standard', TRUE),
('var-trn-05-std', 'rass-trn-05', 'RASS-TRN-005', 'Standard Doorway (36-40 in)', 'Size', 'Standard', TRUE),
('var-trn-06-std', 'rass-trn-06', 'RASS-TRN-006', 'Standard Doorway (36-40 in)', 'Size', 'Standard', TRUE)
ON CONFLICT (id) DO NOTHING;

INSERT INTO inventory_items (variant_id, quantity_on_hand, quantity_reserved, low_stock_threshold) VALUES
('var-trn-01-std', 3, 0, 1),
('var-trn-02-std', 2, 0, 1),
('var-trn-03-std', 3, 0, 1),
('var-trn-04-std', 2, 0, 1),
('var-trn-05-std', 2, 0, 1),
('var-trn-06-std', 3, 0, 1)
ON CONFLICT (variant_id) DO NOTHING;

-- 3. Atomic single-transaction admin order cancellation + variant-exact restock
CREATE OR REPLACE FUNCTION cancel_order_atomic(
    p_order_id TEXT,
    p_reason TEXT DEFAULT 'Admin cancellation request',
    p_actor TEXT DEFAULT 'admin'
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
    v_clean_reason TEXT;
    v_clean_actor TEXT;
    v_admin_notes TEXT;
BEGIN
    v_clean_reason := COALESCE(NULLIF(TRIM(p_reason), ''), 'Admin cancellation request');
    v_clean_actor := COALESCE(NULLIF(TRIM(p_actor), ''), 'admin');

    SELECT * INTO v_order
    FROM orders
    WHERE id = p_order_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'status', 404, 'message', 'Order not found.');
    END IF;

    IF v_order.fulfilment_status = 'cancelled' THEN
        RETURN jsonb_build_object('success', false, 'status', 409, 'message', 'Order is already cancelled.');
    END IF;

    SELECT (
        v_order.payment_status = 'failed'
        OR EXISTS (
            SELECT 1 FROM inventory_movements
            WHERE reference_id = p_order_id
              AND movement_type = 'order_restock'
        )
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
                        notes,
                        created_by,
                        created_at
                    ) VALUES (
                        v_inv.id,
                        'order_restock',
                        v_item.quantity,
                        v_new_qty,
                        p_order_id,
                        'Restocked upon cancellation of ' || p_order_id || ': ' || v_clean_reason,
                        v_clean_actor,
                        NOW()
                    );
                    v_restored := v_restored + 1;
                END IF;
            END IF;
        END LOOP;
    END IF;

    -- Release coupon reservation only if unpaid
    IF v_order.payment_status IS DISTINCT FROM 'captured' THEN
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
    END IF;

    v_admin_notes := CASE
        WHEN v_order.payment_status = 'captured' THEN 'Cancelled: ' || v_clean_reason || ' (refund pending confirmation)'
        ELSE 'Cancelled: ' || v_clean_reason
    END;

    UPDATE orders
    SET fulfilment_status = 'cancelled',
        cancelled_reason = v_clean_reason,
        cancelled_at = NOW(),
        admin_notes = v_admin_notes,
        updated_at = NOW()
    WHERE id = p_order_id;

    RETURN jsonb_build_object(
        'success', true,
        'orderId', p_order_id,
        'restocked', v_restored > 0,
        'alreadyRestocked', v_already_restocked,
        'restoredCount', v_restored,
        'couponsReleased', v_coupons_released,
        'adminNotes', v_admin_notes
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION cancel_order_atomic(TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION cancel_order_atomic(TEXT, TEXT, TEXT) TO service_role;
