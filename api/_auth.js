const TRUSTED_ADMIN_ROLES = new Set(['admin', 'superadmin']);
const ALLOWED_ADMIN_EMAILS = new Set([
  'admin@rassbyriddhima.com',
  'rass.admin.riddhima@gmail.com',
]);

/**
 * Verifies Bearer token and returns the authenticated admin user or null (without writing HTTP response).
 */
async function verifyAdminWithReason(req, supabase) {
  const authHeader = req.headers?.authorization || req.headers?.Authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) return { user: null, status: 401, message: 'Authentication required for admin operation.' };

  try {
    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data?.user) {
      return {
        user: null,
        status: 401,
        message: error?.message ? `Session expired or invalid (${error.message}). Please log in again.` : 'Session expired or invalid. Please log in again.',
      };
    }

    const user = data.user;
    // Trust only server-controlled app_metadata.role or explicit server admin email allowlist (never user_metadata)
    const appRole = String(user.app_metadata?.role || '').toLowerCase();
    const email = String(user.email || '').toLowerCase();

    if (!TRUSTED_ADMIN_ROLES.has(appRole) && !ALLOWED_ADMIN_EMAILS.has(email)) {
      return { user: null, status: 403, message: 'Forbidden: verified administrator privileges required.' };
    }
    return { user, status: 200 };
  } catch {
    return { user: null, status: 401, message: 'Unable to verify admin session. Please log in again.' };
  }
}

/**
 * Verifies Bearer token and returns the authenticated admin user or null (without writing HTTP response).
 */
export async function verifyAdminUser(req, supabase) {
  const result = await verifyAdminWithReason(req, supabase);
  return result.user;
}

/**
 * Enforces verified admin authentication on privileged server endpoints.
 */
export async function requireAdmin(req, res, supabase) {
  const result = await verifyAdminWithReason(req, supabase);
  if (!result.user) {
    res.status(result.status || 401).json({ success: false, message: result.message });
    return null;
  }

  return result.user;
}
