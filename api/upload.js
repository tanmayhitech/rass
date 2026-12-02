import { createClient } from '@supabase/supabase-js';
import { requireAdmin } from './_auth.js';

const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB limit
const ALLOWED_TYPES = new Map([
  ['image/webp', 'webp'],
  ['image/png', 'png'],
  ['image/jpeg', 'jpeg'],
  ['image/jpg', 'jpeg'],
  ['image/gif', 'gif'],
]);

const supabase = createClient(supabaseUrl, serviceKey);

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST' && req.method !== 'DELETE') {
    return res.status(405).json({ success: false, message: 'Method Not Allowed' });
  }

  const adminUser = await requireAdmin(req, res, supabase);
  if (!adminUser) return;

  try {
    const body = req.body || {};

    if (req.method === 'DELETE' || body.action === 'delete') {
      const rawItems = Array.isArray(body.urls) ? body.urls : (Array.isArray(body.paths) ? body.paths : []);
      const storagePaths = Array.from(
        new Set(
          rawItems
            .map((entry) => {
              const s = String(entry || '').trim();
              const marker = '/storage/v1/object/public/product-images/';
              const idx = s.indexOf(marker);
              const rel = idx !== -1 ? s.slice(idx + marker.length).split('?')[0] : s;
              return rel.replace(/^\/+/, '');
            })
            .filter((rel) => rel && /^(products|catalog|uploads)\/[a-zA-Z0-9._-]+$/.test(rel))
        )
      ).slice(0, 20);

      if (storagePaths.length === 0) {
        return res.status(200).json({ success: true, removedCount: 0 });
      }

      const { error: rmErr } = await supabase.storage.from('product-images').remove(storagePaths);
      if (rmErr) {
        return res.status(500).json({ success: false, message: rmErr.message });
      }
      return res.status(200).json({ success: true, removedCount: storagePaths.length });
    }

    const { image, filename: requestedName, folder = 'uploads' } = body;

    if (!image || typeof image !== 'string') {
      return res.status(400).json({ success: false, message: 'No image data provided' });
    }

    let buffer;
    let contentType = 'image/webp';
    let ext = 'webp';

    if (image.startsWith('data:')) {
      const match = image.match(/^data:([^;]+);base64,(.+)$/);
      if (!match) {
        return res.status(400).json({ success: false, message: 'Invalid data URL format' });
      }
      contentType = match[1].toLowerCase();
      if (!ALLOWED_TYPES.has(contentType)) {
        return res.status(400).json({ success: false, message: `Unsupported image type: ${contentType}` });
      }
      ext = ALLOWED_TYPES.get(contentType);
      buffer = Buffer.from(match[2], 'base64');
    } else {
      buffer = Buffer.from(image, 'base64');
    }

    if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
      return res.status(413).json({
        success: false,
        message: `Image exceeds maximum upload size of ${MAX_UPLOAD_BYTES / (1024 * 1024)} MB.`,
      });
    }

    const safeFolder = String(folder).replace(/[^a-zA-Z0-9_-]/g, '') || 'uploads';
    const uniqueId = `${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;
    const cleanPrefix = (requestedName || 'media').replace(/[^a-zA-Z0-9_-]/g, '-').substring(0, 30);
    const finalFilename = `${safeFolder}/${cleanPrefix}-${uniqueId}.${ext}`;

    const { error } = await supabase.storage.from('product-images').upload(finalFilename, buffer, {
      contentType,
      upsert: true,
    });

    if (error) {
      console.error('[UploadAPI] Supabase storage error:', error);
      return res.status(500).json({ success: false, message: error.message });
    }

    const { data: pubData } = supabase.storage.from('product-images').getPublicUrl(finalFilename);

    return res.status(200).json({
      success: true,
      publicUrl: pubData.publicUrl,
      path: finalFilename,
    });
  } catch (err) {
    console.error('[UploadAPI] Unexpected error:', err);
    return res.status(500).json({ success: false, message: err?.message || 'Upload failed' });
  }
}
