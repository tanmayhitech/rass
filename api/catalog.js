import { createClient } from '@supabase/supabase-js';
import { requireAdmin, verifyAdminUser } from './_auth.js';
import { createOrderAccessToken, verifyOrderAccessToken } from './_orderAuth.js';

const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;

const ADMIN_ONLY_ACTIONS = new Set([
  'update_product',
  'create_product',
  'update_status',
  'delete_product',
  'adjust_stock',
  'get_inventory_movements',
  'update_low_stock_threshold',
  'get_orders',
  'sync_order',
  'delete_order',
  'save_coupon',
  'delete_coupon',
  'get_coupon_redemptions',
  'save_campaign',
]);

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
  if (dType === 'percentage') {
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

    if (ADMIN_ONLY_ACTIONS.has(action)) {
      const adminUser = await requireAdmin(req, res, supabase);
      if (!adminUser) return;
    }

    if (action === 'get_catalog') {
      const { data: remoteProducts, error: pErr } = await supabase
        .from('products')
        .select('*')
        .order('created_at', { ascending: false });
      if (pErr) throw new Error(pErr.message);

      const { data: remoteImages, error: imgErr } = await supabase.from('product_images').select('*');
      if (imgErr) throw new Error(`Product images fetch error: ${imgErr.message}`);
      const imageMap = new Map();
      if (remoteImages) {
        for (const img of remoteImages) {
          if (!imageMap.has(img.product_id) || img.is_primary) {
            imageMap.set(img.product_id, { image_url: img.image_url, clean_image_url: img.clean_image_url });
          }
        }
      }

      const { data: remoteVariants, error: varErr } = await supabase.from('product_variants').select('*');
      if (varErr) throw new Error(`Variants fetch error: ${varErr.message}`);
      const { data: remoteInventory, error: invErr } = await supabase.from('inventory_items').select('*');
      if (invErr) throw new Error(`Inventory fetch error: ${invErr.message}`);

      const invMap = new Map();
      const thresholdMap = new Map();
      if (remoteInventory) {
        for (const inv of remoteInventory) {
          invMap.set(inv.variant_id, inv.quantity_on_hand ?? 0);
          thresholdMap.set(inv.variant_id, inv.low_stock_threshold ?? 3);
        }
      }

      const variantMap = new Map();
      const allParsedVariants = [];
      if (remoteVariants) {
        for (const v of remoteVariants) {
          if (!variantMap.has(v.product_id)) {
            variantMap.set(v.product_id, []);
          }
          const stock = invMap.get(v.id) ?? 0;
          const threshold = thresholdMap.get(v.id) ?? 3;
          const parsedV = {
            id: v.id,
            productId: v.product_id,
            sku: v.sku,
            variantName: v.variant_name || 'Standard',
            optionType: v.option_type || 'Standard',
            optionValue: v.option_value || 'Standard',
            isActive: v.is_active !== false,
            stockQuantity: stock,
            reservedQuantity: 0,
            lowStockThreshold: threshold,
          };
          variantMap.get(v.product_id).push(parsedV);
          allParsedVariants.push(parsedV);
        }
      }

      const formattedProducts = (remoteProducts || []).map((remote) => {
        const attachedVariants = variantMap.get(remote.id) || [];
        const totalStock = attachedVariants.length > 0
          ? attachedVariants.reduce((sum, v) => sum + v.stockQuantity, 0)
          : 0;
        const primarySku = attachedVariants[0]?.sku || `RASS-SKU-${remote.id.toUpperCase()}`;
        const imgInfo = imageMap.get(remote.id);

        return {
          id: remote.id,
          name: remote.title,
          title: remote.title,
          slug: remote.slug,
          category: remote.category_id || 'western',
          categoryDisplay: remote.category_id ? remote.category_id.replace('-', ' ') : 'Western Jewellery',
          price: Number(remote.base_price) || 0,
          originalPrice: remote.compare_at_price ? Number(remote.compare_at_price) : undefined,
          costPrice: remote.cost_price ? Number(remote.cost_price) : undefined,
          image: imgInfo?.image_url || '/images/western/scarlet-bee-necklace.png',
          cleanImage: imgInfo?.clean_image_url || imgInfo?.image_url || '/images/western/scarlet-bee-necklace.png',
          description: remote.short_description || remote.long_description || '',
          details: Array.isArray(remote.details) ? remote.details : [],
          metal: remote.metal_type || '18k Gold Vermeil',
          gemstones: remote.gemstones || '',
          dimensions: remote.dimensions || '',
          weight: remote.weight_grams ? `${remote.weight_grams}g` : '10g',
          sku: primarySku,
          inStock: (remote.status === 'published' || !remote.status) && totalStock > 0,
          isBestseller: Boolean(remote.is_bestseller),
          isNew: Boolean(remote.is_new),
          status: remote.status || 'published',
          variants: attachedVariants,
          stockCount: totalStock,
          lowStockThreshold: attachedVariants[0]?.lowStockThreshold || 3,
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
      const dbUpdates = {
        title: (product.name || product.title).trim(),
        base_price: product.price || 0,
        compare_at_price: product.originalPrice || null,
        cost_price: product.costPrice || Math.round((product.price || 0) * 0.45),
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
      if (product.category) dbUpdates.category_id = product.category;
      if (product.isBestseller !== undefined) dbUpdates.is_bestseller = Boolean(product.isBestseller);
      if (product.isNew !== undefined) dbUpdates.is_new = Boolean(product.isNew);

      const { error: updErr } = await supabase.from('products').update(dbUpdates).eq('id', pId);
      if (updErr) throw new Error(`Product update error: ${updErr.message}`);

      if (product.stockCount !== undefined && product.variants?.[0]?.id) {
        const vId = product.variants[0].id;
        await supabase.from('inventory_items').upsert([{
          variant_id: vId,
          quantity_on_hand: Number(product.stockCount),
          low_stock_threshold: Number(product.lowStockThreshold || 3),
        }], { onConflict: 'variant_id' });
      }

      return res.status(200).json({ success: true, message: 'Product updated successfully.' });
    }

    if (action === 'create_product') {
      if (!product || !product.id) {
        return res.status(400).json({ success: false, message: 'Invalid product payload.' });
      }

      const pId = product.id;
      const vId = product.variants?.[0]?.id || `var-${pId}-std`;
      const stock = product.stockCount ?? 10;
      const threshold = product.lowStockThreshold ?? 3;
      const sku = (product.sku || `RASS-SKU-${pId}`).trim().toUpperCase();

      // 1. Insert/Upsert Product
      const { error: pErr } = await supabase.from('products').upsert([{
        id: pId,
        category_id: product.category || 'western',
        title: (product.name || product.title).trim(),
        slug: product.slug || pId,
        short_description: product.description || '',
        long_description: product.description || '',
        base_price: product.price || 0,
        compare_at_price: product.originalPrice || null,
        cost_price: product.costPrice || Math.round((product.price || 0) * 0.45),
        metal_type: product.metal || '18k Gold Vermeil',
        gemstones: product.gemstones || '',
        dimensions: product.dimensions || '',
        weight_grams: parseFloat(product.weight || '10') || 10,
        details: Array.isArray(product.details) ? product.details : [],
        is_bestseller: Boolean(product.isBestseller),
        is_new: Boolean(product.isNew),
        status: product.status || 'published',
        updated_at: new Date().toISOString(),
      }]);

      if (pErr) throw new Error(`Product upsert error: ${pErr.message}`);

      // 2. Insert/Upsert Default Variant
      const { error: vErr } = await supabase.from('product_variants').upsert([{
        id: vId,
        product_id: pId,
        sku,
        variant_name: 'Standard',
        option_type: 'Standard',
        option_value: 'Standard',
        is_active: true,
      }]);

      if (vErr) throw new Error(`Variant upsert error: ${vErr.message}`);

      // 3. Insert/Upsert Inventory Item
      const { error: iErr } = await supabase.from('inventory_items').upsert([{
        variant_id: vId,
        quantity_on_hand: stock,
        quantity_reserved: 0,
        low_stock_threshold: threshold,
      }], { onConflict: 'variant_id' });

      if (iErr) throw new Error(`Inventory upsert error: ${iErr.message}`);

      // 4. Insert/Upsert Product Image
      if (product.image) {
        const { error: imgErr } = await supabase.from('product_images').insert([{
          product_id: pId,
          image_url: product.image,
          clean_image_url: product.cleanImage || product.image,
          alt_text: product.name || product.title,
          display_order: 0,
          is_primary: true,
        }]);
        if (imgErr) throw new Error(`Product image insert error: ${imgErr.message}`);
      }

      return res.status(200).json({ success: true, message: 'Product successfully saved to cloud database.', id: pId });
    }

    if (action === 'update_status') {
      if (!productId || !status) {
        return res.status(400).json({ success: false, message: 'Missing productId or status.' });
      }

      const { error } = await supabase.from('products').update({
        status,
        updated_at: new Date().toISOString(),
      }).eq('id', productId);

      if (error) throw new Error(`Status update error: ${error.message}`);
      return res.status(200).json({ success: true, message: 'Product status updated.' });
    }

    if (action === 'delete_product') {
      if (!productId) {
        return res.status(400).json({ success: false, message: 'Missing productId.' });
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

      const pricedLineItems = [];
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
        const unitPrice = adminCreator && typeof s.unitPrice === 'number' && s.unitPrice >= 0
          ? s.unitPrice
          : Number(dbProd.base_price) || 0;
        const lineSubtotal = unitPrice * qty;
        serverSubtotal += lineSubtotal;
        pricedLineItems.push({
          order_id: order.id,
          product_id_snapshot: dbProd.id,
          variant_name_snapshot: s.variantName || 'Standard',
          sku_snapshot: s.sku || 'SKU-STANDARD',
          product_title_snapshot: dbProd.title || s.productTitle,
          image_url_snapshot: s.imageUrl || null,
          unit_price: unitPrice,
          quantity: qty,
          line_subtotal: lineSubtotal,
          created_at: new Date().toISOString(),
        });
      }

      // Server-side authoritative discount calculation
      let serverDiscount = 0;
      let serverCouponCode = null;
      if (order.appliedCoupon && String(order.appliedCoupon).trim()) {
        const cCheck = await validateCouponInDb(supabase, {
          code: order.appliedCoupon,
          subtotal: serverSubtotal,
          customerEmail: order.email,
        });
        if (!cCheck.valid) {
          return res.status(409).json({ success: false, message: cCheck.message });
        }
        serverDiscount = cCheck.discountAmount;
        serverCouponCode = cCheck.coupon.code;
      } else {
        serverDiscount = serverSubtotal > 30000 ? Math.round(serverSubtotal * 0.1) : 0;
      }
      serverDiscount = Math.max(0, Math.min(serverDiscount, serverSubtotal));

      const serverShipping = serverSubtotal >= 3999 ? 0 : 250;
      const serverTax = 0;
      const serverTotal = Math.max(0, serverSubtotal - serverDiscount + serverShipping + serverTax);

      // Admin manual orders keep provided status; public checkout orders always start as pending/unfulfilled
      const paymentStatus = adminCreator ? (order.paymentStatus || 'pending') : 'pending';
      const fulfilmentStatus = adminCreator ? (order.fulfilmentStatus || 'unfulfilled') : 'unfulfilled';

      const { error: oErr } = await supabase.from('orders').upsert([{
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
      }]);

      if (oErr) throw new Error(`Order insertion error: ${oErr.message}`);

      const { error: itemsErr } = await supabase.from('order_items').insert(pricedLineItems);
      if (itemsErr) {
        await supabase.from('orders').delete().eq('id', order.id);
        throw new Error(`Order items insertion error (rolled back): ${itemsErr.message}`);
      }

      // Server-authoritative atomic inventory deduction for each ordered line item
      const rollbackOrderAndStock = async () => {
        for (const prev of deductedVariants) {
          const { data: rbRes, error: rbErr } = await supabase.rpc('adjust_inventory_atomic', {
            p_variant_id: prev.variantId,
            p_delta: prev.quantity,
            p_movement_type: 'order_restock',
            p_reference_id: order.id,
            p_notes: 'Rollback after order stock deduction failure',
          });
          if (rbErr || rbRes?.success === false) {
            throw new Error(`Critical rollback failure on variant ${prev.variantId}: ${rbErr?.message || rbRes?.message}`);
          }
        }
        const { error: delItemsErr } = await supabase.from('order_items').delete().eq('order_id', order.id);
        if (delItemsErr) throw new Error(`Order items rollback delete failed: ${delItemsErr.message}`);
        const { error: delOrdErr } = await supabase.from('orders').delete().eq('id', order.id);
        if (delOrdErr) throw new Error(`Order rollback delete failed: ${delOrdErr.message}`);
      };

      const deductedVariants = [];
      for (const item of pricedLineItems) {
        let variantIdToDeduct = null;
        if (item.sku_snapshot) {
          const { data: vSku, error: skuErr } = await supabase
            .from('product_variants')
            .select('id')
            .eq('sku', item.sku_snapshot)
            .limit(1)
            .maybeSingle();
          if (skuErr) {
            await rollbackOrderAndStock();
            throw new Error(`Variant SKU lookup failed: ${skuErr.message}`);
          }
          if (vSku?.id) variantIdToDeduct = vSku.id;
        }
        if (!variantIdToDeduct) {
          const { data: vProd, error: prodVarErr } = await supabase
            .from('product_variants')
            .select('id')
            .eq('product_id', item.product_id_snapshot)
            .limit(1)
            .maybeSingle();
          if (prodVarErr) {
            await rollbackOrderAndStock();
            throw new Error(`Variant lookup failed: ${prodVarErr.message}`);
          }
          if (vProd?.id) variantIdToDeduct = vProd.id;
        }

        if (!variantIdToDeduct) {
          await rollbackOrderAndStock();
          return res.status(409).json({
            success: false,
            message: `No active inventory variant found for "${item.product_title_snapshot}". Order aborted.`,
          });
        }

        const { data: dedRes, error: dedErr } = await supabase.rpc('deduct_inventory_atomic', {
          p_order_id: order.id,
          p_variant_id: variantIdToDeduct,
          p_quantity: item.quantity,
        });
        if (dedErr || (dedRes && dedRes.success === false)) {
          await rollbackOrderAndStock();
          return res.status(409).json({
            success: false,
            message: dedRes?.message || dedErr?.message || `Insufficient stock for ${item.product_title_snapshot}.`,
          });
        }
        deductedVariants.push({ variantId: variantIdToDeduct, quantity: item.quantity });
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
          status: o.fulfilment_status === 'delivered' ? 'Delivered' : (o.fulfilment_status === 'shipped' ? 'Shipped' : (o.payment_status === 'captured' ? 'Processing' : 'Pending')),
          paymentStatus: o.payment_status || 'pending',
          fulfilmentStatus: o.fulfilment_status || 'unfulfilled',
          paymentMethod: o.payment_method || 'Prepaid',
          razorpayOrderId: o.razorpay_order_id,
          razorpayPaymentId: o.razorpay_payment_id,
          razorpaySignature: o.razorpay_signature,
          appliedCoupon: o.applied_coupon_code,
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

      const { error: updErr } = await supabase.from('orders').update(dbUpdates).eq('id', orderId);
      if (updErr) throw new Error(`Order update error: ${updErr.message}`);
      return res.status(200).json({ success: true, message: 'Order updated in cloud database.' });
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
      const { data: coupons, error } = await supabase.from('coupons').select('*').order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      return res.status(200).json({ success: true, coupons });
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
        max_discount_cap: Number(coupon.maxDiscountCap) || 5000,
        start_date: coupon.startDate || new Date().toISOString(),
        expiry_date: coupon.expiryDate || null,
        max_redemptions: Number(coupon.maxRedemptions) || 100,
        redemption_count: Number(coupon.redemptionCount) || 0,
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
      const { couponId, orderId, customerEmail, discountApplied } = req.body || {};
      if (!couponId || !orderId || !customerEmail) {
        return res.status(400).json({ success: false, message: 'Missing redemption fields.' });
      }

      const { data: rpcRes, error: rpcErr } = await supabase.rpc('redeem_coupon_atomic', {
        p_coupon_id: couponId,
        p_order_id: orderId,
        p_customer_email: String(customerEmail).toLowerCase(),
        p_discount_applied: Number(discountApplied) || 0,
      });

      if (rpcErr) {
        console.error('[CatalogAPI] redeem_coupon_atomic RPC failed:', rpcErr);
        return res.status(503).json({
          success: false,
          message: 'Coupon redemption service is temporarily unavailable. Please try again.',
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
