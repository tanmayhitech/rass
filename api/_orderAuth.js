import crypto from 'crypto';

function getOrderSigningSecret() {
  const secret =
    process.env.RAZORPAY_KEY_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY;
  if (!secret) {
    throw new Error('Server signing secret is not configured.');
  }
  return secret;
}

export function createOrderAccessToken(orderId, customerEmail) {
  const normalizedEmail = String(customerEmail || '').trim().toLowerCase();
  const payload = `${orderId}:${normalizedEmail}`;
  return crypto.createHmac('sha256', getOrderSigningSecret()).update(payload).digest('hex');
}

export function verifyOrderAccessToken(orderId, customerEmail, token) {
  if (!orderId || !token || typeof token !== 'string') return false;
  const expected = createOrderAccessToken(orderId, customerEmail);
  if (expected.length !== token.length) return false;
  return crypto.timingSafeEqual(Buffer.from(expected, 'utf8'), Buffer.from(token, 'utf8'));
}
