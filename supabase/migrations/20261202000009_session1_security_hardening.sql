-- ============================================================================
-- Migration: 20261202000009_session1_security_hardening.sql
-- Description: Session 1 Access Control, Data Exposure & API Security Hardening:
--   1. Replace is_admin() to trust ONLY server-managed app_metadata.role or
--      explicit admin email allowlist (never user-editable raw_user_meta_data).
--   2. Drop open WITH CHECK (TRUE) storefront INSERT policies and revoke
--      direct client INSERT/UPDATE/DELETE privileges on checkout & admin tables.
--   3. Revoke EXECUTE on ALL legacy SECURITY DEFINER RPCs from PUBLIC/anon/
--      authenticated and pin safe search_path on every privileged function.
--   4. Restrict public SELECT on product_variants & product_images to
--      published products only, and restrict direct coupons reads to admins.
--   5. Create private RLS-locked tables for customer_inquiries and
--      newsletter_subscribers (replacing public storage JSON files).
--   6. Deactivate TESTPAY test coupon row in database.
-- ============================================================================

-- 1. Hardened is_admin(): trusts ONLY server-controlled raw_app_meta_data or explicit email allowlist
CREATE OR REPLACE FUNCTION is_admin()
RETURNS BOOLEAN AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_jwt_role TEXT := COALESCE(auth.jwt() ->> 'role', '');
    v_jwt_email TEXT := LOWER(TRIM(COALESCE(auth.jwt() ->> 'email', '')));
    v_app_role TEXT := LOWER(TRIM(COALESCE(auth.jwt() -> 'app_metadata' ->> 'role', '')));
    v_db_email TEXT;
    v_db_app_role TEXT;
