import { createClient } from '@supabase/supabase-js';
import { verifyAdminUser } from './_auth.js';
import { verifyOrderAccessToken } from './_orderAuth.js';

const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildServerOrderConfirmationEmail(order, items) {
  const rows = (items || [])
    .map(
      (i) => `
      <tr>
        <td style="padding:10px 0;border-bottom:1px solid #F0ECE4;font-size:13px;color:#22201E;">
          <strong>${escapeHtml(i.product_title_snapshot)}</strong>
          <div style="font-size:11.5px;color:#78736B;">Qty: ${Number(i.quantity) || 1}${i.variant_name_snapshot ? ` &bull; ${escapeHtml(i.variant_name_snapshot)}` : ''}</div>
        </td>
        <td style="padding:10px 0;border-bottom:1px solid #F0ECE4;text-align:right;font-size:13px;font-weight:600;color:#22201E;">
          ₹${(Number(i.line_subtotal) || 0).toLocaleString('en-IN')}
        </td>
      </tr>`
    )
    .join('');

  return `
    <!DOCTYPE html>
    <html lang="en">
      <body style="margin:0;padding:24px;background:#F6F4EE;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#22201E;">
        <div style="max-width:560px;margin:0 auto;background:#FFFFFF;border-radius:12px;border:1px solid #EAE5DC;padding:30px;">
          <div style="text-align:center;border-bottom:1px solid #F0ECE4;padding-bottom:20px;margin-bottom:22px;">
            <div style="font-family:Georgia,serif;font-size:28px;letter-spacing:0.28em;color:#1F1D1B;">R A S S</div>
            <div style="font-size:10px;letter-spacing:0.32em;color:#8C867E;margin-top:4px;">BY RIDDHIMA</div>
          </div>
          <h2 style="font-family:Georgia,serif;font-size:21px;margin:0 0 12px 0;text-align:center;">Thank You for Your Order</h2>
          <p style="font-size:14px;line-height:1.6;color:#55504A;">
            Hi ${escapeHtml(order.customer_name || 'Patron')}, we have received and confirmed order <strong>#${escapeHtml(order.id)}</strong>. Our team is carefully preparing your pieces.
          </p>
          <table style="width:100%;border-collapse:collapse;margin-top:16px;">${rows}</table>
          <table style="width:100%;margin-top:14px;font-size:13px;">
            <tr><td style="color:#6B655D;padding:3px 0;">Subtotal:</td><td style="text-align:right;">₹${(Number(order.subtotal) || 0).toLocaleString('en-IN')}</td></tr>
            ${Number(order.discount_amount) > 0 ? `<tr><td style="color:#2E683E;padding:3px 0;">Discount:</td><td style="color:#2E683E;text-align:right;">-₹${Number(order.discount_amount).toLocaleString('en-IN')}</td></tr>` : ''}
            <tr><td style="color:#6B655D;padding:3px 0;">Shipping:</td><td style="text-align:right;">${Number(order.shipping_fee) === 0 ? 'Complimentary' : `₹${Number(order.shipping_fee).toLocaleString('en-IN')}`}</td></tr>
            <tr><td style="font-weight:700;padding-top:8px;">Total Paid:</td><td style="font-weight:700;text-align:right;padding-top:8px;">₹${(Number(order.total_amount) || 0).toLocaleString('en-IN')}</td></tr>
          </table>
        </div>
      </body>
    </html>
  `;
}

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, message: 'Method Not Allowed' });
  }

  const resendApiKey = process.env.RESEND_API_KEY;
  if (!resendApiKey) {
    return res.status(500).json({ success: false, message: 'Server RESEND_API_KEY is not configured.' });
  }

  if (!supabaseUrl || !serviceKey) {
    return res.status(500).json({ success: false, message: 'Server authentication is not configured.' });
  }

  try {
    const { from, to, subject, html, orderId, orderToken, emailType } = req.body || {};
    const supabase = createClient(supabaseUrl, serviceKey);
    const adminUser = await verifyAdminUser(req, supabase);

    const defaultFrom = process.env.RESEND_FROM_EMAIL || 'Rass by Riddhima <onboarding@resend.dev>';
    let finalFrom = defaultFrom;
    let finalRecipients = [];
    let finalSubject = '';
    let finalHtml = '';

    if (adminUser) {
      const recipients = Array.isArray(to) ? to : [to];
      if (
        !to ||
        recipients.length === 0 ||
        recipients.length > 5 ||
        typeof subject !== 'string' ||
        subject.length > 200 ||
        typeof html !== 'string' ||
        html.length > 200000
      ) {
        return res.status(400).json({ success: false, message: 'Invalid or oversized email payload.' });
      }
      finalFrom = from || defaultFrom;
      finalRecipients = recipients;
      finalSubject = subject;
      finalHtml = html;
    } else {
      // Non-admin callers MUST prove cryptographic order ownership via orderToken
      // and may only trigger server-rendered transactional confirmation for a captured order.
      if (emailType !== 'order_confirmation' || !orderId || !orderToken) {
        return res.status(403).json({
          success: false,
          message: 'Forbidden: verified administrator or signed order token required.',
        });
      }

      const { data: ord, error: ordErr } = await supabase
        .from('orders')
        .select('*')
        .eq('id', String(orderId))
        .maybeSingle();

      if (ordErr || !ord || !ord.customer_email) {
        return res.status(403).json({ success: false, message: 'Forbidden: order not found.' });
      }

      if (!verifyOrderAccessToken(ord.id, ord.customer_email, String(orderToken))) {
        return res.status(403).json({ success: false, message: 'Forbidden: invalid order verification token.' });
      }

      if (ord.payment_status !== 'captured') {
        return res.status(409).json({ success: false, message: 'Order payment is not captured yet.' });
      }

      const { data: items } = await supabase
        .from('order_items')
        .select('*')
        .eq('order_id', ord.id);

      const isSandbox = defaultFrom.includes('onboarding@resend.dev');
      finalFrom = defaultFrom;
      finalRecipients = isSandbox ? ['rassbyridhima1@gmail.com'] : [ord.customer_email];
      finalSubject = isSandbox
        ? `[For ${ord.customer_email}] Order Confirmation #${ord.id} — Rass by Riddhima`
        : `Order Confirmation #${ord.id} — Rass by Riddhima`;
      finalHtml = buildServerOrderConfirmationEmail(ord, items || []);
    }

    const upstream = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${resendApiKey}`,
      },
      body: JSON.stringify({
        from: finalFrom,
        to: finalRecipients,
        subject: finalSubject,
        html: finalHtml,
      }),
    });

    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      return res.status(upstream.status).json({
        success: false,
        message: data.message || `Email dispatch failed (HTTP ${upstream.status})`,
      });
    }

    return res.status(200).json({ success: true, id: data.id });
  } catch (err) {
    return res.status(500).json({ success: false, message: err?.message || 'Unexpected email error' });
  }
}
