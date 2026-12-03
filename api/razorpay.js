import crypto from 'crypto';
import { createClient } from '@supabase/supabase-js';
import { verifyAdminUser } from './_auth.js';
import { verifyOrderAccessToken } from './_orderAuth.js';

const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;

function getRazorpayCredentials() {
  const keyId = process.env.RAZORPAY_KEY_ID || process.env.VITE_RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET || process.env.RAZORPAY_SECRET;
  return { keyId, keySecret };
}

function timingSafeCompareHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
}

async function restoreOrderStockIdempotent(supabase, orderId, reason) {
  // Check if stock was already restored for this order
  const { data: existingRestock } = await supabase
    .from('inventory_movements')
    .select('id')
    .eq('reference_id', orderId)
    .eq('movement_type', 'order_restock')
    .limit(1);

  if (existingRestock && existingRestock.length > 0) {
    return { restocked: false, alreadyRestocked: true };
  }

  // Only restock if an initial deduction exists for this order
  const { data: orderItems } = await supabase
    .from('order_items')
    .select('product_variant_id, product_id_snapshot, quantity, sku_snapshot')
    .eq('order_id', orderId);

  if (!orderItems || orderItems.length === 0) {
    return { restocked: false, reason: 'No order_items found' };
  }

  let restoredCount = 0;
  for (const item of orderItems) {
    const qty = Number(item.quantity) || 0;
    if (qty <= 0) continue;

    let variantId = null;
    if (item.product_variant_id) {
      const { data: vById } = await supabase
        .from('product_variants')
        .select('id')
        .eq('id', item.product_variant_id)
        .eq('product_id', item.product_id_snapshot)
        .limit(1)
        .maybeSingle();
      if (vById?.id) variantId = vById.id;
    }
    if (!variantId && item.sku_snapshot && item.product_id_snapshot) {
      const { data: vBySku } = await supabase
        .from('product_variants')
        .select('id')
        .eq('product_id', item.product_id_snapshot)
        .eq('sku', item.sku_snapshot)
        .limit(1)
        .maybeSingle();
      if (vBySku?.id) variantId = vBySku.id;
    }
    if (!variantId && item.product_id_snapshot) {
      const { data: vByProd } = await supabase
        .from('product_variants')
        .select('id')
        .eq('product_id', item.product_id_snapshot)
        .limit(1)
        .maybeSingle();
      if (vByProd?.id) variantId = vByProd.id;
    }

    if (!variantId) continue;

    const { error: rpcErr } = await supabase.rpc('adjust_inventory_atomic', {
      p_variant_id: variantId,
      p_delta: qty,
      p_movement_type: 'order_restock',
      p_reference_id: orderId,
      p_notes: `Auto-restocked after payment failure/cancellation (${reason || 'Payment incomplete'})`,
    });

    if (rpcErr) {
      const { data: inv } = await supabase
        .from('inventory_items')
        .select('id, quantity_on_hand')
        .eq('variant_id', variantId)
        .maybeSingle();
      if (inv) {
        const nextQty = (Number(inv.quantity_on_hand) || 0) + qty;
        await supabase
          .from('inventory_items')
          .update({ quantity_on_hand: nextQty, updated_at: new Date().toISOString() })
          .eq('id', inv.id);
        await supabase.from('inventory_movements').insert([{
          inventory_item_id: inv.id,
          movement_type: 'order_restock',
          quantity_change: qty,
          quantity_after: nextQty,
          reference_id: orderId,
          notes: `Auto-restocked after payment failure/cancellation (${reason || 'Payment incomplete'})`,
        }]);
      }
    }
    restoredCount += 1;
  }

  return { restocked: restoredCount > 0, restoredCount };
}

/**
 * Mark an order as captured and record its payment_transactions row idempotently.
 * Shared between verify_payment callback and Razorpay webhook handler.
 */