BEGIN
    IF auth.role() = 'service_role' OR v_jwt_role = 'service_role' THEN
        RETURN TRUE;
    END IF;

    IF auth.role() <> 'authenticated' OR v_uid IS NULL THEN
        RETURN FALSE;
    END IF;

    SELECT LOWER(TRIM(COALESCE(email, ''))),
           LOWER(TRIM(COALESCE(raw_app_meta_data ->> 'role', '')))
    INTO v_db_email, v_db_app_role
    FROM auth.users
    WHERE id = v_uid
      AND banned_until IS NULL;

    IF NOT FOUND THEN
        RETURN FALSE;
    END IF;

    RETURN (
        v_db_app_role IN ('admin', 'superadmin')
        OR v_app_role IN ('admin', 'superadmin')
        OR v_db_email IN ('admin@rassbyriddhima.com', 'rass.admin.riddhima@gmail.com')
        OR v_jwt_email IN ('admin@rassbyriddhima.com', 'rass.admin.riddhima@gmail.com')
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth, pg_temp;

REVOKE ALL ON FUNCTION is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION is_admin() TO anon, authenticated, service_role;

-- 2. Drop open storefront INSERT policies & revoke direct client mutations
DROP POLICY IF EXISTS "Storefront insert order" ON orders;
DROP POLICY IF EXISTS "Storefront insert order items" ON order_items;
DROP POLICY IF EXISTS "Storefront insert redemption" ON coupon_redemptions;

REVOKE INSERT, UPDATE, DELETE ON
    orders,
    order_items,
    coupon_redemptions,
    payment_transactions,
    refunds,
    inventory_items,
    inventory_movements,
    webhook_events,
    audit_logs,
    shipments,
    customers,
    customer_addresses,
    products,
    product_variants,
    product_images,
    coupons,
    categories
FROM PUBLIC, anon, authenticated;

GRANT ALL ON
    orders,
    order_items,
    coupon_redemptions,
    payment_transactions,
    refunds,
    inventory_items,
    inventory_movements,
    webhook_events,
    audit_logs,
    shipments,
    customers,
    customer_addresses,
    products,
    product_variants,
    product_images,
    coupons,
    categories
TO service_role;

GRANT SELECT ON categories, products, product_variants, product_images TO anon, authenticated;
GRANT SELECT ON orders, order_items, coupons TO authenticated;

-- 3. Restrict direct variant/image reads to published parent products & coupons to admin
DROP POLICY IF EXISTS "Public read active variants" ON product_variants;
CREATE POLICY "Public read active variants"
ON product_variants FOR SELECT
USING (
    (
        is_active = TRUE
        AND EXISTS (
            SELECT 1 FROM products p
            WHERE p.id = product_variants.product_id
              AND (p.status = 'published' OR p.status IS NULL)
        )
    )
    OR is_admin()
);

DROP POLICY IF EXISTS "Public read product images" ON product_images;
CREATE POLICY "Public read product images"
ON product_images FOR SELECT
USING (
    EXISTS (
        SELECT 1 FROM products p
        WHERE p.id = product_images.product_id
          AND (p.status = 'published' OR p.status IS NULL)
    )
    OR is_admin()
);

DROP POLICY IF EXISTS "Public view active coupons" ON coupons;
CREATE POLICY "Admin view coupons"
ON coupons FOR SELECT
USING (is_admin());

-- 4. Private tables for Customer Inquiries & Newsletter Subscribers (replacing public storage JSON)
CREATE TABLE IF NOT EXISTS customer_inquiries (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT,
    subject TEXT NOT NULL DEFAULT 'General Inquiry',
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'unread' CHECK (status IN ('unread', 'read', 'replied')),
    source TEXT NOT NULL DEFAULT 'contact_form',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_customer_inquiries_created ON customer_inquiries(created_at DESC);
ALTER TABLE customer_inquiries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON customer_inquiries FROM PUBLIC, anon, authenticated;
GRANT ALL ON customer_inquiries TO service_role;
CREATE POLICY "Admin manage customer inquiries"
ON customer_inquiries FOR ALL
USING (is_admin());

CREATE TABLE IF NOT EXISTS newsletter_subscribers (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    email TEXT UNIQUE NOT NULL,
    source TEXT NOT NULL DEFAULT 'footer',
    subscribed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_newsletter_subscribed_at ON newsletter_subscribers(subscribed_at DESC);
ALTER TABLE newsletter_subscribers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON newsletter_subscribers FROM PUBLIC, anon, authenticated;
GRANT ALL ON newsletter_subscribers TO service_role;
CREATE POLICY "Admin manage newsletter subscribers"
ON newsletter_subscribers FOR ALL
USING (is_admin());

-- 5. Lock down ALL legacy and newer SECURITY DEFINER RPCs exclusively to service_role
DO $$
DECLARE
    v_sig TEXT;
    v_sigs TEXT[] := ARRAY[
        'reserve_inventory_atomic(TEXT, TEXT, INT)',
        'release_inventory_atomic(TEXT, TEXT, INT)',
        'deduct_inventory_atomic(TEXT, TEXT, INT)',
        'validate_and_apply_coupon(TEXT, NUMERIC, TEXT)',
        'verify_and_capture_payment_atomic(TEXT, TEXT, TEXT, NUMERIC)',
        'adjust_inventory_atomic(TEXT, INT, TEXT, TEXT, TEXT)',
        'create_order_atomic(JSONB, JSONB)',
        'fail_payment_and_release_atomic(TEXT, TEXT)',
        'redeem_coupon_atomic(UUID, TEXT, TEXT, NUMERIC)',
        'release_coupon_redemption_atomic(TEXT)',
        'create_product_atomic(JSONB, JSONB, JSONB, JSONB)',
        'update_product_atomic(TEXT, JSONB, BOOLEAN, JSONB)',
        'save_product_variants_atomic(TEXT, JSONB)'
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

-- 6. Disable TESTPAY coupon in production database
UPDATE coupons
SET is_active = FALSE,
    updated_at = NOW()
WHERE UPPER(code) = 'TESTPAY'
  AND is_active IS DISTINCT FROM FALSE;
