import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;

export default async function handler(req, res) {
  // CORS configuration
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,POST,PUT,DELETE');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version, Authorization'
  );

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (!serviceKey) {
    return res.status(500).json({ success: false, message: 'SUPABASE_SERVICE_ROLE_KEY is not configured.' });
  }

  const supabase = createClient(supabaseUrl, serviceKey);

  try {
    const { action, product, productId, variantId, quantityChange, notes, status } = req.body || {};

    if (action === 'get_catalog') {
      const { data: remoteProducts, error: pErr } = await supabase
        .from('products')
        .select('*')
        .order('created_at', { ascending: false });
      if (pErr) throw new Error(pErr.message);

      const { data: remoteImages } = await supabase.from('product_images').select('*');
      const imageMap = new Map();
      if (remoteImages) {
        for (const img of remoteImages) {
          if (!imageMap.has(img.product_id) || img.is_primary) {
            imageMap.set(img.product_id, { image_url: img.image_url, clean_image_url: img.clean_image_url });
          }
        }
      }

      const { data: remoteVariants } = await supabase.from('product_variants').select('*');
      const { data: remoteInventory } = await supabase.from('inventory_items').select('*');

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
          const stock = invMap.get(v.id) ?? 10;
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
          : (remote.base_price > 0 ? 10 : 0);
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
      if (!variantId || quantityChange === undefined) {
        return res.status(400).json({ success: false, message: 'Missing variantId or quantityChange.' });
      }

      const { data: inv } = await supabase.from('inventory_items').select('quantity_on_hand').eq('variant_id', variantId).single();
      const currentQty = inv?.quantity_on_hand || 0;
      const newQty = Math.max(0, currentQty + Number(quantityChange));

      await supabase.from('inventory_items').update({
        quantity_on_hand: newQty,
      }).eq('variant_id', variantId);

      await supabase.from('inventory_movements').insert([{
        variant_id: variantId,
        movement_type: quantityChange >= 0 ? 'purchase_receipt' : 'inventory_adjustment',
        quantity_change: Number(quantityChange),
        quantity_after: newQty,
        notes: notes || 'Admin inventory adjustment',
        created_at: new Date().toISOString(),
      }]);

      return res.status(200).json({ success: true, message: 'Stock updated.', newQuantity: newQty });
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
          product_id: s.productId,
          variant_name: s.variantName || 'Standard',
          sku: s.sku || 'SKU-STANDARD',
          product_title: s.productTitle,
          unit_price: s.unitPrice || 0,
          quantity: s.quantity || 1,
          line_subtotal: s.lineSubtotal || (s.unitPrice * s.quantity),
          created_at: new Date().toISOString(),
        }));
        await supabase.from('order_items').insert(lineItems);
      }

      return res.status(200).json({ success: true, message: 'Order saved to cloud database.', id: order.id });
    }

    if (action === 'get_orders') {
      const { data: dbOrders, error: oErr } = await supabase
        .from('orders')
        .select('*')
        .order('created_at', { ascending: false });

      if (oErr) throw new Error(`Orders fetch error: ${oErr.message}`);

      const { data: dbItems } = await supabase.from('order_items').select('*');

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

      await supabase.from('orders').update(dbUpdates).eq('id', orderId);
      return res.status(200).json({ success: true, message: 'Order updated in cloud database.' });
    }

    if (action === 'delete_order') {
      const { orderId } = req.body || {};
      if (!orderId) return res.status(400).json({ success: false, message: 'Missing orderId' });

      await supabase.from('order_items').delete().eq('order_id', orderId);
      await supabase.from('orders').delete().eq('id', orderId);
      return res.status(200).json({ success: true, message: 'Order permanently deleted from cloud database.' });
    }

    if (action === 'get_coupons') {
      const { data: coupons, error } = await supabase.from('coupons').select('*').order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      return res.status(200).json({ success: true, coupons });
    }

    if (action === 'save_coupon') {
      const { coupon } = req.body || {};
      if (!coupon || !coupon.code) return res.status(400).json({ success: false, message: 'Invalid coupon' });

      const { error } = await supabase.from('coupons').upsert([{
        id: coupon.id || `coup-${coupon.code.toLowerCase()}`,
        code: coupon.code.toUpperCase(),
        discount_type: coupon.discountType || 'percentage',
        discount_value: Number(coupon.discountValue) || 10,
        min_order_value: Number(coupon.minOrderValue) || 0,
        max_discount_cap: Number(coupon.maxDiscountCap) || 5000,
        start_date: coupon.startDate || new Date().toISOString(),
        end_date: coupon.expiryDate || null,
        max_redemptions: Number(coupon.maxRedemptions) || 100,
        current_redemptions: Number(coupon.redemptionCount) || 0,
        is_active: coupon.isActive !== false,
        created_at: coupon.createdAt || new Date().toISOString(),
      }]);
      if (error) throw new Error(error.message);
      return res.status(200).json({ success: true, message: 'Coupon saved in cloud database.' });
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
