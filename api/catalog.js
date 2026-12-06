import { createClient } from '@supabase/supabase-js';
import { requireAdmin, verifyAdminUser } from './_auth.js';
import { createOrderAccessToken, verifyOrderAccessToken } from './_orderAuth.js';

const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;

const ADMIN_ONLY_ACTIONS = new Set([
  'update_product',
  'create_product',
  'save_variants',
  'update_status',
  'delete_product',
  'adjust_stock',
  'get_inventory_movements',
  'update_low_stock_threshold',
  'get_orders',
  'sync_order',
  'cancel_order',
  'delete_order',
  'save_coupon',
  'delete_coupon',
  'get_coupon_redemptions',
  'save_campaign',
  'get_inquiries',
  'update_inquiry',
  'delete_inquiry',
  'get_newsletter_subscribers',
]);

const CANONICAL_CATEGORY_NAMES = {
  rings: 'Rings',
  earrings: 'Earrings',
  jhumka: 'Dome Jhumka',
  'kangan-sets': 'Kangan Sets',
  kangna: 'Kangna',
  necklaces: 'Necklaces',
  bracelets: 'Bracelets',
  western: 'Western Jewellery',
  tribal: 'Tribal Jewellery',
  kadas: 'Kadas',
  accessories: 'Earpins & Bugadi',
  toran: 'Toran',
};

