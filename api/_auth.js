const TRUSTED_ADMIN_ROLES = new Set(['admin', 'superadmin']);
const ALLOWED_ADMIN_EMAILS = new Set([
  'admin@rassbyriddhima.com',
  'rass.admin.riddhima@gmail.com',
]);

/**
 * Verifies Bearer token and returns the authenticated admin user or null (without writing HTTP response).
 */
export async function verifyAdminUser(req, supabase) {
  const authHeader = req.headers?.authorization || req.headers?.Authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) return null;

  try {
    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data?.user) return null;

    const user = data.user;
    // Trust only server-controlled app_metadata.role or explicit server admin email allowlist (never user_metadata)
    const appRole = String(user.app_metadata?.role || '').toLowerCase();
    const email = String(user.email || '').toLowerCase();

    if (!TRUSTED_ADMIN_ROLES.has(appRole) && !ALLOWED_ADMIN_EMAILS.has(email)) {
      return null;
    }
    return user;
  } catch {
    return null;
  }
}

/**
 * Enforces verified admin authentication on privileged server endpoints.
 */
export async function requireAdmin(req, res, supabase) {
  const authHeader = req.headers?.authorization || req.headers?.Authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ success: false, message: 'Authentication required for admin operation.' });
    return null;
  }

  const adminUser = await verifyAdminUser(req, supabase);
  if (!adminUser) {
    res.status(403).json({ success: false, message: 'Forbidden: verified administrator privileges required.' });
    return null;
  }

  return adminUser;
}