async function markOrderCapturedIdempotent(
  supabase,
  dbOrder,
  razorpayOrderId,
  razorpayPaymentId,
  razorpaySignature,
  payData,
  source = 'verify_payment'
) {
  if (dbOrder.payment_status === 'captured') {
    return { alreadyCaptured: true };
  }

  const { error: updErr } = await supabase
    .from('orders')
    .update({
      payment_status: 'captured',
      fulfilment_status: 'processing',
      razorpay_order_id: razorpayOrderId,
      razorpay_payment_id: razorpayPaymentId,
      ...(razorpaySignature ? { razorpay_signature: razorpaySignature } : {}),
      updated_at: new Date().toISOString(),
    })
    .eq('id', dbOrder.id);

  if (updErr) {
    throw new Error(`Failed to mark order captured: ${updErr.message}`);
  }

  const { error: txErr } = await supabase.from('payment_transactions').insert([{
    order_id: dbOrder.id,
    gateway: 'razorpay',
    gateway_order_id: razorpayOrderId,
    gateway_payment_id: razorpayPaymentId,
    amount: Number(payData.amount) / 100,
    currency: payData.currency || 'INR',
    status: 'success',
    raw_payload: {
      source,
      razorpay_order_id: razorpayOrderId,
      razorpay_payment_id: razorpayPaymentId,
      gateway_status: payData.status,
      verified_at: new Date().toISOString(),
    },
  }]);

  if (txErr) {
    throw new Error(`Failed to log payment transaction: ${txErr.message}`);
  }

  return { alreadyCaptured: false };
}

/**
 * Mark a failed payment, restock reserved inventory, and release coupons idempotently.
 */
