import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const resendApiKey = env.RESEND_API_KEY || env.VITE_RESEND_API_KEY || '';
  const supabaseUrl = env.VITE_SUPABASE_URL || 'https://ukgjkmjhhxtaedxyhaeu.supabase.co';
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SECRET_KEY || '';
  if (env.RAZORPAY_KEY_ID && !process.env.RAZORPAY_KEY_ID) process.env.RAZORPAY_KEY_ID = env.RAZORPAY_KEY_ID;
  if (env.VITE_RAZORPAY_KEY_ID && !process.env.VITE_RAZORPAY_KEY_ID) process.env.VITE_RAZORPAY_KEY_ID = env.VITE_RAZORPAY_KEY_ID;
  if (env.RAZORPAY_KEY_SECRET && !process.env.RAZORPAY_KEY_SECRET) process.env.RAZORPAY_KEY_SECRET = env.RAZORPAY_KEY_SECRET;
  if (supabaseUrl && !process.env.VITE_SUPABASE_URL) process.env.VITE_SUPABASE_URL = supabaseUrl;
  if (serviceKey && !process.env.SUPABASE_SERVICE_ROLE_KEY) process.env.SUPABASE_SERVICE_ROLE_KEY = serviceKey;

  const supabaseDevMiddleware = {
    name: 'supabase-dev-middleware',
    configureServer(server: any) {
      server.middlewares.use(async (req: any, res: any, next: any) => {
        if (req.url === '/api/razorpay' && req.method === 'POST') {
          let body = '';
          req.on('data', (chunk: any) => { body += chunk; });
          req.on('end', async () => {
            try {
              req.body = body ? JSON.parse(body) : {};
              const wrappedRes = {
                status(code: number) {
                  res.statusCode = code;
                  return this;
                },
                json(payload: any) {
                  res.setHeader('Content-Type', 'application/json');
                  res.end(JSON.stringify(payload));
                },
                end() {
                  res.end();
                },
              };
              const { default: razorpayHandler } = await import('./api/razorpay.js');
              await razorpayHandler(req, wrappedRes);
            } catch (e: any) {
              res.statusCode = 500;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ success: false, message: e.message }));
            }
          });
          return;
        }
        if (req.url === '/api/upload' && req.method === 'POST') {
          let body = '';
          req.on('data', (chunk: any) => { body += chunk; });
          req.on('end', async () => {
            try {
              const { createClient } = await import('@supabase/supabase-js');
              const supabase = createClient(supabaseUrl, serviceKey);
              const data = JSON.parse(body);
              const { image, filename: requestedName, folder = 'uploads' } = data;

              let buffer: Buffer;
              let contentType = 'image/webp';
              let ext = 'webp';

              if (image.startsWith('data:')) {
                const match = image.match(/^data:([^;]+);base64,(.+)$/);
                if (match) {
                  contentType = match[1];
                  buffer = Buffer.from(match[2], 'base64');
                  if (contentType.includes('png')) ext = 'png';
                  else if (contentType.includes('jpeg') || contentType.includes('jpg')) ext = 'jpeg';
                  else if (contentType.includes('webp')) ext = 'webp';
                  else if (contentType.includes('gif')) ext = 'gif';
                } else {
                  res.statusCode = 400;
                  res.end(JSON.stringify({ success: false, message: 'Invalid data format' }));
                  return;
                }
              } else {
                buffer = Buffer.from(image, 'base64');
              }

              const uniqueId = `${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;
              const cleanPrefix = (requestedName || 'media').replace(/[^a-zA-Z0-9_-]/g, '-').substring(0, 30);
              const finalFilename = `${folder}/${cleanPrefix}-${uniqueId}.${ext}`;

              const { error } = await supabase.storage.from('product-images').upload(finalFilename, buffer, {
                contentType,
                upsert: true,
              });

              if (error) {
                res.statusCode = 500;
                res.end(JSON.stringify({ success: false, message: error.message }));
                return;
              }

              const { data: pubData } = supabase.storage.from('product-images').getPublicUrl(finalFilename);
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ success: true, publicUrl: pubData.publicUrl, path: finalFilename }));
            } catch (err: any) {
              res.statusCode = 500;
              res.end(JSON.stringify({ success: false, message: err?.message || 'Upload failed' }));
            }
          });
          return;
        }

        if (req.url === '/api/catalog' && req.method === 'POST') {
          let body = '';
          req.on('data', (chunk: any) => { body += chunk; });
          req.on('end', async () => {
            try {
              const { createClient } = await import('@supabase/supabase-js');
              const supabase = createClient(supabaseUrl, serviceKey);
              const data = JSON.parse(body);
              const { action, product, productId, variantId, quantityChange, notes, status } = data;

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
                const allParsedVariants: any[] = [];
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

                const formattedProducts = (remoteProducts || []).map((remote: any) => {
                  const attachedVariants = variantMap.get(remote.id) || [];
                  const totalStock = attachedVariants.length > 0
                    ? attachedVariants.reduce((sum: number, v: any) => sum + v.stockQuantity, 0)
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

                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ success: true, products: formattedProducts, variants: allParsedVariants }));
                return;
              }

              if (action === 'update_product') {
                if (!product || !product.id) {
                  res.statusCode = 400;
                  res.end(JSON.stringify({ success: false, message: 'Invalid product payload.' }));
                  return;
                }

                const pId = product.id;
                const dbUpdates: any = {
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

                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ success: true, message: 'Product updated successfully.' }));
                return;
              }

              if (action === 'create_product') {
                const pId = product.id;
                const vId = product.variants?.[0]?.id || `var-${pId}-std`;
                const stock = product.stockCount ?? 10;
                const threshold = product.lowStockThreshold ?? 3;
                const sku = (product.sku || `RASS-SKU-${pId}`).trim().toUpperCase();

                await supabase.from('products').upsert([{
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

                await supabase.from('product_variants').upsert([{
                  id: vId,
                  product_id: pId,
                  sku,
                  variant_name: 'Standard',
                  option_type: 'Standard',
                  option_value: 'Standard',
                  is_active: true,
                }]);

                await supabase.from('inventory_items').upsert([{
                  variant_id: vId,
                  quantity_on_hand: stock,
                  quantity_reserved: 0,
                  low_stock_threshold: threshold,
                }], { onConflict: 'variant_id' });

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

                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ success: true, message: 'Product saved to Supabase.' }));
                return;
              }

              if (action === 'delete_product') {
                const { data: variants } = await supabase.from('product_variants').select('id').eq('product_id', productId);
                if (variants && variants.length > 0) {
                  const vIds = variants.map((v: any) => v.id);
                  await supabase.from('inventory_movements').delete().in('variant_id', vIds);
                  await supabase.from('inventory_items').delete().in('variant_id', vIds);
                  await supabase.from('product_variants').delete().eq('product_id', productId);
                }
                await supabase.from('product_images').delete().eq('product_id', productId);
                await supabase.from('products').delete().eq('id', productId);
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ success: true, message: 'Product deleted.' }));
                return;
              }

              if (action === 'update_status') {
                await supabase.from('products').update({ status, updated_at: new Date().toISOString() }).eq('id', productId);
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ success: true, message: 'Status updated.' }));
                return;
              }

              if (action === 'adjust_stock') {
                const { data: inv } = await supabase.from('inventory_items').select('quantity_on_hand').eq('variant_id', variantId).single();
                const currentQty = inv?.quantity_on_hand || 0;
                const newQty = Math.max(0, currentQty + Number(quantityChange));
                await supabase.from('inventory_items').update({ quantity_on_hand: newQty }).eq('variant_id', variantId);
                await supabase.from('inventory_movements').insert([{
                  variant_id: variantId,
                  movement_type: quantityChange >= 0 ? 'purchase_receipt' : 'inventory_adjustment',
                  quantity_change: Number(quantityChange),
                  quantity_after: newQty,
                  notes: notes || 'Admin inventory adjustment',
                  created_at: new Date().toISOString(),
                }]);
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ success: true, newQuantity: newQty }));
                return;
              }

              if (action === 'create_order') {
                const { order } = data;
                if (!order || !order.id) {
                  res.statusCode = 400;
                  res.end(JSON.stringify({ success: false, message: 'Invalid order payload' }));
                  return;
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
                  const lineItems = snapshots.map((s: any) => ({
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

                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ success: true, message: 'Order saved to cloud database.', id: order.id }));
                return;
              }

              if (action === 'get_orders') {
                const { data: dbOrders, error: oErr } = await supabase.from('orders').select('*').order('created_at', { ascending: false });
                if (oErr) throw new Error(oErr.message);
                const { data: dbItems } = await supabase.from('order_items').select('*');
                const itemsByOrderId = new Map();
                if (dbItems) {
                  for (const item of dbItems) {
                    if (!itemsByOrderId.has(item.order_id)) itemsByOrderId.set(item.order_id, []);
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
                const orders = (dbOrders || []).map((o: any) => {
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
                    items: snapshots.map((s: any) => ({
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
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ success: true, orders }));
                return;
              }

              if (action === 'sync_order') {
                const { orderId, updates } = data;
                const dbUpdates: any = {};
                if (updates.fulfilmentStatus) dbUpdates.fulfilment_status = updates.fulfilmentStatus;
                if (updates.paymentStatus) dbUpdates.payment_status = updates.paymentStatus;
                if (updates.trackingNumber !== undefined) dbUpdates.tracking_number = updates.trackingNumber;
                if (updates.courierName !== undefined) dbUpdates.courier_name = updates.courierName;
                if (updates.adminNotes !== undefined) dbUpdates.admin_notes = updates.adminNotes;
                dbUpdates.updated_at = new Date().toISOString();
                await supabase.from('orders').update(dbUpdates).eq('id', orderId);
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ success: true }));
                return;
              }

              if (action === 'delete_order') {
                const { orderId } = data;
                await supabase.from('order_items').delete().eq('order_id', orderId);
                await supabase.from('orders').delete().eq('id', orderId);
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ success: true }));
                return;
              }

              if (action === 'get_coupons') {
                const { data: coupons, error } = await supabase.from('coupons').select('*').order('created_at', { ascending: false });
                if (error) throw new Error(error.message);
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ success: true, coupons }));
                return;
              }

              if (action === 'get_coupon_redemptions') {
                const { data: redemptions, error } = await supabase
                  .from('coupon_redemptions')
                  .select('*')
                  .order('redeemed_at', { ascending: false });
                if (error) throw new Error(error.message);
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ success: true, redemptions: redemptions || [] }));
                return;
              }

              if (action === 'validate_coupon') {
                const { code, subtotal, customerEmail } = data;
                const formatted = String(code || '').trim().toUpperCase();
                if (!formatted) {
                  res.setHeader('Content-Type', 'application/json');
                  res.end(JSON.stringify({ success: true, valid: false, message: 'Coupon code is required.', discountAmount: 0 }));
                  return;
                }
                const { data: couponRow, error: fetchErr } = await supabase
                  .from('coupons')
                  .select('*')
                  .eq('code', formatted)
                  .maybeSingle();
                if (fetchErr) throw new Error(fetchErr.message);
                res.setHeader('Content-Type', 'application/json');
                if (!couponRow) {
                  res.end(JSON.stringify({ success: true, valid: false, message: 'Invalid coupon code.', discountAmount: 0 }));
                  return;
                }
                if (couponRow.is_active === false) {
                  res.end(JSON.stringify({ success: true, valid: false, message: 'This coupon is currently inactive.', discountAmount: 0 }));
                  return;
                }
                const startsAt = couponRow.start_date ? Date.parse(couponRow.start_date) : 0;
                if (startsAt && startsAt > Date.now()) {
                  res.end(JSON.stringify({ success: true, valid: false, message: 'This coupon is not active yet.', discountAmount: 0 }));
                  return;
                }
                const exp = couponRow.expiry_date || couponRow.end_date;
                if (exp && new Date(exp).getTime() < Date.now()) {
                  res.end(JSON.stringify({ success: true, valid: false, message: 'This coupon has expired.', discountAmount: 0 }));
                  return;
                }
                const minOrder = Number(couponRow.min_order_value) || 0;
                const orderSubtotal = Number(subtotal) || 0;
                if (orderSubtotal < minOrder) {
                  res.end(JSON.stringify({
                    success: true,
                    valid: false,
                    message: `Minimum order value of ₹${minOrder.toLocaleString('en-IN')} required.`,
                    discountAmount: 0,
                  }));
                  return;
                }
                const maxRedemptions = Number(couponRow.max_redemptions) || 0;
                const redemptionCount = Number(couponRow.redemption_count ?? couponRow.current_redemptions) || 0;
                if (maxRedemptions > 0 && redemptionCount >= maxRedemptions) {
                  res.end(JSON.stringify({ success: true, valid: false, message: 'This coupon has reached its maximum redemptions limit.', discountAmount: 0 }));
                  return;
                }
                const maxPerCust = Number(couponRow.max_per_customer) || 1;
                if (customerEmail && maxPerCust > 0) {
                  const { count: custCount } = await supabase
                    .from('coupon_redemptions')
                    .select('id', { count: 'exact', head: true })
                    .eq('coupon_id', couponRow.id)
                    .eq('customer_email', String(customerEmail).trim().toLowerCase());
                  if ((custCount || 0) >= maxPerCust) {
                    res.end(JSON.stringify({
                      success: true,
                      valid: false,
                      message: 'You have already reached the redemption limit for this promotion.',
                      discountAmount: 0,
                    }));
                    return;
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
                res.end(JSON.stringify({
                  success: true,
                  valid: true,
                  message: `Coupon "${couponRow.code}" applied successfully! You saved ₹${discountAmount.toLocaleString('en-IN')}`,
                  discountAmount,
                  coupon: couponRow,
                }));
                return;
              }

              if (action === 'save_coupon') {
                const { coupon } = data;
                const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
                const couponPayload: Record<string, any> = {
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
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ success: true, coupon: savedCoupon }));
                return;
              }

              if (action === 'redeem_coupon') {
                const { couponId, orderId, customerEmail, discountApplied } = data;
                const { data: rpcRes, error: rpcErr } = await supabase.rpc('redeem_coupon_atomic', {
                  p_coupon_id: couponId,
                  p_order_id: orderId,
                  p_customer_email: String(customerEmail || '').toLowerCase(),
                  p_discount_applied: Number(discountApplied) || 0,
                });
                res.setHeader('Content-Type', 'application/json');
                if (rpcErr) {
                  res.statusCode = 503;
                  res.end(JSON.stringify({ success: false, message: 'Coupon redemption service is temporarily unavailable.' }));
                  return;
                }
                if (!rpcRes || rpcRes.success === false) {
                  res.statusCode = 409;
                  res.end(JSON.stringify({ success: false, message: rpcRes?.message || 'Redemption rejected.' }));
                  return;
                }
                res.end(JSON.stringify({ success: true, redemptionCount: rpcRes.redemptionCount, idempotent: Boolean(rpcRes.idempotent) }));
                return;
              }

              if (action === 'release_coupon') {
                const { orderId } = data;
                const { data: relRes, error: relErr } = await supabase.rpc('release_coupon_redemption_atomic', {
                  p_order_id: orderId,
                });
                res.setHeader('Content-Type', 'application/json');
                if (relErr) {
                  res.statusCode = 503;
                  res.end(JSON.stringify({ success: false, message: relErr.message }));
                  return;
                }
                res.end(JSON.stringify({ success: true, releasedCount: relRes?.releasedCount || 0 }));
                return;
              }

              if (action === 'get_campaign') {
                const pub = supabase.storage.from('product-images').getPublicUrl('festive-campaign-config.json').data.publicUrl;
                const resp = await fetch(`${pub}?t=${Date.now()}`);
                res.setHeader('Content-Type', 'application/json');
                if (resp.ok) {
                  const campaign = await resp.json();
                  res.end(JSON.stringify({ success: true, campaign }));
                } else {
                  res.end(JSON.stringify({ success: true, campaign: null }));
                }
                return;
              }

              if (action === 'save_campaign') {
                const { campaign } = data;
                const buffer = Buffer.from(JSON.stringify(campaign, null, 2));
                const { error } = await supabase.storage.from('product-images').upload('festive-campaign-config.json', buffer, {
                  contentType: 'application/json',
                  upsert: true,
                });
                if (error) throw new Error(error.message);
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ success: true }));
                return;
              }

              if (action === 'delete_coupon') {
                const { couponId, code } = data;
                const query = supabase.from('coupons').delete();
                const { error } = couponId ? await query.eq('id', couponId) : await query.eq('code', String(code).toUpperCase());
                if (error) throw new Error(error.message);
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ success: true }));
                return;
              }

              res.statusCode = 400;
              res.end(JSON.stringify({ success: false, message: 'Invalid action' }));
            } catch (e: any) {
              res.statusCode = 500;
              res.end(JSON.stringify({ success: false, message: e.message }));
            }
          });
          return;
        }

        if (req.url === '/api/sync-home-media') {
          if (req.method === 'GET') {
            try {
              const { createClient } = await import('@supabase/supabase-js');
              const supabase = createClient(supabaseUrl, serviceKey);
              const pub = supabase.storage.from('product-images').getPublicUrl('home-media-config.json').data.publicUrl;
              const resp = await fetch(pub);
              if (resp.ok) {
                const json = await resp.json();
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ success: true, data: json }));
                return;
              }
              res.statusCode = 404;
              res.end(JSON.stringify({ success: false, message: 'No custom config found' }));
            } catch (e: any) {
              res.statusCode = 500;
              res.end(JSON.stringify({ success: false, message: e.message }));
            }
            return;
          }

          if (req.method === 'POST') {
            let body = '';
            req.on('data', (chunk: any) => { body += chunk; });
            req.on('end', async () => {
              try {
                const { createClient } = await import('@supabase/supabase-js');
                const supabase = createClient(supabaseUrl, serviceKey);
                const { items } = JSON.parse(body);
                const buffer = Buffer.from(JSON.stringify(items, null, 2));
                const { error } = await supabase.storage.from('product-images').upload('home-media-config.json', buffer, {
                  contentType: 'application/json',
                  upsert: true,
                });
                if (error) {
                  res.statusCode = 500;
                  res.end(JSON.stringify({ success: false, message: error.message }));
                  return;
                }
                const pub = supabase.storage.from('product-images').getPublicUrl('home-media-config.json').data.publicUrl;
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ success: true, publicUrl: pub }));
              } catch (e: any) {
                res.statusCode = 500;
                res.end(JSON.stringify({ success: false, message: e.message }));
              }
            });
            return;
          }
        }

        next();
      });
    },
  };

  return {
    plugins: [react(), supabaseDevMiddleware],
    envPrefix: ['VITE_', 'NEXT_PUBLIC_'],
    build: {
      sourcemap: true,
      chunkSizeWarningLimit: 600,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules')) {
              if (id.includes('lucide-react')) {
                return 'vendor-icons';
              }
              if (id.includes('@supabase')) {
                return 'vendor-supabase';
              }
              if (id.includes('jspdf') || id.includes('html2canvas') || id.includes('dompurify')) {
                return 'vendor-pdf';
              }
            }
          },
        },
      },
    },
    server: {
      proxy: {
        '/api/resend': {
          target: 'https://api.resend.com',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api\/resend/, ''),
          headers: {
            Authorization: `Bearer ${resendApiKey}`,
          },
        },
      },
    },
  };
});
