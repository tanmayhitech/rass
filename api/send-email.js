import { createClient } from '@supabase/supabase-js';
import { verifyAdminUser } from './_auth.js';

const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;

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
    const { from, to, subject, html, orderId } = req.body || {};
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

    const supabase = createClient(supabaseUrl, serviceKey);

    // Authorize ONLY verified administrators OR a verified checkout confirmation matching an existing order's email
    let authorized = Boolean(await verifyAdminUser(req, supabase));

    if (!authorized && orderId) {
      const { data: ord } = await supabase
        .from('orders')
        .select('id, customer_email')
        .eq('id', String(orderId))
        .maybeSingle();
      const ownerEmail = String(ord?.customer_email || '').toLowerCase();
      if (
        ord &&
        ownerEmail &&
        recipients.every((r) => {
          const lower = String(r).toLowerCase();
          return lower === ownerEmail || lower === 'rassbyridhima1@gmail.com';
        })
      ) {
        authorized = true;
      }
    }

    if (!authorized) {
      return res.status(403).json({ success: false, message: 'Forbidden: unauthorized email dispatch.' });
    }

    const upstream = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${resendApiKey}`,
      },
      body: JSON.stringify({
        from: from || process.env.RESEND_FROM_EMAIL || 'Rass by Riddhima <onboarding@resend.dev>',
        to: recipients,
        subject,
        html,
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
