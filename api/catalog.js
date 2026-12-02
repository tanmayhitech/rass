import { createClient } from '@supabase/supabase-js';
import { requireAdmin } from './_auth.js';

const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;

const ADMIN_ONLY_ACTIONS = new Set([
  'update_product',
  'create_product',
  'update_status',
  'delete_product',
  'adjust_stock',
  'get_orders',
  'sync_order',
  'delete_order',
  'save_coupon',
  'delete_coupon',
  'get_coupon_redemptions',
  'save_campaign',
]);

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
        await supabase.from('product_images').insert([{
          product_id: pId,
          image_url: product.image,
          clean_image_url: product.cleanImage || product.image,
          alt_text: product.name || product.title,
          display_order: 0,
          is_primary: true,
        }]);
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

      // Check variants
      const { data: variants } = await supabase.from('product_variants').select('id').eq('product_id', productId);
      if (variants && variants.length > 0) {
        const vIds = variants.map(v => v.id);
        await supabase.from('inventory_movements').delete().in('variant_id', vIds);
        await supabase.from('inventory_items').delete().in('variant_id', vIds);
        await supabase.from('product_variants').delete().eq('product_id', productId);
      }

      await supabase.from('product_images').delete().eq('product_id', productId);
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
      for (let attempt = 0; attempt < 2; attempt++) {
        const { data: inv, error: fetchErr } = await supabase
          .from('inventory_items')
          .select('id, quantity_on_hand')
          .eq('variant_id', variantId)
          .single();
        if (fetchErr || !inv) {
          throw new Error(`Inventory item not found for variant ${variantId}: ${fetchErr?.message || 'missing row'}`);
        }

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
        variant_id: variantId,
        movement_type: delta >= 0 ? (movementType || 'purchase_receipt') : (movementType || 'inventory_adjustment'),
        quantity_change: delta,
        quantity_after: updatedQty,
        notes: notes || 'Admin inventory adjustment',
        created_at: new Date().toISOString(),
      }]);
      if (movErr) {
        throw new Error(`Inventory movement audit insert error: ${movErr.message}`);
      }

      return res.status(200).json({ success: true, message: 'Stock updated.', newQuantity: updatedQty });
    }

    if (action === 'create_order') {
      const { order } = req.body || {};
      if (!order || !order.id) {
        return res.status(400).json({ success: false, message: 'Invalid order payload' });
      }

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
        subtotal: order.subtotal || 0,
        discount_amount: order.discount || 0,
        shipping_fee: order.shippingFee || 0,
        tax_amount: order.tax || 0,
        total_amount: order.total || 0,
        applied_coupon_code: order.appliedCoupon || null,
        payment_method: order.paymentMethod,
        payment_status: order.paymentStatus || 'pending',
        fulfilment_status: order.fulfilmentStatus || 'unfulfilled',
        razorpay_order_id: order.razorpayOrderId || null,
        razorpay_payment_id: order.razorpayPaymentId || null,
        razorpay_signature: order.razorpaySignature || null,
        created_at: order.createdAt || new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }]);

      if (oErr) throw new Error(`Order insertion error: ${oErr.message}`);

      const snapshots = order.itemSnapshots || [];
      if (snapshots.length > 0) {
        const lineItems = snapshots.map((s) => ({
          order_id: order.id,
          product_id_snapshot: s.productId,
          variant_name_snapshot: s.variantName || 'Standard',
          sku_snapshot: s.sku || 'SKU-STANDARD',
          product_title_snapshot: s.productTitle,
          image_url_snapshot: s.imageUrl || null,
          unit_price: s.unitPrice || 0,
          quantity: s.quantity || 1,
          line_subtotal: s.lineSubtotal || (s.unitPrice * s.quantity),
          created_at: new Date().toISOString(),
        }));
        const { error: itemsErr } = await supabase.from('order_items').insert(lineItems);
        if (itemsErr) {
          await supabase.from('orders').delete().eq('id', order.id);
          throw new Error(`Order items insertion error (rolled back): ${itemsErr.message}`);
        }
      }

      return res.status(200).json({ success: true, message: 'Order saved to cloud database.', id: order.id });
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
      const formatted = String(code || '').trim().toUpperCase();
      if (!formatted) {
        return res.status(200).json({ success: true, valid: false, message: 'Coupon code is required.', discountAmount: 0 });
      }

      const { data: couponRow, error: fetchErr } = await supabase
        .from('coupons')
        .select('*')
        .eq('code', formatted)
        .maybeSingle();

      if (fetchErr) throw new Error(fetchErr.message);
      if (!couponRow) {
        return res.status(200).json({ success: true, valid: false, message: 'Invalid coupon code.', discountAmount: 0 });
      }
      if (couponRow.is_active === false) {
        return res.status(200).json({ success: true, valid: false, message: 'This coupon is currently inactive.', discountAmount: 0 });
      }
      const exp = couponRow.expiry_date || couponRow.end_date;
      if (exp && new Date(exp).getTime() < Date.now()) {
        return res.status(200).json({ success: true, valid: false, message: 'This coupon has expired.', discountAmount: 0 });
      }
      const minOrder = Number(couponRow.min_order_value) || 0;
      const orderSubtotal = Number(subtotal) || 0;
      if (orderSubtotal < minOrder) {
        return res.status(200).json({
          success: true,
          valid: false,
          message: `Minimum order value of ₹${minOrder.toLocaleString('en-IN')} required.`,
          discountAmount: 0,
        });
      }
      const maxRedemptions = Number(couponRow.max_redemptions) || 0;
      const redemptionCount = Number(couponRow.redemption_count ?? couponRow.current_redemptions) || 0;
      if (maxRedemptions > 0 && redemptionCount >= maxRedemptions) {
        return res.status(200).json({ success: true, valid: false, message: 'This coupon has reached its maximum redemptions limit.', discountAmount: 0 });
      }

      const maxPerCust = Number(couponRow.max_per_customer) || 1;
      if (customerEmail && maxPerCust > 0) {
        const { count: custCount } = await supabase
          .from('coupon_redemptions')
          .select('id', { count: 'exact', head: true })
          .eq('coupon_id', couponRow.id)
          .eq('customer_email', String(customerEmail).trim().toLowerCase());
        if ((custCount || 0) >= maxPerCust) {
          return res.status(200).json({
            success: true,
            valid: false,
            message: 'You have already reached the redemption limit for this promotion.',
            discountAmount: 0,
          });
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

      return res.status(200).json({
        success: true,
        valid: true,
        message: `Coupon "${couponRow.code}" applied successfully! You saved ₹${discountAmount.toLocaleString('en-IN')}`,
        discountAmount,
        coupon: couponRow,
      });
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

      if (!rpcErr && rpcRes) {
        if (rpcRes.success === false) {
          return res.status(409).json({ success: false, message: rpcRes.message || 'Redemption rejected.' });
        }
        return res.status(200).json({ success: true, redemptionCount: rpcRes.redemptionCount });
      }

      // Atomic conditional update fallback if migration 20261201000006 is not applied yet
      const { data: couponRow, error: fetchErr } = await supabase
        .from('coupons')
        .select('*')
        .eq('id', couponId)
        .single();
      if (fetchErr || !couponRow) {
        return res.status(404).json({ success: false, message: 'Coupon not found in database.' });
      }
      const prevCount = Number(couponRow.redemption_count) || 0;
      if (couponRow.max_redemptions && prevCount >= couponRow.max_redemptions) {
        return res.status(409).json({ success: false, message: 'Coupon global redemption limit reached.' });
      }
      const { count: custCount } = await supabase
        .from('coupon_redemptions')
        .select('id', { count: 'exact', head: true })
        .eq('coupon_id', couponId)
        .eq('customer_email', String(customerEmail).toLowerCase());
      if (couponRow.max_per_customer && (custCount || 0) >= couponRow.max_per_customer) {
        return res.status(409).json({ success: false, message: 'Per-customer coupon limit reached.' });
      }

      const { data: updRow, error: updErr } = await supabase
        .from('coupons')
        .update({ redemption_count: prevCount + 1 })
        .eq('id', couponId)
        .eq('redemption_count', prevCount)
        .select('redemption_count')
        .maybeSingle();
      if (updErr) throw new Error(`Redemption count update failed: ${updErr.message}`);
      if (!updRow) return res.status(409).json({ success: false, message: 'Concurrent coupon redemption; retry.' });

      const { error: redErr } = await supabase.from('coupon_redemptions').insert([{
        coupon_id: couponId,
        order_id: orderId,
        customer_email: String(customerEmail).toLowerCase(),
        discount_applied: Number(discountApplied) || 0,
      }]);
      if (redErr) throw new Error(`Redemption insert failed: ${redErr.message}`);

      return res.status(200).json({ success: true, redemptionCount: updRow.redemption_count });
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
      const query = supabase.from('coupons').delete();
      const { error } = couponId ? await query.eq('id', couponId) : await query.eq('code', String(code).toUpperCase());
      if (error) throw new Error(error.message);
      return res.status(200).json({ success: true, message: 'Coupon deleted from cloud database.' });
    }

    return res.status(400).json({ success: false, message: `Unknown action: ${action}` });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
}