async function ensureCategoryExists(supabase, categoryId) {
  const cleanCat = String(categoryId || '').trim().toLowerCase();
  if (!cleanCat) return;
  const label = CANONICAL_CATEGORY_NAMES[cleanCat] || cleanCat.charAt(0).toUpperCase() + cleanCat.slice(1);
  try {
    await supabase.from('categories').upsert(
      {
        id: cleanCat,
        name: label,
        slug: cleanCat,
        is_active: true,
      },
      { onConflict: 'id', ignoreDuplicates: true }
    );
  } catch {
    // Non-blocking best-effort category ensure
  }
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isTestPayEnabled() {
  return (
    process.env.ALLOW_TESTPAY === 'true' &&
    process.env.VERCEL_ENV !== 'production' &&
    process.env.NODE_ENV !== 'production'
  );
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function dispatchServerResendEmail({ to, subject, html }) {
  const resendApiKey = process.env.RESEND_API_KEY;
  if (!resendApiKey) return { sent: false, reason: 'RESEND_API_KEY not configured' };
  const from = process.env.RESEND_FROM_EMAIL || 'Rass by Riddhima <onboarding@resend.dev>';
  const rawList = Array.isArray(to) ? to : [to];
  const isSandbox = from.includes('onboarding@resend.dev');
  const finalTo = isSandbox ? ['rassbyridhima1@gmail.com'] : rawList;
  const finalSubject = isSandbox && !rawList.every((r) => String(r).toLowerCase() === 'rassbyridhima1@gmail.com')
    ? `[For ${rawList.join(', ')}] ${subject}`
    : subject;
  try {
    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${resendApiKey}`,
      },
      body: JSON.stringify({ from, to: finalTo, subject: finalSubject, html }),
    });
    return { sent: resp.ok };
  } catch (err) {
    return { sent: false, reason: err?.message || 'Resend dispatch error' };
  }
}

function slugifyProductTitle(text, fallback = 'product') {
  const clean = String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  return clean || String(fallback || 'product').toLowerCase();
}

function isMissingFunctionRpc(err) {
  if (!err) return false;
  return (
    err.code === 'PGRST202' ||
    err.code === '42883' ||
    String(err.message || '').toLowerCase().includes('could not find the function')
  );
}

function buildNormalizedImageRows(product) {
  const title = (product?.name || product?.title || product?.id || 'Jewellery Design').trim();
  const candidates = [];

  if (Array.isArray(product?.galleryImages) && product.galleryImages.length > 0) {
    const sorted = [...product.galleryImages].sort((a, b) => {
      if (Boolean(a?.isPrimary) !== Boolean(b?.isPrimary)) return a?.isPrimary ? -1 : 1;
      return (Number(a?.displayOrder) || 0) - (Number(b?.displayOrder) || 0);
    });
    for (const item of sorted) {
      const url = String(item?.url || item?.imageUrl || '').trim();
      if (!url) continue;
      candidates.push({
        url,
        cleanUrl: String(item?.cleanUrl || url).trim() || url,
        altText: String(item?.altText || '').trim(),
        isPrimary: Boolean(item?.isPrimary),
      });
    }
  } else {
    const primaryUrl = String(product?.image || '').trim();
    if (primaryUrl) {
      candidates.push({
        url: primaryUrl,
        cleanUrl: String(product?.cleanImage || primaryUrl).trim() || primaryUrl,
        altText: '',
        isPrimary: true,
      });
    }
    if (Array.isArray(product?.additionalImages)) {
      for (const rawUrl of product.additionalImages) {
        const u = String(rawUrl || '').trim();
        if (u) candidates.push({ url: u, cleanUrl: u, altText: '', isPrimary: false });
      }
    }
  }

  const deduped = [];
  const seen = new Set();
  for (const c of candidates) {
    if (seen.has(c.url)) continue;
    seen.add(c.url);
    deduped.push(c);
  }

  let primaryAssigned = false;
  const normalized = deduped.map((c, idx) => {
    const isPrim = !primaryAssigned && (c.isPrimary || idx === 0);
    if (isPrim) primaryAssigned = true;
    return {
      image_url: c.url,
      clean_image_url: c.cleanUrl || c.url,
      alt_text: c.altText || (isPrim ? title : `${title} — Angle ${idx + 1}`),
      display_order: idx,
      is_primary: isPrim,
    };
  });

  if (normalized.length > 0 && !normalized.some((r) => r.is_primary)) {
    normalized[0].is_primary = true;
  }
  return normalized;
}

async function cleanupUploadedStorageUrls(supabase, urls) {
  if (!Array.isArray(urls) || urls.length === 0) return;
  const marker = '/storage/v1/object/public/product-images/';
  const relPaths = Array.from(
    new Set(
      urls
        .map((u) => {
          const s = String(u || '').trim();
          const idx = s.indexOf(marker);
          if (idx === -1) return '';
          return s.slice(idx + marker.length).split('?')[0].replace(/^\/+/, '');
        })
        .filter((rel) => rel && /^(products|catalog|uploads)\/[a-zA-Z0-9._-]+$/.test(rel))
    )
  ).slice(0, 20);

  if (relPaths.length === 0) return;
  const { error } = await supabase.storage.from('product-images').remove(relPaths);
  if (error) {
    console.warn('[CatalogAPI] Failed to remove orphaned storage uploads:', error.message);
  }
}

async function validateCouponInDb(supabase, { code, subtotal, customerEmail }) {
  const formatted = String(code || '').trim().toUpperCase();
  if (!formatted) {
    return { valid: false, message: 'Coupon code is required.', discountAmount: 0 };
  }

  const { data: couponRow, error: fetchErr } = await supabase
    .from('coupons')
    .select('*')
    .eq('code', formatted)
    .maybeSingle();

  if (fetchErr) throw new Error(`Coupon lookup failed: ${fetchErr.message}`);
  if (!couponRow) {
    return { valid: false, message: 'Invalid coupon code.', discountAmount: 0 };
  }
  if (couponRow.is_active === false) {
    return { valid: false, message: 'This coupon is currently inactive.', discountAmount: 0 };
  }
  const startsAt = couponRow.start_date ? Date.parse(couponRow.start_date) : 0;
  if (startsAt && startsAt > Date.now()) {
    return { valid: false, message: 'This coupon is not active yet.', discountAmount: 0 };
  }
  const exp = couponRow.expiry_date || couponRow.end_date;
  if (exp && new Date(exp).getTime() < Date.now()) {
    return { valid: false, message: 'This coupon has expired.', discountAmount: 0 };
  }
  const minOrder = Number(couponRow.min_order_value) || 0;
  const orderSubtotal = Number(subtotal) || 0;
  if (orderSubtotal < minOrder) {
    return {
      valid: false,
      message: `Minimum order value of ₹${minOrder.toLocaleString('en-IN')} required.`,
      discountAmount: 0,
    };
  }
  const maxRedemptions = Number(couponRow.max_redemptions) || 0;
  const redemptionCount = Number(couponRow.redemption_count ?? couponRow.current_redemptions) || 0;
  if (maxRedemptions > 0 && redemptionCount >= maxRedemptions) {
    return { valid: false, message: 'This coupon has reached its maximum redemptions limit.', discountAmount: 0 };
  }

  const maxPerCust = Number(couponRow.max_per_customer) || 1;
  if (customerEmail && maxPerCust > 0) {
    const { count: custCount, error: custErr } = await supabase
      .from('coupon_redemptions')
      .select('id', { count: 'exact', head: true })
      .eq('coupon_id', couponRow.id)
      .eq('customer_email', String(customerEmail).trim().toLowerCase());
    if (custErr) {
      throw new Error(`Unable to verify per-customer coupon eligibility: ${custErr.message}`);
    }
    if ((custCount || 0) >= maxPerCust) {
      return {
        valid: false,
        message: 'You have already reached the redemption limit for this promotion.',
        discountAmount: 0,
      };
    }
  }

  const dType = couponRow.discount_type || 'percentage';
  const dVal = Number(couponRow.discount_value) || 0;
  const cap = Number(couponRow.max_discount_cap) || 0;
  let discountAmount = 0;
  if (couponRow.code === 'TESTPAY') {
    if (!isTestPayEnabled()) {
      return { valid: false, message: 'This test coupon is disabled in production.', discountAmount: 0 };
    }
    discountAmount = orderSubtotal > 1 ? orderSubtotal - 1 : 0;
  } else if (dType === 'percentage') {
    discountAmount = Math.round((orderSubtotal * dVal) / 100);
    if (cap > 0 && discountAmount > cap) discountAmount = cap;
  } else {
    discountAmount = Math.min(dVal, orderSubtotal);
  }

  return {
    valid: true,
    message: `Coupon "${couponRow.code}" applied successfully! You saved ₹${discountAmount.toLocaleString('en-IN')}`,
    discountAmount,
    coupon: couponRow,
  };
}

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, message: 'Method Not Allowed' });
  }

  if (!serviceKey) {
    return res.status(500).json({ success: false, message: 'SUPABASE_SERVICE_ROLE_KEY is not configured.' });
  }

  const supabase = createClient(supabaseUrl, serviceKey);

  try {
    const { action, product, productId, variantId, quantityChange, notes, status } = req.body || {};
    let authenticatedAdmin = null;

    if (ADMIN_ONLY_ACTIONS.has(action)) {
      authenticatedAdmin = await requireAdmin(req, res, supabase);
      if (!authenticatedAdmin) return;
    }

    if (action === 'get_catalog') {
      const isAdminCaller = Boolean(await verifyAdminUser(req, supabase));
      let prodQuery = supabase
        .from('products')
        .select('*')
        .order('created_at', { ascending: false });
      if (!isAdminCaller) {
        prodQuery = prodQuery.or('status.eq.published,status.is.null');
      }
      const { data: remoteProducts, error: pErr } = await prodQuery;
      if (pErr) throw new Error(pErr.message);
      const allowedProductIds = new Set((remoteProducts || []).map((p) => p.id));

      let imgQuery = supabase
        .from('product_images')
        .select('*')
        .order('is_primary', { ascending: false })
        .order('display_order', { ascending: true });
      const { data: remoteImagesRaw, error: imgErr } = await imgQuery;
      if (imgErr) throw new Error(`Product images fetch error: ${imgErr.message}`);
      const remoteImages = (remoteImagesRaw || []).filter((img) => isAdminCaller || allowedProductIds.has(img.product_id));
      const imageMap = new Map();
      const galleryMap = new Map();
      const seenGalleryUrlByProduct = new Map();
      if (remoteImages) {
        for (const img of remoteImages) {
          if (!imageMap.has(img.product_id) || img.is_primary) {
            imageMap.set(img.product_id, { image_url: img.image_url, clean_image_url: img.clean_image_url });
          }
          if (!galleryMap.has(img.product_id)) {
            galleryMap.set(img.product_id, []);
            seenGalleryUrlByProduct.set(img.product_id, new Set());
          }
          const url = String(img.image_url || '').trim();
          const seenSet = seenGalleryUrlByProduct.get(img.product_id);
          if (url && !seenSet.has(url)) {
            seenSet.add(url);
            galleryMap.get(img.product_id).push({
              url,
              cleanUrl: img.clean_image_url || url,
              altText: String(img.alt_text || '').trim(),
              displayOrder: Number(img.display_order) || 0,
              isPrimary: Boolean(img.is_primary),
            });
          }
        }
      }

      const { data: remoteVariantsRaw, error: varErr } = await supabase.from('product_variants').select('*');
      if (varErr) throw new Error(`Variants fetch error: ${varErr.message}`);
      const remoteVariants = (remoteVariantsRaw || []).filter(
        (v) => isAdminCaller || (allowedProductIds.has(v.product_id) && v.is_active !== false)
      );
      const { data: remoteInventory, error: invErr } = await supabase.from('inventory_items').select('*');
      if (invErr) throw new Error(`Inventory fetch error: ${invErr.message}`);

      const invMap = new Map();
      const reservedMap = new Map();
      const thresholdMap = new Map();
      if (remoteInventory) {
        for (const inv of remoteInventory) {
          const onHand = Number(inv.quantity_on_hand) || 0;
          const reserved = Math.max(0, Number(inv.quantity_reserved) || 0);
          invMap.set(inv.variant_id, Math.max(0, onHand - reserved));
          reservedMap.set(inv.variant_id, reserved);
          thresholdMap.set(inv.variant_id, inv.low_stock_threshold ?? 3);
        }
      }

      const variantMap = new Map();
      const allParsedVariants = [];
      if (remoteVariants) {
        for (const v of remoteVariants) {
          const isVarActive = v.is_active !== false;
          if (!isAdminCaller && !isVarActive) continue;
          if (!variantMap.has(v.product_id)) {
            variantMap.set(v.product_id, []);
          }
          const availableStock = invMap.get(v.id) ?? 0;
          const threshold = thresholdMap.get(v.id) ?? 3;
          const parsedV = {
            id: v.id,
            productId: v.product_id,
            sku: v.sku,
            variantName: v.variant_name || 'Standard',
            optionType: v.option_type || 'Standard',
            optionValue: v.option_value || 'Standard',
            ...(v.price_override != null ? { priceOverride: Number(v.price_override) } : {}),
            isActive: isVarActive,
            stockQuantity: isAdminCaller ? availableStock : Math.min(availableStock, 25),
            reservedQuantity: isAdminCaller ? (reservedMap.get(v.id) ?? 0) : 0,
            lowStockThreshold: isAdminCaller ? threshold : 3,
          };
          variantMap.get(v.product_id).push(parsedV);
          allParsedVariants.push(parsedV);
        }
      }

      const visibleRemoteProducts = isAdminCaller
        ? (remoteProducts || [])
        : (remoteProducts || []).filter((r) => r.status === 'published' || !r.status);

      const formattedProducts = visibleRemoteProducts.map((remote) => {
        const attachedVariants = variantMap.get(remote.id) || [];
        const activeVariants = attachedVariants.filter((v) => v.isActive !== false);
        const rawAvailableStock = activeVariants.length > 0
          ? activeVariants.reduce((sum, v) => sum + (v.stockQuantity || 0), 0)
          : 0;
        const exposedStockCount = isAdminCaller ? rawAvailableStock : Math.min(rawAvailableStock, 25);
        const primarySku = activeVariants[0]?.sku || attachedVariants[0]?.sku || `RASS-SKU-${remote.id.toUpperCase()}`;
        const imgInfo = imageMap.get(remote.id);
        const galleryItems = galleryMap.get(remote.id) || [];
        const primaryUrl = imgInfo?.image_url || galleryItems[0]?.url || '/images/western/scarlet-bee-necklace.png';
        const extraUrls = galleryItems.map((g) => g.url).filter((u) => u && u !== primaryUrl);

        return {
          id: remote.id,
          name: remote.title,
          title: remote.title,
          slug: remote.slug,
          category: remote.category_id || 'western',
          categoryDisplay: remote.category_id ? remote.category_id.replace('-', ' ') : 'Western Jewellery',
          price: Number(remote.base_price) || 0,
          originalPrice: remote.compare_at_price ? Number(remote.compare_at_price) : undefined,
          ...(isAdminCaller && remote.cost_price ? { costPrice: Number(remote.cost_price) } : {}),
          image: primaryUrl,
          cleanImage: imgInfo?.clean_image_url || primaryUrl,
          ...(extraUrls.length > 0 ? { additionalImages: extraUrls } : {}),
          ...(galleryItems.length > 0 ? { galleryImages: galleryItems } : {}),
          description: remote.short_description || remote.long_description || '',
          ...(remote.seo_title ? { seoTitle: remote.seo_title } : {}),
          ...(remote.seo_description ? { seoDescription: remote.seo_description } : {}),
          details: Array.isArray(remote.details) ? remote.details : [],
          metal: remote.metal_type || '18k Gold Vermeil',
          gemstones: remote.gemstones || '',
          dimensions: remote.dimensions || '',
          weight: remote.weight_grams ? `${remote.weight_grams}g` : '10g',
          sku: primarySku,
          inStock: (remote.status === 'published' || !remote.status) && rawAvailableStock > 0,
          isBestseller: Boolean(remote.is_bestseller),
          isNew: Boolean(remote.is_new),
          status: remote.status || 'published',
          variants: attachedVariants,
          stockCount: exposedStockCount,
          ...(isAdminCaller ? { lowStockThreshold: activeVariants[0]?.lowStockThreshold || 3 } : {}),
          createdAt: remote.created_at || new Date().toISOString(),
          updatedAt: remote.updated_at || new Date().toISOString(),
        };
      });

      return res.status(200).json({ success: true, products: formattedProducts, variants: allParsedVariants });
    }

    if (action === 'update_product') {
      if (!product || !product.id) {
        return res.status(400).json({ success: false, message: 'Invalid product payload.' });
      }

      const pId = product.id;
      const trimmedTitle = (product.name || product.title || '').trim();
      const dbUpdates = {
        title: trimmedTitle,
        base_price: Number(product.price) || 0,
        compare_at_price: product.originalPrice ? Number(product.originalPrice) : null,
        short_description: product.description || '',
        long_description: product.description || '',
        metal_type: product.metal || '18k Gold Vermeil',
        gemstones: product.gemstones || '',
        dimensions: product.dimensions || '',
        weight_grams: parseFloat(product.weight || '10') || 10,
        details: Array.isArray(product.details) ? product.details : [],
        status: product.status || 'published',
        updated_at: new Date().toISOString(),
      };
      if (product.slug && String(product.slug).trim()) {
        dbUpdates.slug = slugifyProductTitle(product.slug, pId);
      }
      if (product.costPrice !== undefined) {
        dbUpdates.cost_price = Number(product.costPrice) || Math.round((Number(product.price) || 0) * 0.45);
      }
      if (product.category) {
        dbUpdates.category_id = product.category;
        await ensureCategoryExists(supabase, product.category);
      }
      if (product.isBestseller !== undefined) dbUpdates.is_bestseller = Boolean(product.isBestseller);
      if (product.isNew !== undefined) dbUpdates.is_new = Boolean(product.isNew);
      if (product.seoTitle !== undefined) dbUpdates.seo_title = String(product.seoTitle || '').trim() || null;
      if (product.seoDescription !== undefined) dbUpdates.seo_description = String(product.seoDescription || '').trim() || null;

      const imageRows = product._syncImages ? buildNormalizedImageRows(product) : [];
      const shouldSyncImages = Boolean(product._syncImages);

      const { data: atomicUpdRes, error: atomicUpdErr } = await supabase.rpc('update_product_atomic', {
        p_product_id: pId,
        p_updates: dbUpdates,
        p_sync_images: shouldSyncImages,
        p_images: imageRows,
      });

      if (atomicUpdErr) {
        await cleanupUploadedStorageUrls(supabase, product.newlyUploadedUrls);
        if (isMissingFunctionRpc(atomicUpdErr)) {
          return res.status(503).json({
            success: false,
            message: 'Atomic product update is currently unavailable. Please apply the latest database migration.',
          });
        }
        throw new Error(`Atomic product update failed: ${atomicUpdErr.message}`);
      }

      if (!atomicUpdRes || atomicUpdRes.success === false) {
        await cleanupUploadedStorageUrls(supabase, product.newlyUploadedUrls);
        return res.status(atomicUpdRes?.status || 400).json({
          success: false,
          message: atomicUpdRes?.message || 'Product update failed.',
        });
      }

      return res.status(200).json({
        success: true,
        message: 'Product updated successfully.',
        slug: atomicUpdRes.slug || dbUpdates.slug || null,
      });
    }

    if (action === 'create_product') {
      const trimmedTitle = (product?.name || product?.title || '').trim();
      if (!product || !product.id || !trimmedTitle) {
        await cleanupUploadedStorageUrls(supabase, product?.newlyUploadedUrls);
        return res.status(400).json({ success: false, message: 'Invalid product payload.' });
      }

      const pId = product.id;
      const vId = product.variants?.[0]?.id || `var-${pId}-std`;
      const stock = Math.max(0, Number(product.stockCount ?? 10) || 0);
      const threshold = Math.max(0, Number(product.lowStockThreshold ?? 3) || 0);
      const sku = (product.sku || `RASS-SKU-${pId}`).trim().toUpperCase();
      const baseSlug = slugifyProductTitle(product.slug || trimmedTitle, pId);
      const imageRows = buildNormalizedImageRows({ ...product, name: trimmedTitle, title: trimmedTitle });
      await ensureCategoryExists(supabase, product.category || 'western');

      const productPayload = {
        id: pId,
        category_id: product.category || 'western',
        title: trimmedTitle,
        slug: baseSlug,
        short_description: product.description || '',
        long_description: product.description || '',
        base_price: Number(product.price) || 0,
        compare_at_price: product.originalPrice ? Number(product.originalPrice) : null,
        cost_price: product.costPrice || Math.round((Number(product.price) || 0) * 0.45),
        metal_type: product.metal || '18k Gold Vermeil',
        gemstones: product.gemstones || '',
        dimensions: product.dimensions || '',
        weight_grams: parseFloat(product.weight || '10') || 10,
        details: Array.isArray(product.details) ? product.details : [],
        is_bestseller: Boolean(product.isBestseller),
        is_new: Boolean(product.isNew),
        status: product.status || 'published',
        ...(product.seoTitle ? { seo_title: String(product.seoTitle).trim() } : {}),
        ...(product.seoDescription ? { seo_description: String(product.seoDescription).trim() } : {}),
      };
      const variantPayload = {
        id: vId,
        sku,
        variant_name: 'Standard',
        option_type: 'Standard',
        option_value: 'Standard',
        is_active: true,
      };
      const inventoryPayload = {
        quantity_on_hand: stock,
        low_stock_threshold: threshold,
      };

      const { data: atomicCreateRes, error: atomicCreateErr } = await supabase.rpc('create_product_atomic', {
        p_product: productPayload,
        p_variant: variantPayload,
        p_inventory: inventoryPayload,
        p_images: imageRows,
      });

      if (atomicCreateErr) {
        await cleanupUploadedStorageUrls(supabase, product.newlyUploadedUrls);
        if (isMissingFunctionRpc(atomicCreateErr)) {
          return res.status(503).json({
            success: false,
            message: 'Atomic product creation is currently unavailable. Please apply the latest database migration.',
          });
        }
        throw new Error(`Atomic product creation failed: ${atomicCreateErr.message}`);
      }

      if (!atomicCreateRes || atomicCreateRes.success === false) {
        await cleanupUploadedStorageUrls(supabase, product.newlyUploadedUrls);
        return res.status(atomicCreateRes?.status || 409).json({
          success: false,
          message: atomicCreateRes?.message || 'Product creation rejected.',
        });
      }

      return res.status(200).json({
        success: true,
        message: 'Product successfully saved to cloud database.',
        id: pId,
        slug: atomicCreateRes.slug || baseSlug,
      });
    }

    if (action === 'save_variants') {
      const { variants: rawVariants } = req.body || {};
      if (!productId || !Array.isArray(rawVariants) || rawVariants.length === 0) {
        return res.status(400).json({ success: false, message: 'Missing productId or variants list.' });
      }

      const seenSkus = new Set();
      const normalizedVariants = [];
      for (const v of rawVariants) {
        const cleanSku = String(v?.sku || '').trim().toUpperCase();
        const optVal = String(v?.optionValue || v?.variantName || 'Standard').trim() || 'Standard';
        const optType = String(v?.optionType || 'Size').trim() || 'Size';
        const varName = String(v?.variantName || optVal).trim() || optVal;
        if (!cleanSku) {
          return res.status(400).json({ success: false, message: 'Every variant must have a non-empty SKU.' });
        }
        if (seenSkus.has(cleanSku)) {
          return res.status(400).json({ success: false, message: `Duplicate SKU "${cleanSku}" in submitted variants.` });
        }
        seenSkus.add(cleanSku);

        const stockQty = Number(v?.stockQuantity ?? 0);
        const lowThresh = Number(v?.lowStockThreshold ?? 3);
        const rawOverride = v?.priceOverride;
        const priceOverride =
          rawOverride !== undefined && rawOverride !== null && String(rawOverride).trim() !== ''
            ? Number(rawOverride)
            : null;
        if (!Number.isInteger(stockQty) || stockQty < 0 || !Number.isInteger(lowThresh) || lowThresh < 0) {
          return res.status(400).json({ success: false, message: `Invalid stock or threshold for SKU "${cleanSku}".` });
        }
        if (priceOverride !== null && (!Number.isFinite(priceOverride) || priceOverride < 0)) {
          return res.status(400).json({ success: false, message: `Invalid price override for SKU "${cleanSku}".` });
        }

        normalizedVariants.push({
          ...(v?.id ? { id: String(v.id).trim() } : {}),
          sku: cleanSku,
          variant_name: varName,
          option_type: optType,
          option_value: optVal,
          price_override: priceOverride,
          is_active: v?.isActive !== false,
          stock_quantity: stockQty,
          low_stock_threshold: lowThresh,
        });
      }

      if (!normalizedVariants.some((v) => v.is_active)) {
        return res.status(400).json({ success: false, message: 'At least one variant must remain active.' });
      }

      const { data: varRpcRes, error: varRpcErr } = await supabase.rpc('save_product_variants_atomic', {
        p_product_id: productId,
        p_variants: normalizedVariants,
      });

      if (varRpcErr) {
        if (isMissingFunctionRpc(varRpcErr)) {
          return res.status(503).json({
            success: false,
            message: 'Atomic variant management is currently unavailable. Please apply the latest database migration.',
          });
        }
        throw new Error(`Atomic variant save failed: ${varRpcErr.message}`);
      }

      if (!varRpcRes || varRpcRes.success === false) {
        return res.status(varRpcRes?.status || 409).json({
          success: false,
          message: varRpcRes?.message || 'Failed to save variants.',
        });
      }

      return res.status(200).json({ success: true, message: 'Product variants saved atomically.' });
    }

    if (action === 'update_status') {
      if (!productId || !status) {
        return res.status(400).json({ success: false, message: 'Missing productId or status.' });
      }

      const { data: updatedProd, error } = await supabase
        .from('products')
        .update({
          status,
          updated_at: new Date().toISOString(),
        })
        .eq('id', productId)
        .select('id')
        .maybeSingle();

      if (error) throw new Error(`Status update error: ${error.message}`);
      if (!updatedProd) {
        return res.status(404).json({ success: false, message: 'Product not found in cloud database.' });
      }
      return res.status(200).json({ success: true, message: 'Product status updated.' });
    }

    if (action === 'delete_product') {
      if (!productId) {
        return res.status(400).json({ success: false, message: 'Missing productId.' });
      }

      // Server-side guard: block permanent deletion if product has historical order records
      const { count: historicalOrderCount, error: orderHistErr } = await supabase
        .from('order_items')
        .select('id', { count: 'exact', head: true })
        .eq('product_id_snapshot', productId);
      if (orderHistErr) throw new Error(`Historical order check failed: ${orderHistErr.message}`);
      if ((historicalOrderCount || 0) > 0) {
        return res.status(409).json({
          success: false,
          message: 'Product has historical customer orders and cannot be permanently deleted. Archive it instead.',
        });
      }

      const { data: variants, error: varFetchErr } = await supabase
        .from('product_variants')
        .select('id')
        .eq('product_id', productId);
      if (varFetchErr) throw new Error(`Variant lookup error: ${varFetchErr.message}`);

      if (variants && variants.length > 0) {
        const vIds = variants.map((v) => v.id);
        const { data: invItems, error: invFetchErr } = await supabase
          .from('inventory_items')
          .select('id')
          .in('variant_id', vIds);
        if (invFetchErr) throw new Error(`Inventory lookup error: ${invFetchErr.message}`);

        if (invItems && invItems.length > 0) {
          const invItemIds = invItems.map((i) => i.id);
          const { error: movDelErr } = await supabase
            .from('inventory_movements')
            .delete()
            .in('inventory_item_id', invItemIds);
          if (movDelErr) throw new Error(`Inventory movement cleanup error: ${movDelErr.message}`);
        }

        const { error: invDelErr } = await supabase.from('inventory_items').delete().in('variant_id', vIds);
        if (invDelErr) throw new Error(`Inventory delete error: ${invDelErr.message}`);

        const { error: varDelErr } = await supabase.from('product_variants').delete().eq('product_id', productId);
        if (varDelErr) throw new Error(`Variant delete error: ${varDelErr.message}`);
      }

      const { error: imgDelErr } = await supabase.from('product_images').delete().eq('product_id', productId);
      if (imgDelErr) throw new Error(`Product image delete error: ${imgDelErr.message}`);

      const { error } = await supabase.from('products').delete().eq('id', productId);
      if (error) throw new Error(`Product deletion error: ${error.message}`);
      return res.status(200).json({ success: true, message: 'Product deleted from cloud database.' });
    }

    if (action === 'adjust_stock') {
      const { orderId, movementType } = req.body || {};
      if (!variantId || quantityChange === undefined) {
        return res.status(400).json({ success: false, message: 'Missing variantId or quantityChange.' });
      }

      const delta = Number(quantityChange);
      if (Number.isNaN(delta)) {
        return res.status(400).json({ success: false, message: 'Invalid quantityChange value.' });
      }

      // 1. Prefer single-transaction DB RPC for atomic stock + movement ledger
      if (orderId && movementType === 'order_deduction' && delta < 0) {
        const { data: rpcRes, error: rpcErr } = await supabase.rpc('deduct_inventory_atomic', {
          p_order_id: orderId,
          p_variant_id: variantId,
          p_quantity: Math.abs(delta),
        });
        if (rpcErr) throw new Error(`Atomic stock deduction failed: ${rpcErr.message}`);
        if (rpcRes && rpcRes.success === false) {
          return res.status(409).json({ success: false, message: rpcRes.message || 'Stock deduction rejected.' });
        }
        return res.status(200).json({ success: true, message: 'Stock atomically deducted.' });
      }

      const { data: adjRpc, error: adjRpcErr } = await supabase.rpc('adjust_inventory_atomic', {
        p_variant_id: variantId,
        p_delta: delta,
        p_movement_type: delta >= 0 ? (movementType || 'purchase_receipt') : (movementType || 'inventory_adjustment'),
        p_reference_id: orderId || 'MANUAL-ADJ',
        p_notes: notes || 'Admin inventory adjustment',
      });
      if (!adjRpcErr && adjRpc) {
        if (adjRpc.success === false) {
          return res.status(409).json({ success: false, message: adjRpc.message || 'Stock adjustment rejected.' });
        }
        return res.status(200).json({ success: true, message: 'Stock updated atomically.', newQuantity: adjRpc.newQuantity });
      }

      // Concurrency-safe update fallback with compare-and-set on quantity_on_hand (retries once on race)
      let updatedQty = null;
      let inventoryItemId = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        const { data: inv, error: fetchErr } = await supabase
          .from('inventory_items')
          .select('id, quantity_on_hand')
          .eq('variant_id', variantId)
          .single();
        if (fetchErr || !inv) {
          throw new Error(`Inventory item not found for variant ${variantId}: ${fetchErr?.message || 'missing row'}`);
        }
        inventoryItemId = inv.id;

        const currentQty = Number(inv.quantity_on_hand) || 0;
        if (delta < 0 && currentQty + delta < 0) {
          return res.status(409).json({
            success: false,
            message: `Insufficient stock: available ${currentQty}, requested reduction ${Math.abs(delta)}.`,
          });
        }
        const newQty = Math.max(0, currentQty + delta);

        const { data: updatedRow, error: updErr } = await supabase
          .from('inventory_items')
          .update({ quantity_on_hand: newQty, updated_at: new Date().toISOString() })
          .eq('variant_id', variantId)
          .eq('quantity_on_hand', currentQty)
          .select('quantity_on_hand')
          .maybeSingle();

        if (updErr) throw new Error(`Stock update error: ${updErr.message}`);
        if (updatedRow) {
          updatedQty = updatedRow.quantity_on_hand;
          break;
        }
      }

      if (updatedQty === null) {
        return res.status(409).json({ success: false, message: 'Concurrent stock modification detected; please retry.' });
      }

      const { error: movErr } = await supabase.from('inventory_movements').insert([{
        inventory_item_id: inventoryItemId,
        movement_type: delta >= 0 ? (movementType || 'purchase_receipt') : (movementType || 'manual_adjustment'),
        quantity_change: delta,
        quantity_after: updatedQty,
        reference_id: orderId || 'MANUAL-ADJ',
        notes: notes || 'Admin inventory adjustment',
        created_by: authenticatedAdmin?.email || 'admin',
        created_at: new Date().toISOString(),
      }]);
      if (movErr) {
        throw new Error(`Inventory movement audit insert error: ${movErr.message}`);
      }

      return res.status(200).json({ success: true, message: 'Stock updated.', newQuantity: updatedQty });
    }

    if (action === 'get_inventory_movements') {
      const { data: dbMovements, error: movErr } = await supabase
        .from('inventory_movements')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(200);
      if (movErr) throw new Error(`Inventory movements fetch error: ${movErr.message}`);

      const { data: invItems } = await supabase.from('inventory_items').select('id, variant_id');
      const { data: dbVariants } = await supabase.from('product_variants').select('id, product_id, sku');
      const { data: dbProducts } = await supabase.from('products').select('id, title');

      const invMap = new Map((invItems || []).map((i) => [i.id, i.variant_id]));
      const varMap = new Map((dbVariants || []).map((v) => [v.id, v]));
      const prodMap = new Map((dbProducts || []).map((p) => [p.id, p.title]));

      const movements = (dbMovements || []).map((m) => {
        const vId = invMap.get(m.inventory_item_id) || m.inventory_item_id;
        const vObj = varMap.get(vId);
        return {
          id: m.id,
          variantId: vId,
          productTitle: prodMap.get(vObj?.product_id) || 'Jewellery Design',
          sku: vObj?.sku || 'RASS-SKU',
          movementType: m.movement_type,
          quantityChange: Number(m.quantity_change) || 0,
          quantityAfter: Number(m.quantity_after) || 0,
          referenceId: m.reference_id || 'MANUAL-ADJ',
          notes: m.notes || '',
          createdBy: m.created_by || 'admin',
          createdAt: m.created_at,
        };
      });
      return res.status(200).json({ success: true, movements });
    }

    if (action === 'update_low_stock_threshold') {
      const { threshold } = req.body || {};
      if (!variantId || threshold === undefined || Number(threshold) < 0) {
        return res.status(400).json({ success: false, message: 'Invalid variantId or threshold.' });
      }
      const { error } = await supabase
        .from('inventory_items')
        .update({ low_stock_threshold: Number(threshold), updated_at: new Date().toISOString() })
        .eq('variant_id', variantId);
      if (error) throw new Error(`Threshold update error: ${error.message}`);
      return res.status(200).json({ success: true, message: 'Low stock threshold updated.' });
    }

    if (action === 'create_order') {
      const { order } = req.body || {};
      if (!order || !order.id) {
        return res.status(400).json({ success: false, message: 'Invalid order payload' });
      }
      const snapshots = Array.isArray(order.itemSnapshots) ? order.itemSnapshots : [];
      if (snapshots.length === 0) {
        return res.status(400).json({ success: false, message: 'Order must contain at least one item.' });
      }

      const adminCreator = await verifyAdminUser(req, supabase);
      const productIds = Array.from(new Set(snapshots.map((s) => s.productId).filter(Boolean)));
      const { data: dbProducts, error: prodLookupErr } = await supabase
        .from('products')
        .select('id, title, base_price, status')
        .in('id', productIds);
      if (prodLookupErr) throw new Error(`Product catalog lookup failed: ${prodLookupErr.message}`);
      const prodMap = new Map((dbProducts || []).map((p) => [p.id, p]));

      const { data: dbVariants, error: varLookupErr } = await supabase
        .from('product_variants')
        .select('id, product_id, sku, variant_name, price_override, is_active')
        .in('product_id', productIds);
      if (varLookupErr) throw new Error(`Product variants lookup failed: ${varLookupErr.message}`);

      const variantsByProduct = new Map();
      const variantIds = [];
      for (const v of dbVariants || []) {
        if (!variantsByProduct.has(v.product_id)) variantsByProduct.set(v.product_id, []);
        variantsByProduct.get(v.product_id).push(v);
        variantIds.push(v.id);
      }

      const { data: dbInventory, error: invLookupErr } = variantIds.length > 0
        ? await supabase
            .from('inventory_items')
            .select('variant_id, quantity_on_hand, quantity_reserved')
            .in('variant_id', variantIds)
        : { data: [], error: null };
      if (invLookupErr) throw new Error(`Inventory availability lookup failed: ${invLookupErr.message}`);
      const availByVariant = new Map();
      for (const inv of dbInventory || []) {
        const avail = Math.max(0, (Number(inv.quantity_on_hand) || 0) - Math.max(0, Number(inv.quantity_reserved) || 0));
        availByVariant.set(inv.variant_id, avail);
      }

      const pricedLineItems = [];
      const requestedQtyByVariant = new Map();
      let serverSubtotal = 0;
      for (const s of snapshots) {
        const qty = Number(s.quantity);
        if (!Number.isInteger(qty) || qty <= 0) {
          return res.status(400).json({ success: false, message: `Invalid quantity for product ${s.productId}.` });
        }
        const dbProd = prodMap.get(s.productId);
        if (!dbProd) {
          return res.status(400).json({ success: false, message: `Product "${s.productId}" not found in catalog.` });
        }
        if (!adminCreator && dbProd.status && dbProd.status !== 'published') {
          return res.status(400).json({ success: false, message: `"${dbProd.title}" is currently unavailable.` });
        }

        const activeProdVariants = (variantsByProduct.get(dbProd.id) || []).filter((v) => v.is_active !== false);
        let verifiedVariant = null;

        if (s.variantId) {
          verifiedVariant = activeProdVariants.find((v) => v.id === s.variantId) || null;
          if (!verifiedVariant) {
            return res.status(400).json({
              success: false,
              message: `Selected variant "${s.variantId}" does not belong to "${dbProd.title}" or is unavailable.`,
            });
          }
        } else if (s.sku && String(s.sku).trim() && String(s.sku).trim().toUpperCase() !== 'SKU-STANDARD') {
          const cleanSku = String(s.sku).trim().toUpperCase();
          verifiedVariant = activeProdVariants.find(
            (v) => String(v.sku || '').trim().toUpperCase() === cleanSku
          ) || null;
          if (!verifiedVariant) {
            return res.status(400).json({
              success: false,
              message: `SKU "${cleanSku}" does not match an active variant of "${dbProd.title}". Please refresh your bag.`,
            });
          }
        } else {
          if (activeProdVariants.length > 1) {
            return res.status(400).json({
              success: false,
              message: `Please select a specific variant/size for "${dbProd.title}".`,
            });
          }
          verifiedVariant = activeProdVariants[0] || null;
        }

        if (!verifiedVariant) {
          return res.status(409).json({
            success: false,
            message: `No active inventory variant found for "${dbProd.title}". Order aborted.`,
          });
        }

        const nextVariantReq = (requestedQtyByVariant.get(verifiedVariant.id) || 0) + qty;
        const availableForVariant = availByVariant.get(verifiedVariant.id) ?? 0;
        if (nextVariantReq > availableForVariant) {
          return res.status(409).json({
            success: false,
            message: `Insufficient stock for "${dbProd.title}". Requested: ${nextVariantReq}, Available: ${availableForVariant}.`,
          });
        }
        requestedQtyByVariant.set(verifiedVariant.id, nextVariantReq);

        const defaultUnitPrice = verifiedVariant.price_override != null
          ? Number(verifiedVariant.price_override)
          : Number(dbProd.base_price) || 0;
        const unitPrice = adminCreator && typeof s.unitPrice === 'number' && s.unitPrice >= 0
          ? s.unitPrice
          : defaultUnitPrice;
        const lineSubtotal = unitPrice * qty;
        serverSubtotal += lineSubtotal;
        pricedLineItems.push({
          order_id: order.id,
          product_variant_id: verifiedVariant.id,
          product_id_snapshot: dbProd.id,
          variant_name_snapshot: verifiedVariant.variant_name || s.variantName || 'Standard',
          sku_snapshot: verifiedVariant.sku || `RASS-SKU-${dbProd.id.toUpperCase()}`,
          product_title_snapshot: dbProd.title || s.productTitle,
          image_url_snapshot: s.imageUrl || null,
          unit_price: unitPrice,
          quantity: qty,
          line_subtotal: lineSubtotal,
          created_at: new Date().toISOString(),
        });
      }

      // Server-side authoritative discount calculation
      const rawCouponCode = order.appliedCoupon ? String(order.appliedCoupon).trim() : '';
      const isConciergeDiscountLabel =
        Boolean(adminCreator) && rawCouponCode.toUpperCase() === 'CONCIERGE-PRIVILEGE';

      let serverDiscount = 0;
      let serverCouponCode = null;
      if (rawCouponCode && !isConciergeDiscountLabel) {
        const cCheck = await validateCouponInDb(supabase, {
          code: rawCouponCode,
          subtotal: serverSubtotal,
          customerEmail: order.email,
        });
        if (!cCheck.valid) {
          return res.status(409).json({ success: false, message: cCheck.message });
        }
        serverDiscount = cCheck.discountAmount;
        serverCouponCode = cCheck.coupon.code;
      } else if (adminCreator && typeof order.discount === 'number' && order.discount >= 0) {
        serverDiscount = Math.round(order.discount);
        serverCouponCode = serverDiscount > 0 ? (isConciergeDiscountLabel ? 'CONCIERGE-PRIVILEGE' : null) : null;
      } else {
        serverDiscount = serverSubtotal > 30000 ? Math.round(serverSubtotal * 0.1) : 0;
      }
      serverDiscount = Math.max(0, Math.min(serverDiscount, serverSubtotal));

      const serverShipping =
        adminCreator && typeof order.shippingFee === 'number' && order.shippingFee >= 0
          ? Math.round(order.shippingFee)
          : (serverCouponCode === 'TESTPAY' && isTestPayEnabled()) || serverSubtotal >= 3999
            ? 0
            : 250;
      const serverTax = 0;
      const serverTotal = Math.max(0, serverSubtotal - serverDiscount + serverShipping + serverTax);

      // Admin manual orders keep provided status; public checkout orders always start as pending/unfulfilled
      const paymentStatus = adminCreator ? (order.paymentStatus || 'pending') : 'pending';
      const fulfilmentStatus = adminCreator ? (order.fulfilmentStatus || 'unfulfilled') : 'unfulfilled';

      const orderPayload = {
        id: order.id,
        customer_name: order.customerName,
        customer_email: order.email,
        customer_phone: order.phone,
        shipping_address_line1: order.shippingAddress,
        shipping_city: order.city,
        shipping_state: order.state,
        shipping_pincode: order.pincode,
        shipping_country: order.country || 'India',
        subtotal: serverSubtotal,
        discount_amount: serverDiscount,
        shipping_fee: serverShipping,
        tax_amount: serverTax,
        total_amount: serverTotal,
        applied_coupon_code: serverCouponCode,
        payment_method: order.paymentMethod,
        payment_status: paymentStatus,
        fulfilment_status: fulfilmentStatus,
        razorpay_order_id: null,
        razorpay_payment_id: null,
        razorpay_signature: null,
        created_at: order.createdAt || new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      // Single PostgreSQL transaction (inventory lock/deduct + orders + order_items); fail closed if RPC is missing
      const { data: atomicOrdRes, error: atomicOrdErr } = await supabase.rpc('create_order_atomic', {
        p_order: orderPayload,
        p_items: pricedLineItems,
      });

      if (atomicOrdErr) {
        const isMissingOrderRpc =
          atomicOrdErr.code === 'PGRST202' ||
          atomicOrdErr.code === '42883' ||
          String(atomicOrdErr.message || '').toLowerCase().includes('could not find the function');
        if (isMissingOrderRpc) {
          return res.status(503).json({
            success: false,
            message: 'Atomic order processing is currently unavailable. Please try again shortly.',
          });
        }
        throw new Error(`Atomic order creation failed: ${atomicOrdErr.message}`);
      }

      if (!atomicOrdRes || atomicOrdRes.success === false) {
        return res.status(atomicOrdRes?.status || 409).json({
          success: false,
          message: atomicOrdRes?.message || 'Order creation rejected due to stock or duplicate order ID.',
        });
      }

      const orderToken = createOrderAccessToken(order.id, order.email);
      return res.status(200).json({
        success: true,
        message: 'Order repriced & saved to cloud database.',
        id: order.id,
        orderToken,
        repriced: {
          subtotal: serverSubtotal,
          discount: serverDiscount,
          shippingFee: serverShipping,
          tax: serverTax,
          total: serverTotal,
          appliedCoupon: serverCouponCode,
        },
      });
    }

    if (action === 'get_orders') {
      const { data: dbOrders, error: oErr } = await supabase
        .from('orders')
        .select('*')
        .order('created_at', { ascending: false });

      if (oErr) throw new Error(`Orders fetch error: ${oErr.message}`);

      const { data: dbItems, error: itemsErr } = await supabase.from('order_items').select('*');
      if (itemsErr) throw new Error(`Order items fetch error: ${itemsErr.message}`);

      const itemsByOrderId = new Map();
      if (dbItems) {
        for (const item of dbItems) {
          if (!itemsByOrderId.has(item.order_id)) {
            itemsByOrderId.set(item.order_id, []);
          }
          itemsByOrderId.get(item.order_id).push({
            id: item.id,
            productId: item.product_id_snapshot,
            variantId: item.product_variant_id || undefined,
            productTitle: item.product_title_snapshot,
            variantName: item.variant_name_snapshot,
            sku: item.sku_snapshot,
            imageUrl: item.image_url_snapshot,
            unitPrice: Number(item.unit_price) || 0,
            quantity: Number(item.quantity) || 1,
            lineSubtotal: Number(item.line_subtotal) || 0,
          });
        }
      }

      const orders = (dbOrders || []).map((o) => {
        const snapshots = itemsByOrderId.get(o.id) || [];
        const dateObj = new Date(o.created_at || Date.now());
        return {
          id: o.id,
          customerName: o.customer_name || 'Valued Patron',
          email: o.customer_email || '',
          phone: o.customer_phone || '',
          shippingAddress: o.shipping_address_line1 || '',
          city: o.shipping_city || 'Mumbai',
          state: o.shipping_state || 'Maharashtra',
          pincode: o.shipping_pincode || '',
          country: o.shipping_country || 'India',
          subtotal: Number(o.subtotal) || 0,
          discount: Number(o.discount_amount) || 0,
          shippingFee: Number(o.shipping_fee) || 0,
          tax: Number(o.tax_amount) || 0,
          total: Number(o.total_amount) || 0,
          date: dateObj.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }),
          orderTime: dateObj.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }),
          status:
            o.fulfilment_status === 'cancelled'
              ? 'Cancelled'
              : o.fulfilment_status === 'delivered'
                ? 'Delivered'
                : o.fulfilment_status === 'shipped'
                  ? 'Shipped'
                  : 'Processing',
          paymentStatus: o.payment_status || 'pending',
          fulfilmentStatus: o.fulfilment_status || 'unfulfilled',
          paymentMethod: o.payment_method || 'Prepaid',
          razorpayOrderId: o.razorpay_order_id,
          razorpayPaymentId: o.razorpay_payment_id,
          razorpaySignature: o.razorpay_signature,
          appliedCoupon: o.applied_coupon_code,
          awbNumber: o.tracking_number || undefined,
          courierPartner: o.courier_name || undefined,
          trackingUrl: o.tracking_number
            ? `https://shiprocket.co/tracking/${encodeURIComponent(o.tracking_number)}`
            : undefined,
          trackingNumber: o.tracking_number,
          courierName: o.courier_name,
          adminNotes: o.admin_notes,
          itemSnapshots: snapshots,
          items: snapshots.map((s) => ({
            product: {
              id: s.productId,
              name: s.productTitle,
              title: s.productTitle,
              price: s.unitPrice,
              image: s.imageUrl,
              cleanImage: s.imageUrl,
              sku: s.sku,
            },
            quantity: s.quantity,
            selectedSize: s.variantName,
          })),
          createdAt: o.created_at,
          updatedAt: o.updated_at,
        };
      });

      return res.status(200).json({ success: true, orders });
    }

    if (action === 'track_order') {
      const { orderId, verification } = req.body || {};
      const cleanOrderId = String(orderId || '').trim().toUpperCase();
      const cleanVerification = String(verification || '').trim();
      if (!cleanOrderId || !cleanVerification) {
        return res.status(400).json({
          success: false,
          message: 'Please provide both your Order ID and Email, Phone, or Tracking Token.',
        });
      }

      const { data: dbOrder, error: ordErr } = await supabase
        .from('orders')
        .select('*')
        .eq('id', cleanOrderId)
        .maybeSingle();

      if (ordErr) {
        throw new Error(`Order lookup failed: ${ordErr.message}`);
      }
      if (!dbOrder) {
        return res.status(404).json({
          success: false,
          message: 'Order not found or verification details did not match.',
        });
      }

      const tokenValid = verifyOrderAccessToken(dbOrder.id, dbOrder.customer_email, cleanVerification);
      const emailValid =
        Boolean(dbOrder.customer_email) &&
        cleanVerification.toLowerCase() === String(dbOrder.customer_email).trim().toLowerCase();
      const normInputPhone = cleanVerification.replace(/[^0-9]/g, '').slice(-10);
      const normOrderPhone = String(dbOrder.customer_phone || '').replace(/[^0-9]/g, '').slice(-10);
      const phoneValid = Boolean(normInputPhone.length === 10 && normOrderPhone === normInputPhone);

      if (!tokenValid && !emailValid && !phoneValid) {
        return res.status(403).json({
          success: false,
          message: 'Order not found or verification details did not match.',
        });
      }

      const { data: dbItems, error: itemsErr } = await supabase
        .from('order_items')
        .select('*')
        .eq('order_id', dbOrder.id);

      if (itemsErr) {
        throw new Error(`Order items lookup failed: ${itemsErr.message}`);
      }

      const dateObj = new Date(dbOrder.created_at || Date.now());
      const resolvedStatus =
        dbOrder.fulfilment_status === 'cancelled'
          ? 'Cancelled'
          : dbOrder.fulfilment_status === 'delivered'
            ? 'Delivered'
            : dbOrder.fulfilment_status === 'shipped'
              ? 'Shipped'
              : dbOrder.payment_status === 'captured'
                ? 'Processing'
                : 'Pending';

      const snapshots = (dbItems || []).map((item) => ({
        id: item.id,
        productId: item.product_id_snapshot,
        variantId: item.product_variant_id || undefined,
        productTitle: item.product_title_snapshot,
        variantName: item.variant_name_snapshot,
        sku: item.sku_snapshot,
        imageUrl: item.image_url_snapshot,
        unitPrice: Number(item.unit_price) || 0,
        quantity: Number(item.quantity) || 1,
        lineSubtotal: Number(item.line_subtotal) || 0,
      }));

      return res.status(200).json({
        success: true,
        order: {
          id: dbOrder.id,
          customerName: dbOrder.customer_name || 'Valued Patron',
          city: dbOrder.shipping_city || '',
          state: dbOrder.shipping_state || '',
          subtotal: Number(dbOrder.subtotal) || 0,
          discount: Number(dbOrder.discount_amount) || 0,
          shippingFee: Number(dbOrder.shipping_fee) || 0,
          tax: Number(dbOrder.tax_amount) || 0,
          total: Number(dbOrder.total_amount) || 0,
          date: dateObj.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }),
          orderTime: dateObj.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }),
          status: resolvedStatus,
          paymentStatus: dbOrder.payment_status || 'pending',
          fulfilmentStatus: dbOrder.fulfilment_status || 'unfulfilled',
          paymentMethod: dbOrder.payment_method || 'Prepaid',
          appliedCoupon: dbOrder.applied_coupon_code || undefined,
          awbNumber: dbOrder.tracking_number || undefined,
          courierPartner: dbOrder.courier_name || undefined,
          trackingUrl: dbOrder.tracking_number
            ? `https://shiprocket.co/tracking/${encodeURIComponent(dbOrder.tracking_number)}`
            : undefined,
          itemSnapshots: snapshots,
          createdAt: dbOrder.created_at,
          updatedAt: dbOrder.updated_at,
        },
      });
    }

    if (action === 'sync_order') {
      const { orderId, updates } = req.body || {};
      if (!orderId) return res.status(400).json({ success: false, message: 'Missing orderId' });

      const dbUpdates = {};
      if (updates.fulfilmentStatus) dbUpdates.fulfilment_status = updates.fulfilmentStatus;
      if (updates.paymentStatus) dbUpdates.payment_status = updates.paymentStatus;
      if (updates.trackingNumber !== undefined) dbUpdates.tracking_number = updates.trackingNumber;
      if (updates.courierName !== undefined) dbUpdates.courier_name = updates.courierName;
      if (updates.adminNotes !== undefined) dbUpdates.admin_notes = updates.adminNotes;
      dbUpdates.updated_at = new Date().toISOString();

      const { data: updatedOrd, error: updErr } = await supabase
        .from('orders')
        .update(dbUpdates)
        .eq('id', orderId)
        .select('id')
        .maybeSingle();
      if (updErr) throw new Error(`Order update error: ${updErr.message}`);
      if (!updatedOrd) {
        return res.status(404).json({ success: false, message: `Order ${orderId} not found in cloud database.` });
      }
      return res.status(200).json({ success: true, message: 'Order updated in cloud database.' });
    }

    if (action === 'cancel_order') {
      const { orderId, reason } = req.body || {};
      if (!orderId) return res.status(400).json({ success: false, message: 'Missing orderId.' });

      const actorEmail = authenticatedAdmin?.email || 'admin';
      const cleanReason = String(reason || '').trim() || 'Admin cancellation request';

      const { data: cancelRes, error: cancelErr } = await supabase.rpc('cancel_order_atomic', {
        p_order_id: orderId,
        p_reason: cleanReason,
        p_actor: actorEmail,
      });

      if (!cancelErr && cancelRes) {
        if (cancelRes.success === false) {
          return res.status(cancelRes.status || 409).json({
            success: false,
            message: cancelRes.message || 'Order cancellation rejected.',
          });
        }
        return res.status(200).json({ success: true, ...cancelRes });
      }

      if (cancelErr && !isMissingFunctionRpc(cancelErr)) {
        throw new Error(`Atomic order cancellation failed: ${cancelErr.message}`);
      }

      // Safe fallback when latest DB migration has not yet been applied
      const { data: existingOrder, error: ordFetchErr } = await supabase
        .from('orders')
        .select('*')
        .eq('id', orderId)
        .maybeSingle();
      if (ordFetchErr) throw new Error(`Order lookup failed: ${ordFetchErr.message}`);
      if (!existingOrder) {
        return res.status(404).json({ success: false, message: `Order ${orderId} not found.` });
      }
      if (existingOrder.fulfilment_status === 'cancelled') {
        return res.status(409).json({ success: false, message: 'Order is already cancelled.' });
      }

      const { data: existingRestock } = await supabase
        .from('inventory_movements')
        .select('id')
        .eq('reference_id', orderId)
        .eq('movement_type', 'order_restock')
        .limit(1);

      const alreadyRestocked =
        existingOrder.payment_status === 'failed' || (Array.isArray(existingRestock) && existingRestock.length > 0);
      let restoredCount = 0;

      if (!alreadyRestocked) {
        const { data: orderItems, error: itemsErr } = await supabase
          .from('order_items')
          .select('product_variant_id, product_id_snapshot, sku_snapshot, quantity')
          .eq('order_id', orderId);
        if (itemsErr) throw new Error(`Order items lookup failed: ${itemsErr.message}`);

        for (const item of orderItems || []) {
          if (!item.quantity || item.quantity <= 0) continue;
          let targetVarId = null;

          if (item.product_variant_id) {
            const { data: vById } = await supabase
              .from('product_variants')
              .select('id')
              .eq('id', item.product_variant_id)
              .eq('product_id', item.product_id_snapshot)
              .maybeSingle();
            if (vById?.id) targetVarId = vById.id;
          }
          if (!targetVarId && item.sku_snapshot && item.product_id_snapshot) {
            const { data: vBySku } = await supabase
              .from('product_variants')
              .select('id')
              .eq('product_id', item.product_id_snapshot)
              .eq('sku', item.sku_snapshot)
              .limit(1)
              .maybeSingle();
            if (vBySku?.id) targetVarId = vBySku.id;
          }
          if (!targetVarId && item.product_id_snapshot) {
            const { data: vFallback } = await supabase
              .from('product_variants')
              .select('id')
              .eq('product_id', item.product_id_snapshot)
              .limit(1)
              .maybeSingle();
            if (vFallback?.id) targetVarId = vFallback.id;
          }

          if (targetVarId) {
            const { data: inv } = await supabase
              .from('inventory_items')
              .select('id, quantity_on_hand')
              .eq('variant_id', targetVarId)
              .maybeSingle();
            if (inv) {
              const newQty = (Number(inv.quantity_on_hand) || 0) + Number(item.quantity);
              const { error: invUpdErr } = await supabase
                .from('inventory_items')
                .update({ quantity_on_hand: newQty, updated_at: new Date().toISOString() })
                .eq('id', inv.id);
              if (!invUpdErr) {
                await supabase.from('inventory_movements').insert([{
                  inventory_item_id: inv.id,
                  movement_type: 'order_restock',
                  quantity_change: item.quantity,
                  quantity_after: newQty,
                  reference_id: orderId,
                  notes: `Restocked upon cancellation of ${orderId}: ${cleanReason}`,
                  created_by: actorEmail,
                  created_at: new Date().toISOString(),
                }]);
                restoredCount += 1;
              }
            }
          }
        }
      }

      if (existingOrder.payment_status !== 'captured') {
        const { data: deletedRedemptions } = await supabase
          .from('coupon_redemptions')
          .delete()
          .eq('order_id', orderId)
          .select('coupon_id');
        for (const red of deletedRedemptions || []) {
          const { data: cp } = await supabase
            .from('coupons')
            .select('redemption_count')
            .eq('id', red.coupon_id)
            .maybeSingle();
          if (cp) {
            await supabase
              .from('coupons')
              .update({
                redemption_count: Math.max(0, (Number(cp.redemption_count) || 0) - 1),
                updated_at: new Date().toISOString(),
              })
              .eq('id', red.coupon_id);
          }
        }
      }

      const adminNotes =
        existingOrder.payment_status === 'captured'
          ? `Cancelled: ${cleanReason} (refund pending confirmation)`
          : `Cancelled: ${cleanReason}`;

      const { error: updOrdErr } = await supabase
        .from('orders')
        .update({
          fulfilment_status: 'cancelled',
          cancelled_reason: cleanReason,
          cancelled_at: new Date().toISOString(),
          admin_notes: adminNotes,
          updated_at: new Date().toISOString(),
        })
        .eq('id', orderId);
      if (updOrdErr) throw new Error(`Order cancellation update failed: ${updOrdErr.message}`);

      return res.status(200).json({
        success: true,
        orderId,
        restocked: restoredCount > 0,
        alreadyRestocked,
        restoredCount,
        adminNotes,
      });
    }

    if (action === 'delete_order') {
      const { orderId } = req.body || {};
      if (!orderId) return res.status(400).json({ success: false, message: 'Missing orderId' });

      const { error: delItemsErr } = await supabase.from('order_items').delete().eq('order_id', orderId);
      if (delItemsErr) throw new Error(`Order items delete error: ${delItemsErr.message}`);
      const { error: delOrdErr } = await supabase.from('orders').delete().eq('id', orderId);
      if (delOrdErr) throw new Error(`Order delete error: ${delOrdErr.message}`);
      return res.status(200).json({ success: true, message: 'Order permanently deleted from cloud database.' });
    }

    if (action === 'get_coupons') {
      const adminUser = await verifyAdminUser(req, supabase);
      if (adminUser) {
        const { data: coupons, error } = await supabase
          .from('coupons')
          .select('*')
          .order('created_at', { ascending: false });
        if (error) throw new Error(error.message);
        return res.status(200).json({ success: true, coupons });
      }

      // Public storefront callers receive ONLY currently usable promotions with minimal display fields
      const nowMs = Date.now();
      const { data: activeRows, error } = await supabase
        .from('coupons')
        .select('code, discount_type, discount_value, min_order_value, max_discount_cap, start_date, expiry_date')
        .eq('is_active', true)
        .neq('code', 'TESTPAY')
        .order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      const usableCoupons = (activeRows || []).filter((c) => {
        const startsAt = c.start_date ? Date.parse(c.start_date) : 0;
        const expiresAt = c.expiry_date ? Date.parse(c.expiry_date) : 0;
        return (!startsAt || startsAt <= nowMs) && (!expiresAt || expiresAt > nowMs);
      });
      return res.status(200).json({ success: true, coupons: usableCoupons });
    }

    if (action === 'get_coupon_redemptions') {
      const { data: redemptions, error } = await supabase
        .from('coupon_redemptions')
        .select('*')
        .order('redeemed_at', { ascending: false });
      if (error) throw new Error(error.message);
      return res.status(200).json({ success: true, redemptions: redemptions || [] });
    }

    if (action === 'validate_coupon') {
      const { code, subtotal, customerEmail } = req.body || {};
      try {
        const result = await validateCouponInDb(supabase, { code, subtotal, customerEmail });
        return res.status(200).json({ success: true, ...result });
      } catch (valErr) {
        return res.status(503).json({ success: false, valid: false, message: valErr.message, discountAmount: 0 });
      }
    }

    if (action === 'save_coupon') {
      const { coupon } = req.body || {};
      if (!coupon || !coupon.code) return res.status(400).json({ success: false, message: 'Invalid coupon' });

      const couponPayload = {
        code: coupon.code.toUpperCase(),
        discount_type: coupon.discountType || 'percentage',
        discount_value: Number(coupon.discountValue) || 10,
        min_order_value: Number(coupon.minOrderValue) || 0,
        max_discount_cap: coupon.maxDiscountCap ? Number(coupon.maxDiscountCap) : null,
        start_date: coupon.startDate || new Date().toISOString(),
        expiry_date: coupon.expiryDate || null,
        max_redemptions: Number(coupon.maxRedemptions) || 100,
        max_per_customer: Number(coupon.maxPerCustomer) || 1,
        is_active: coupon.isActive !== false,
        updated_at: new Date().toISOString(),
      };
      if (UUID_REGEX.test(String(coupon.id || ''))) {
        couponPayload.id = coupon.id;
      }

      const { data: savedCoupon, error } = await supabase
        .from('coupons')
        .upsert([couponPayload], { onConflict: 'code' })
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      return res.status(200).json({ success: true, message: 'Coupon saved in cloud database.', coupon: savedCoupon });
    }

    if (action === 'redeem_coupon') {
      const { couponId, couponCode, orderId, customerEmail, discountApplied } = req.body || {};
      if ((!couponId && !couponCode) || !orderId || !customerEmail) {
        return res.status(400).json({ success: false, message: 'Missing redemption fields.' });
      }

      let targetCouponId = couponId;
      if (!UUID_REGEX.test(String(targetCouponId || ''))) {
        const lookupCode = String(couponCode || couponId || '').trim().toUpperCase();
        const { data: resolvedCoupon, error: lookupErr } = await supabase
          .from('coupons')
          .select('id')
          .eq('code', lookupCode)
          .maybeSingle();
        if (lookupErr) {
          return res.status(503).json({
            success: false,
            message: `Coupon lookup failed: ${lookupErr.message}`,
          });
        }
        if (!resolvedCoupon?.id) {
          return res.status(404).json({
            success: false,
            message: `Coupon "${lookupCode}" was not found in the cloud database.`,
          });
        }
        targetCouponId = resolvedCoupon.id;
      }

      const normalizedEmail = String(customerEmail).trim().toLowerCase();
      const { data: rpcRes, error: rpcErr } = await supabase.rpc('redeem_coupon_atomic', {
        p_coupon_id: targetCouponId,
        p_order_id: orderId,
        p_customer_email: normalizedEmail,
        p_discount_applied: Number(discountApplied) || 0,
      });

      if (rpcErr) {
        console.error('[CatalogAPI] redeem_coupon_atomic RPC failed (failing closed):', rpcErr);
        return res.status(rpcErr.code === '23503' ? 409 : 503).json({
          success: false,
          message:
            rpcErr.code === '23503'
              ? 'Order record not found for coupon redemption. Please retry checkout.'
              : 'Coupon redemption service is temporarily unavailable. Please try again.',
        });
      }

      if (!rpcRes || rpcRes.success === false) {
        return res.status(409).json({
          success: false,
          message: rpcRes?.message || 'Coupon redemption was rejected.',
        });
      }

      return res.status(200).json({
        success: true,
        redemptionCount: rpcRes.redemptionCount,
        idempotent: Boolean(rpcRes.idempotent),
      });
    }

    if (action === 'release_coupon') {
      const { orderId, orderToken } = req.body || {};
      if (!orderId) {
        return res.status(400).json({ success: false, message: 'orderId is required.' });
      }
      const adminUser = await verifyAdminUser(req, supabase);
      if (!adminUser) {
        const { data: dbOrder, error: ordErr } = await supabase
          .from('orders')
          .select('id, customer_email, payment_status')
          .eq('id', orderId)
          .maybeSingle();
        if (ordErr || !dbOrder) {
          return res.status(403).json({ success: false, message: 'Unauthorized or order not found for coupon release.' });
        }
        if (dbOrder.payment_status === 'captured') {
          return res.status(409).json({ success: false, message: 'Cannot release coupon on a paid order.' });
        }
        if (!verifyOrderAccessToken(orderId, dbOrder.customer_email, orderToken)) {
          return res.status(403).json({ success: false, message: 'Order ownership verification failed for coupon release.' });
        }
      }
      const { data: relRes, error: relErr } = await supabase.rpc('release_coupon_redemption_atomic', {
        p_order_id: orderId,
      });
      if (relErr) {
        return res.status(503).json({ success: false, message: 'Coupon release unavailable: ' + relErr.message });
      }
      return res.status(200).json({ success: true, releasedCount: relRes?.releasedCount || 0 });
    }

    if (action === 'get_campaign') {
      const pub = supabase.storage.from('product-images').getPublicUrl('festive-campaign-config.json').data.publicUrl;
      const resp = await fetch(`${pub}?t=${Date.now()}`);
      if (resp.ok) {
        const campaign = await resp.json();
        return res.status(200).json({ success: true, campaign });
      }
      return res.status(200).json({ success: true, campaign: null });
    }

    if (action === 'save_campaign') {
      const { campaign } = req.body || {};
      if (!campaign || typeof campaign !== 'object') {
        return res.status(400).json({ success: false, message: 'Invalid campaign config.' });
      }
      const buffer = Buffer.from(JSON.stringify(campaign, null, 2));
      const { error } = await supabase.storage.from('product-images').upload('festive-campaign-config.json', buffer, {
        contentType: 'application/json',
        upsert: true,
      });
      if (error) throw new Error(`Campaign sync failed: ${error.message}`);
      return res.status(200).json({ success: true, message: 'Campaign configuration synced.' });
    }

    if (action === 'submit_inquiry') {
      const { inquiry } = req.body || {};
      const cleanEmail = String(inquiry?.email || '').trim().toLowerCase().slice(0, 160);
      const cleanMessage = String(inquiry?.message || '').trim().slice(0, 4000);
      if (!inquiry || !cleanEmail || !cleanEmail.includes('@') || !cleanMessage) {
        return res.status(400).json({ success: false, message: 'Valid email and message are required.' });
      }
      const entry = {
        id: String(inquiry.id || `INQ-${Date.now().toString(36).toUpperCase()}`).slice(0, 64),
        name: String(inquiry.name || 'Patron').trim().slice(0, 120),
        email: cleanEmail,
        phone: String(inquiry.phone || '').trim().slice(0, 40),
        subject: String(inquiry.subject || 'General Inquiry').trim().slice(0, 160),
        message: cleanMessage,
        created_at: inquiry.createdAt || new Date().toISOString(),
        status: 'unread',
        source: String(inquiry.source || 'contact_form').slice(0, 40),
      };

      const { error: insErr } = await supabase.from('customer_inquiries').insert([entry]);
      if (insErr) {
        return res.status(503).json({
          success: false,
          message: `Unable to save inquiry right now: ${insErr.message}`,
        });
      }

      // Fixed server-rendered notifications (no unauthenticated client HTML)
      await Promise.allSettled([
        dispatchServerResendEmail({
          to: 'Rassbyridhima@gmail.com',
          subject: `New Customer Inquiry: ${entry.subject} from ${entry.name}`,
          html: `<div style="font-family:sans-serif;padding:24px;color:#292624;">
            <h2>New Customer Inquiry</h2>
            <p><strong>Name:</strong> ${escapeHtml(entry.name)}</p>
            <p><strong>Email:</strong> ${escapeHtml(entry.email)}</p>
            <p><strong>Phone:</strong> ${escapeHtml(entry.phone || 'Not provided')}</p>
            <p><strong>Subject:</strong> ${escapeHtml(entry.subject)}</p>
            <p><strong>Message:</strong><br/>${escapeHtml(entry.message).replace(/\n/g, '<br/>')}</p>
          </div>`,
        }),
        dispatchServerResendEmail({
          to: entry.email,
          subject: 'We received your message — Rass by Riddhima',
          html: `<div style="font-family:sans-serif;padding:24px;color:#292624;">
            <h2>We Received Your Message</h2>
            <p>Hi ${escapeHtml(entry.name)}, thank you for contacting Rass by Riddhima. Our concierge will respond within 24 working hours.</p>
            <p><strong>Subject:</strong> ${escapeHtml(entry.subject)}</p>
          </div>`,
        }),
      ]);

      return res.status(200).json({
        success: true,
        inquiry: {
          id: entry.id,
          name: entry.name,
          email: entry.email,
          phone: entry.phone,
          subject: entry.subject,
          message: entry.message,
          createdAt: entry.created_at,
          status: entry.status,
          source: entry.source,
        },
      });
    }

    if (action === 'get_inquiries') {
      const { data: rows, error } = await supabase
        .from('customer_inquiries')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(500);
      if (error) throw new Error(`Inquiries fetch failed: ${error.message}`);
      const inquiries = (rows || []).map((r) => ({
        id: r.id,
        name: r.name,
        email: r.email,
        phone: r.phone || '',
        subject: r.subject,
        message: r.message,
        createdAt: r.created_at,
        status: r.status,
        source: r.source,
      }));
      return res.status(200).json({ success: true, inquiries });
    }

    if (action === 'update_inquiry') {
      const { inquiryId, status: nextStatus } = req.body || {};
      if (!inquiryId || !['unread', 'read', 'replied'].includes(nextStatus)) {
        return res.status(400).json({ success: false, message: 'Invalid inquiry update.' });
      }
      const { error } = await supabase
        .from('customer_inquiries')
        .update({ status: nextStatus, updated_at: new Date().toISOString() })
        .eq('id', inquiryId);
      if (error) throw new Error(`Inquiry update failed: ${error.message}`);
      return res.status(200).json({ success: true });
    }

    if (action === 'delete_inquiry') {
      const { inquiryId } = req.body || {};
      if (!inquiryId) return res.status(400).json({ success: false, message: 'Missing inquiryId.' });
      const { error } = await supabase.from('customer_inquiries').delete().eq('id', inquiryId);
      if (error) throw new Error(`Inquiry delete failed: ${error.message}`);
      return res.status(200).json({ success: true });
    }

    if (action === 'subscribe_newsletter') {
      const { email, source } = req.body || {};
      const cleanEmail = String(email || '').trim().toLowerCase().slice(0, 160);
      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return res.status(400).json({ success: false, message: 'Valid email is required.' });
      }
      const { error: subErr } = await supabase
        .from('newsletter_subscribers')
        .upsert(
          [{
            email: cleanEmail,
            source: String(source || 'footer').slice(0, 40),
          }],
          { onConflict: 'email', ignoreDuplicates: true }
        );
      if (subErr) {
        return res.status(503).json({
          success: false,
          message: `Unable to subscribe right now: ${subErr.message}`,
        });
      }

      // Send fixed server-authored welcome email cleanly (never trusts client HTML)
      await dispatchServerResendEmail({
        to: cleanEmail,
        subject: 'Welcome to Rass by Riddhima — Enjoy 10% Off Your First Order',
        html: `<div style="font-family:Georgia,serif;padding:28px;background:#FAF8F5;color:#292624;text-align:center;">
          <h2 style="margin-bottom:10px;">Welcome to Rass by Riddhima</h2>
          <p style="font-family:sans-serif;font-size:14px;color:#5C5652;">Thank you for joining our community. Use code <strong>WELCOME10</strong> at checkout for 10% off your first order above ₹15,000.</p>
        </div>`,
      });

      return res.status(200).json({ success: true });
    }

    if (action === 'get_newsletter_subscribers') {
      const { data: rows, error } = await supabase
        .from('newsletter_subscribers')
        .select('email, source, subscribed_at')
        .order('subscribed_at', { ascending: false })
        .limit(5000);
      if (error) throw new Error(`Subscribers fetch failed: ${error.message}`);
      const subscribers = (rows || []).map((r) => ({
        email: r.email,
        source: r.source,
        subscribedAt: r.subscribed_at,
      }));
      return res.status(200).json({ success: true, subscribers });
    }

    if (action === 'delete_coupon') {
      const { couponId, code } = req.body || {};
      if (!couponId && !code) return res.status(400).json({ success: false, message: 'Missing couponId or code' });

      let targetId = couponId;
      if (!targetId && code) {
        const { data: row } = await supabase.from('coupons').select('id').eq('code', String(code).toUpperCase()).maybeSingle();
        targetId = row?.id;
      }

      if (targetId && !UUID_REGEX.test(String(targetId)) && code) {
        const { data: row } = await supabase.from('coupons').select('id').eq('code', String(code).toUpperCase()).maybeSingle();
        if (row?.id) targetId = row.id;
      }

      if (targetId && UUID_REGEX.test(String(targetId))) {
        const { count: redCount, error: redErr } = await supabase
          .from('coupon_redemptions')
          .select('id', { count: 'exact', head: true })
          .eq('coupon_id', targetId);
        if (redErr) throw new Error(`Redemption history check failed: ${redErr.message}`);
        if ((redCount || 0) > 0) {
          return res.status(409).json({
            success: false,
            message: 'Cannot permanently delete a coupon that already has customer redemptions. Deactivate it instead.',
          });
        }
      }

      let deletedRows = null;
      let delError = null;
      if (targetId && UUID_REGEX.test(String(targetId))) {
        const resById = await supabase.from('coupons').delete().eq('id', targetId).select('id');
        deletedRows = resById.data;
        delError = resById.error;
      } else if (code) {
        const resByCode = await supabase.from('coupons').delete().eq('code', String(code).toUpperCase()).select('id');
        deletedRows = resByCode.data;
        delError = resByCode.error;
      } else {
        return res.status(400).json({ success: false, message: 'Invalid coupon identifier.' });
      }

      if (delError) {
        if (delError.message?.toLowerCase().includes('violates foreign key')) {
          return res.status(409).json({
            success: false,
            message: 'Cannot delete a coupon with existing redemptions. Deactivate it instead.',
          });
        }
        throw new Error(delError.message);
      }
      if (!deletedRows || deletedRows.length === 0) {
        return res.status(404).json({ success: false, message: 'Coupon not found in database.' });
      }
      return res.status(200).json({ success: true, message: 'Coupon deleted from cloud database.' });
    }

    return res.status(400).json({ success: false, message: `Unknown action: ${action}` });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
}