async function markOrderFailedAndRelease(supabase, orderId, errorCode, errorDescription) {
  const { error: txErr } = await supabase.from('payment_transactions').insert([{
    order_id: orderId,
    gateway: 'razorpay',
    amount: 0,
    currency: 'INR',
    status: 'failed',
    error_code: errorCode || 'PAYMENT_FAILED',
    error_description: errorDescription || 'Transaction aborted or rejected',
    raw_payload: { errorCode, errorDescription, failed_at: new Date().toISOString() },
  }]);
  if (txErr) {
    console.warn('[RazorpayAPI] Failed payment transaction log warning:', txErr.message);
  }

  const { data: failRpc, error: failRpcErr } = await supabase.rpc('fail_payment_and_release_atomic', {
    p_order_id: orderId,
    p_reason: errorDescription || errorCode || 'Transaction aborted or rejected',
  });

  if (!failRpcErr && failRpc) {
    if (failRpc.success === false) {
      return { conflict: true, status: failRpc.status || 409, message: failRpc.message };
    }
    return {
      restocked: Boolean(failRpc.restocked),
      alreadyRestocked: Boolean(failRpc.alreadyRestocked),
      couponReleased: (failRpc.couponsReleased || 0) > 0,
    };
  }

  const note = errorDescription ? `Payment Failed: ${errorDescription}` : 'Payment Failed';
  const { error: updOrdErr } = await supabase
    .from('orders')
    .update({
      payment_status: 'failed',
      fulfilment_status: 'unfulfilled',
      admin_notes: note,
      updated_at: new Date().toISOString(),
    })
    .eq('id', orderId);
  if (updOrdErr) throw new Error(`Order failure status update failed: ${updOrdErr.message}`);

  const restockResult = await restoreOrderStockIdempotent(supabase, orderId, errorDescription || errorCode);
  const { data: couponRel, error: relErr } = await supabase
    .rpc('release_coupon_redemption_atomic', { p_order_id: orderId });
  if (relErr) {
    throw new Error(`Coupon release failed after payment failure: ${relErr.message}`);
  }
  return {
    ...restockResult,
    couponReleased: Boolean(couponRel?.releasedCount),
  };
}

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, message: 'Method Not Allowed' });
  }
  if (!supabaseUrl || !serviceKey) {
    return res.status(500).json({ success: false, message: 'Server Supabase configuration is missing.' });
  }

  const supabase = createClient(supabaseUrl, serviceKey);

  // Razorpay Webhook path (handles closed tabs / interrupted UPI callbacks reliably)
  const webhookSignature = req.headers['x-razorpay-signature'];
  if (webhookSignature) {
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
    if (!webhookSecret) {
      return res.status(500).json({ success: false, message: 'RAZORPAY_WEBHOOK_SECRET is not configured.' });
    }
    const rawBody = typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {});
    const expectedWebhookSig = crypto
      .createHmac('sha256', webhookSecret)
      .update(rawBody)
      .digest('hex');
    if (!timingSafeCompareHex(expectedWebhookSig, String(webhookSignature))) {
      return res.status(401).json({ success: false, message: 'Invalid Razorpay webhook signature.' });
    }

    try {
      const eventPayload = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
      const eventType = eventPayload.event;
      const payEntity = eventPayload?.payload?.payment?.entity;
      const ordEntity = eventPayload?.payload?.order?.entity;
      const rzpOrderId = payEntity?.order_id || ordEntity?.id;
      const internalOrderId = payEntity?.notes?.internal_order_id || ordEntity?.notes?.internal_order_id;

      let dbOrder = null;
      if (rzpOrderId) {
        const { data } = await supabase
          .from('orders')
          .select('id, total_amount, payment_status, razorpay_order_id')
          .eq('razorpay_order_id', rzpOrderId)
          .maybeSingle();
        dbOrder = data;
      }
      if (!dbOrder && internalOrderId) {
        const { data } = await supabase
          .from('orders')
          .select('id, total_amount, payment_status, razorpay_order_id')
          .eq('id', internalOrderId)
          .maybeSingle();
        dbOrder = data;
      }
      if (!dbOrder) {
        return res.status(200).json({ success: true, ignored: true, reason: 'Order not found' });
      }

      if (eventType === 'payment.captured' || eventType === 'order.paid') {
        if (!payEntity || payEntity.status !== 'captured') {
          return res.status(200).json({ success: true, ignored: true });
        }
        const expectedPaise = Math.round(Number(dbOrder.total_amount) * 100);
        if (Number(payEntity.amount) !== expectedPaise) {
          return res.status(400).json({ success: false, message: 'Webhook amount mismatch.' });
        }
        await markOrderCapturedIdempotent(
          supabase,
          dbOrder,
          rzpOrderId || dbOrder.razorpay_order_id,
          payEntity.id,
          null,
          payEntity,
          `webhook:${eventType}`
        );
        return res.status(200).json({ success: true, handled: eventType });
      }

      if (eventType === 'payment.failed') {
        if (dbOrder.payment_status === 'captured') {
          return res.status(200).json({ success: true, ignored: true, reason: 'Already captured' });
        }
        await markOrderFailedAndRelease(
          supabase,
          dbOrder.id,
          payEntity?.error_code || 'WEBHOOK_PAYMENT_FAILED',
          payEntity?.error_description || 'Payment failed via Razorpay webhook'
        );
        return res.status(200).json({ success: true, handled: eventType });
      }

      return res.status(200).json({ success: true, ignored: true, event: eventType });
    } catch (whErr) {
      return res.status(500).json({ success: false, message: whErr?.message || 'Webhook processing failed.' });
    }
  }

  const { action } = req.body || {};

  try {
    if (action === 'create_razorpay_order') {
      const { orderId, orderToken } = req.body || {};
      if (!orderId) {
        return res.status(400).json({ success: false, message: 'orderId is required.' });
      }

      const { keyId, keySecret } = getRazorpayCredentials();
      if (!keyId || !keySecret) {
        return res.status(500).json({ success: false, message: 'Razorpay server credentials are not configured.' });
      }

      // Require authoritative order row from DB + order ownership proof
      const { data: dbOrder, error: ordLookupErr } = await supabase
        .from('orders')
        .select('id, customer_email, total_amount, payment_status')
        .eq('id', orderId)
        .maybeSingle();

      if (ordLookupErr) {
        return res.status(500).json({ success: false, message: `Order lookup failed: ${ordLookupErr.message}` });
      }
      if (!dbOrder) {
        return res.status(404).json({ success: false, message: 'Order not found in database. Please retry checkout.' });
      }
      const adminUser = await verifyAdminUser(req, supabase);
      if (!adminUser && !verifyOrderAccessToken(orderId, dbOrder.customer_email, orderToken)) {
        return res.status(403).json({ success: false, message: 'Order ownership verification failed.' });
      }
      if (dbOrder.payment_status === 'captured') {
        return res.status(409).json({ success: false, message: 'Order is already paid.' });
      }

      const authoritativeRupees = Number(dbOrder.total_amount) || 0;
      const amountPaise = Math.round(authoritativeRupees * 100);
      if (amountPaise <= 0) {
        return res.status(400).json({ success: false, message: 'Invalid order amount.' });
      }

      const authHeader = 'Basic ' + Buffer.from(`${keyId}:${keySecret}`).toString('base64');
      const rzpResp = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: authHeader,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: amountPaise,
          currency: 'INR',
          receipt: String(orderId).slice(0, 40),
          notes: { internal_order_id: orderId },
        }),
      });

      const rzpJson = await rzpResp.json();
      if (!rzpResp.ok || !rzpJson?.id) {
        return res.status(502).json({
          success: false,
          message: rzpJson?.error?.description || 'Failed to create Razorpay order.',
        });
      }

      const { error: rzpSaveErr } = await supabase
        .from('orders')
        .update({ razorpay_order_id: rzpJson.id, updated_at: new Date().toISOString() })
        .eq('id', orderId);
      if (rzpSaveErr) {
        return res.status(500).json({ success: false, message: `Failed to persist Razorpay order ID: ${rzpSaveErr.message}` });
      }

      return res.status(200).json({
        success: true,
        razorpayOrderId: rzpJson.id,
        amount: rzpJson.amount,
        currency: rzpJson.currency,
      });
    }

    if (action === 'verify_payment') {
      const { orderId, razorpayOrderId, razorpayPaymentId, razorpaySignature } = req.body || {};
      if (!orderId || !razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
        return res.status(400).json({ success: false, message: 'Missing Razorpay verification fields.' });
      }

      const { keyId, keySecret } = getRazorpayCredentials();
      if (!keyId || !keySecret) {
        return res.status(500).json({ success: false, message: 'Razorpay server secret is not configured.' });
      }

      // 1. Verify HMAC-SHA256 signature on the server
      const expectedSignature = crypto
        .createHmac('sha256', keySecret)
        .update(`${razorpayOrderId}|${razorpayPaymentId}`)
        .digest('hex');

      if (!timingSafeCompareHex(expectedSignature, razorpaySignature)) {
        return res.status(400).json({ success: false, message: 'Cryptographic signature verification failed.' });
      }

      // 2. Independently fetch payment from Razorpay API to verify amount & status
      const authHeader = 'Basic ' + Buffer.from(`${keyId}:${keySecret}`).toString('base64');
      const payResp = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(razorpayPaymentId)}`, {
        headers: { Authorization: authHeader },
      });
      const payData = await payResp.json();
      if (!payResp.ok || !payData?.id) {
        return res.status(502).json({ success: false, message: 'Could not verify payment with Razorpay gateway.' });
      }

      if (payData.status !== 'captured') {
        return res.status(400).json({ success: false, message: `Payment not captured yet (status: ${payData.status}).` });
      }
      if (payData.order_id && payData.order_id !== razorpayOrderId) {
        return res.status(400).json({ success: false, message: 'Razorpay order ID mismatch.' });
      }

      // 3. Compare Razorpay payment amount & bound Razorpay order ID against authoritative order in DB
      const { data: dbOrder, error: dbOrderErr } = await supabase
        .from('orders')
        .select('id, total_amount, payment_status, razorpay_order_id')
        .eq('id', orderId)
        .maybeSingle();

      if (dbOrderErr) {
        return res.status(500).json({ success: false, message: `Order lookup failed: ${dbOrderErr.message}` });
      }
      if (!dbOrder) {
        return res.status(404).json({ success: false, message: 'Order not found in database.' });
      }
      if (!dbOrder.razorpay_order_id || dbOrder.razorpay_order_id !== razorpayOrderId) {
        return res.status(400).json({ success: false, message: 'Order does not have a matching bound Razorpay order ID.' });
      }

      const expectedPaise = Math.round(Number(dbOrder.total_amount) * 100);
      if (Number(payData.amount) !== expectedPaise) {
        return res.status(400).json({
          success: false,
          message: `Payment amount mismatch: expected ₹${dbOrder.total_amount}, gateway received ₹${Number(payData.amount) / 100}.`,
        });
      }

      await markOrderCapturedIdempotent(
        supabase,
        dbOrder,
        razorpayOrderId,
        razorpayPaymentId,
        razorpaySignature,
        payData,
        'verify_payment'
      );

      return res.status(200).json({
        success: true,
        verifiedAmount: Number(payData.amount) / 100,
        paymentStatus: payData.status,
      });
    }

    if (action === 'fail_payment') {
      const { orderId, orderToken, errorCode, errorDescription } = req.body || {};
      if (!orderId) {
        return res.status(400).json({ success: false, message: 'orderId is required.' });
      }

      const { data: dbOrder, error: dbOrderErr } = await supabase
        .from('orders')
        .select('id, customer_email, total_amount, payment_status')
        .eq('id', orderId)
        .maybeSingle();

      if (dbOrderErr) {
        return res.status(500).json({ success: false, message: `Order lookup failed: ${dbOrderErr.message}` });
      }
      if (!dbOrder) {
        return res.status(404).json({ success: false, message: 'Order not found in database.' });
      }
      const adminUser = await verifyAdminUser(req, supabase);
      if (!adminUser && !verifyOrderAccessToken(orderId, dbOrder.customer_email, orderToken)) {
        return res.status(403).json({ success: false, message: 'Order ownership verification failed.' });
      }
      if (dbOrder.payment_status === 'captured') {
        return res.status(409).json({ success: false, message: 'Cannot fail an already captured order.' });
      }

      const failRes = await markOrderFailedAndRelease(supabase, orderId, errorCode, errorDescription);
      if (failRes.conflict) {
        return res.status(failRes.status).json({ success: false, message: failRes.message });
      }
      return res.status(200).json({ success: true, ...failRes });
    }

    return res.status(400).json({ success: false, message: `Unknown action: ${action}` });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
}
