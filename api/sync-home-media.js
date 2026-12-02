import { createClient } from '@supabase/supabase-js';
import { requireAdmin } from './_auth.js';

const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;

const supabase = createClient(supabaseUrl, serviceKey);

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  // GET: Public storefront fetch for home-media-config.json
  if (req.method === 'GET') {
    try {
      const pub = supabase.storage.from('product-images').getPublicUrl('home-media-config.json').data.publicUrl;
      const resp = await fetch(`${pub}?t=${Date.now()}`);
      if (resp.ok) {
        const json = await resp.json();
        return res.status(200).json({ success: true, data: json });
      }
      return res.status(404).json({ success: false, message: 'No custom config found' });
    } catch (e) {
      return res.status(500).json({ success: false, message: e.message });
    }
  }

  // POST: Admin-only write to home-media-config.json
  if (req.method === 'POST') {
    const adminUser = await requireAdmin(req, res, supabase);
    if (!adminUser) return;

    try {
      const { items } = req.body || {};
      if (!Array.isArray(items) || items.length > 100) {
        return res.status(400).json({ success: false, message: 'Invalid items array' });
      }

      const buffer = Buffer.from(JSON.stringify(items, null, 2));
      const { error } = await supabase.storage.from('product-images').upload('home-media-config.json', buffer, {
        contentType: 'application/json',
        upsert: true,
      });

      if (error) {
        return res.status(500).json({ success: false, message: error.message });
      }

      const pub = supabase.storage.from('product-images').getPublicUrl('home-media-config.json').data.publicUrl;
      return res.status(200).json({ success: true, publicUrl: pub });
    } catch (err) {
      return res.status(500).json({ success: false, message: err?.message || 'Sync failed' });
    }
  }

  return res.status(405).json({ success: false, message: 'Method Not Allowed' });
}
