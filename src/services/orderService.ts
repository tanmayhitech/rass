import { broadcastOrderChange } from './realtimeSync';
import { 
  Order, 
  CartItem, 
  OrderItemSnapshot, 
  PaymentStatus, 
  FulfilmentStatus 
} from '../types';
import { storeService } from './storeService';
import { couponService } from './couponService';
import { PRODUCTS } from '../data/products';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { emailService, EmailSendResult } from './emailService';
import { authService } from './authService';
import { computeCartSummary, resolveProductVariant } from '../utils/cartPricing';

const STORAGE_KEYS = {
  ORDERS: 'rass_orders',
  PENDING_SYNC: 'rass_pending_sync_orders',
  CUSTOMER_BOOKMARKS: 'rass_customer_orders',
};

export interface CustomerOrderBookmark {
  orderId: string;
  orderToken?: string;
  email: string;
  customerName: string;
  total: number;
  date: string;
  status: string;
  paymentStatus: string;
  itemCount: number;
}

const LEGACY_SEEDED_ORDER_IDS = new Set([
  'RASS-ORD-841920',
  'RASS-ORD-519283',
  'RASS-ORD-291048',
]);

export interface CreateOrderParams {
  customerName: string;
  email: string;
  phone: string;
  shippingAddress: string;
  city: string;
  state: string;
  pincode: string;
  country?: string;
  items: CartItem[];
  subtotal: number;
  discount: number;
  shippingFee: number;
  tax?: number;
  total: number;
  paymentMethod: string;
  paymentStatus?: PaymentStatus;
  appliedCoupon?: string;
  isAdminManualOrder?: boolean;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  razorpaySignature?: string;
}

type OrderChangeListener = () => void;

class OrderService {
  private orders: Order[] = [];
  private listeners: Set<OrderChangeListener> = new Set();
  private orderTokens: Map<string, string> = new Map();

  public getOrderToken(orderId: string): string | undefined {
    const inMem = this.orderTokens.get(orderId);
    if (inMem) return inMem;
    if (typeof window !== 'undefined') {
      try {
        const rawSession = window.sessionStorage?.getItem('rass_order_tokens');
        if (rawSession) {
          const parsed = JSON.parse(rawSession);
          if (parsed && typeof parsed[orderId] === 'string') {
            this.orderTokens.set(orderId, parsed[orderId]);
            return parsed[orderId];
          }
        }
        const rawLocal = window.localStorage?.getItem(STORAGE_KEYS.CUSTOMER_BOOKMARKS);
        if (rawLocal) {
          const list = JSON.parse(rawLocal);
          if (Array.isArray(list)) {
            const found = list.find((b) => b?.orderId === orderId && typeof b?.orderToken === 'string');
            if (found?.orderToken) {
              this.orderTokens.set(orderId, found.orderToken);
              return found.orderToken;
            }
          }
        }
      } catch {
        // ignore storage error
      }
    }
    return undefined;
  }

  private setOrderToken(orderId: string, token: string) {
    this.orderTokens.set(orderId, token);
    if (typeof window !== 'undefined' && window.sessionStorage) {
      try {
        const raw = window.sessionStorage.getItem('rass_order_tokens');
        const parsed = raw ? JSON.parse(raw) : {};
        parsed[orderId] = token;
        window.sessionStorage.setItem('rass_order_tokens', JSON.stringify(parsed));
      } catch {
        // ignore storage error
      }
    }
  }

  public getCustomerOrderBookmarks(): CustomerOrderBookmark[] {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    try {
      const raw = window.localStorage.getItem(STORAGE_KEYS.CUSTOMER_BOOKMARKS);
      const parsed = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(parsed)) return [];
      return parsed.filter((b) => b?.orderId && !LEGACY_SEEDED_ORDER_IDS.has(b.orderId));
    } catch {
      return [];
    }
  }

  public saveCustomerOrderBookmark(order: Order, token?: string): void {
    if (typeof window === 'undefined' || !window.localStorage || !order?.id) return;
    try {
      const resolvedToken = token || this.getOrderToken(order.id);
      const itemCount =
        order.itemSnapshots?.reduce((s, i) => s + (i.quantity || 1), 0) ||
        order.items?.reduce((s, i) => s + (i.quantity || 1), 0) ||
        1;
      const existing = this.getCustomerOrderBookmarks();
      const idx = existing.findIndex((b) => b.orderId === order.id);
      const entry: CustomerOrderBookmark = {
        orderId: order.id,
        orderToken: resolvedToken || (idx >= 0 ? existing[idx].orderToken : undefined),
        email: order.email || '',
        customerName: order.customerName || 'Valued Patron',
        total: order.total,
        date: order.date || '',
        status: order.status || 'Processing',
        paymentStatus: order.paymentStatus || 'pending',
        itemCount,
      };
      const next = [entry, ...existing.filter((b) => b.orderId !== order.id)].slice(0, 15);
      window.localStorage.setItem(STORAGE_KEYS.CUSTOMER_BOOKMARKS, JSON.stringify(next));
    } catch {
      // ignore storage error
    }
  }

  public async trackOrder(orderId: string, verification: string): Promise<{
    success: boolean;
    order?: Partial<Order> & {
      id: string;
      customerName: string;
      city: string;
      state: string;
      total: number;
      date: string;
      status: string;
      paymentStatus: PaymentStatus;
      fulfilmentStatus: FulfilmentStatus;
      itemSnapshots: OrderItemSnapshot[];
    };
    message?: string;
  }> {
    const cleanId = orderId.trim().toUpperCase();
    const cleanVer = verification.trim();
    if (!cleanId || !cleanVer) {
      return { success: false, message: 'Enter both your Order ID and Email, Phone, or Token.' };
    }
    const resp = await fetch('/api/catalog', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'track_order',
        orderId: cleanId,
        verification: cleanVer,
      }),
    });
    const json = await resp.json().catch(() => null);
    if (!resp.ok || !json?.success || !json?.order) {
      return {
        success: false,
        message: json?.message || `Unable to locate order #${cleanId}.`,
      };
    }
    return { success: true, order: json.order };
  }

  public subscribe(listener: OrderChangeListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public notifyListeners() {
    for (const listener of this.listeners) {
      try {
        listener();
      } catch (e) {
        console.error('[OrderService] Listener error:', e);
      }
    }
  }


  constructor() {
    this.loadOrders();
  }

  private loadOrders() {
    try {
      const stored = localStorage.getItem(STORAGE_KEYS.ORDERS);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) {
          // Strip legacy seeded demo orders so real store orders remain clean
          const cleaned = parsed.filter((o: Order) => o?.id && !LEGACY_SEEDED_ORDER_IDS.has(o.id));
          this.orders = cleaned.map((o: Order) => {
            const rawSnapshots = (o.itemSnapshots && o.itemSnapshots.length > 0)
              ? o.itemSnapshots
              : (Array.isArray(o.items) ? o.items.map((i, idx) => ({
                  id: `snap-${o.id}-${idx}`,
                  productId: i?.product?.id || 'prod',
                  productTitle: i?.product?.name || 'Jewellery Design',
                  variantName: i?.selectedSize || 'Standard',
                  sku: i?.product?.sku || `RASS-SKU-${idx}`,
                  imageUrl: i?.product?.cleanImage || i?.product?.image || '/images/clean_cat_necklaces.png',
                  unitPrice: i?.product?.price || 0,
                  quantity: i?.quantity || 1,
                  lineSubtotal: (i?.product?.price || 0) * (i?.quantity || 1),
                })) : []);

            return {
              ...o,
              items: Array.isArray(o.items) ? o.items : [],
              itemSnapshots: rawSnapshots,
              paymentStatus: o.paymentStatus || 'captured',
              fulfilmentStatus: o.fulfilmentStatus || (o.status === 'Delivered' ? 'delivered' : o.status === 'Shipped' ? 'shipped' : o.status === 'Cancelled' ? 'cancelled' : 'processing'),
              orderTime: o.orderTime || (o.createdAt ? new Date(o.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }) : '02:30 PM'),
            };
          });
          this.saveOrders();
          return;
        }
      }
      this.orders = [];
    } catch (e) {
      this.orders = [];
    }
  }

  private saveOrders() {
    try {
      localStorage.setItem(STORAGE_KEYS.ORDERS, JSON.stringify(this.orders));
    } catch (e) {
      console.error('Error saving orders:', e);
    }
  }

  public getOrders(filters?: {
    status?: string;
    paymentStatus?: string;
    fulfilmentStatus?: string;
    search?: string;
    startDate?: string;
    endDate?: string;
  }): Order[] {
    let result = [...this.orders];

    if (!filters) return result;

    if (filters.status && filters.status !== 'all') {
      result = result.filter((o) => o.status === filters.status);
    }

    if (filters.paymentStatus && filters.paymentStatus !== 'all') {
      result = result.filter((o) => o.paymentStatus === filters.paymentStatus);
    }

    if (filters.fulfilmentStatus && filters.fulfilmentStatus !== 'all') {
      result = result.filter((o) => o.fulfilmentStatus === filters.fulfilmentStatus);
    }

    if (filters.search && filters.search.trim()) {
      const q = filters.search.trim().toLowerCase();
      result = result.filter((o) =>
        o.id.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.email.toLowerCase().includes(q) ||
        o.phone.toLowerCase().includes(q) ||
        (o.awbNumber && o.awbNumber.toLowerCase().includes(q))
      );
    }

    if (filters.startDate) {
      const start = new Date(filters.startDate).getTime();
      result = result.filter((o) => new Date(o.createdAt || o.date).getTime() >= start);
    }

    if (filters.endDate) {
      const end = new Date(filters.endDate).getTime() + 86400000; // inclusive
      result = result.filter((o) => new Date(o.createdAt || o.date).getTime() <= end);
    }

    return result;
  }

  public getOrderById(orderId: string): Order | undefined {
    return this.orders.find((o) => o.id === orderId);
  }

  /**
   * Server-grade atomic order creation with authoritative pricing
   * 1. Validates quantities and checks for client price tampering
   * 2. Authoritatively looks up catalog prices and recomputes subtotals
   * 3. Validates coupons and calculates authoritative net totals
   * 4. Deducts variant inventory and writes to movement ledger
   * 5. Creates immutable snapshot of verified products, SKUs, and prices
   * 6. Persists verified order record locally and in PostgreSQL
   */
  public async createOrder(params: CreateOrderParams): Promise<Order> {
    if (!params.items || !Array.isArray(params.items) || params.items.length === 0) {
      throw new Error('Order creation aborted: cart cannot be empty.');
    }

    const uniqueTail = `${Date.now().toString(36).toUpperCase().slice(-3)}${Math.floor(10000 + Math.random() * 90000)}`;
    const orderId = `RASS-ORD-${uniqueTail}`;

    // 1. Authoritative Line-Item Verification & Anti-Price-Tampering Defense
    const verifiedItems: CartItem[] = [];
    const itemSnapshots: OrderItemSnapshot[] = params.items.map((item, idx) => {
      if (!item || !item.product || !item.product.id) {
        throw new Error(`Security Violation: Malformed cart item at position ${idx}.`);
      }

      const requestedQty = Number(item.quantity);
      if (!Number.isInteger(requestedQty) || requestedQty <= 0) {
        throw new Error(
          `Security Violation: Invalid item quantity (${item.quantity}) for product "${item.product.id}". Must be positive integer.`
        );
      }

      // Authoritative catalog product resolution
      const canonical = storeService.getProductById(item.product.id) || PRODUCTS.find((p) => p.id === item.product.id);
      if (!canonical) {
        throw new Error(`Security Violation: Product "${item.product.id}" does not exist in authoritative catalog.`);
      }

      const canonicalVariants = canonical.variants && canonical.variants.length > 0
        ? canonical.variants
        : storeService.getVariants(canonical.id);
      const activeCanonicalVariants = canonicalVariants.filter((v) => v.isActive !== false);
      const resolvedVariant = item.variantId
        ? activeCanonicalVariants.find((v) => v.id === item.variantId)
        : resolveProductVariant({ ...canonical, variants: activeCanonicalVariants });

      if (item.variantId && !resolvedVariant) {
        throw new Error(
          `Selected option for "${canonical.name}" is no longer available. Please re-select it before checking out.`
        );
      }

      const authoritativeUnitPrice =
        resolvedVariant && typeof resolvedVariant.priceOverride === 'number' && resolvedVariant.priceOverride >= 0
          ? resolvedVariant.priceOverride
          : (storeService.getProductById(item.product.id)?.price ?? canonical.price);

      // Detect and log hostile price manipulation
      if (typeof item.product.price === 'number' && item.product.price !== authoritativeUnitPrice) {
        console.warn(
          `[SECURITY ENFORCEMENT - ADV-03] Client-side price tampering intercepted for product "${canonical.id}" (${canonical.name})!\n` +
          `  -> Client supplied price: ₹${item.product.price}\n` +
          `  -> Authoritative catalog price: ₹${authoritativeUnitPrice}\n` +
          `  -> Enforcing authoritative catalog pricing.`
        );
      }

      const lineSubtotal = authoritativeUnitPrice * requestedQty;

      verifiedItems.push({
        ...item,
        variantId: resolvedVariant?.id || item.variantId,
        selectedSize: resolvedVariant?.variantName && resolvedVariant.variantName !== 'Standard'
          ? resolvedVariant.variantName
          : item.selectedSize,
        quantity: requestedQty,
        product: {
          ...canonical,
          price: authoritativeUnitPrice,
        },
      });

      return {
        id: `snap-${orderId}-${idx + 1}`,
        productId: canonical.id,
        variantId: resolvedVariant?.id || item.variantId,
        productTitle: canonical.name,
        variantName: resolvedVariant?.variantName || item.selectedSize || 'Standard',
        sku: resolvedVariant?.sku || canonical.sku || `RASS-SKU-${canonical.id.toUpperCase()}`,
        imageUrl: canonical.cleanImage || canonical.image,
        unitPrice: authoritativeUnitPrice,
        quantity: requestedQty,
        lineSubtotal,
      };
    });

    // 2. Authoritative Subtotal Calculation (Sum of authoritative line subtotals)
    const verifiedSubtotal = itemSnapshots.reduce((sum, snap) => sum + snap.lineSubtotal, 0);

    // 3. Authoritative Discount & Commercial Terms Calculation
    let verifiedDiscount = 0;
    let verifiedCouponCode: string | undefined = undefined;
    let verifiedShippingFee = 0;
    const isVerifiedAdminManual = Boolean(params.isAdminManualOrder && authService.isAuthenticated());

    if (isVerifiedAdminManual) {
      verifiedDiscount = Math.min(verifiedSubtotal, Math.max(0, Math.round(Number(params.discount) || 0)));
      verifiedCouponCode = verifiedDiscount > 0 ? 'CONCIERGE-PRIVILEGE' : undefined;
      verifiedShippingFee =
        typeof params.shippingFee === 'number' && params.shippingFee >= 0
          ? Math.round(params.shippingFee)
          : (verifiedSubtotal >= 3999 ? 0 : 250);
    } else {
      if (params.appliedCoupon && params.appliedCoupon.trim()) {
        const code = params.appliedCoupon.trim();
        const existingCoupon = couponService.getCouponByCode(code);
        if (existingCoupon) {
          const couponValidation = couponService.validateCoupon({
            code,
            subtotal: verifiedSubtotal,
            customerEmail: params.email,
          });

          if (couponValidation.valid) {
            verifiedDiscount = couponValidation.discountAmount;
            verifiedCouponCode = existingCoupon.code;
          } else {
            console.warn(
              `[SECURITY ENFORCEMENT - ADV-07/08] Invalid or ineligible coupon "${params.appliedCoupon}" discarded: ${couponValidation.message}`
            );
            verifiedDiscount = 0;
            verifiedCouponCode = undefined;
          }
        } else {
          console.warn(
            `[SECURITY ENFORCEMENT] Unknown coupon "${params.appliedCoupon}" rejected rather than trusting client discount.`
          );
          verifiedDiscount = 0;
          verifiedCouponCode = undefined;
        }
      }

      const pricingSummary = computeCartSummary({
        items: verifiedItems,
        activeCoupon: verifiedCouponCode,
        couponDiscount: verifiedCouponCode ? verifiedDiscount : undefined,
        shippingOverride: params.shippingFee,
      });
      verifiedDiscount = pricingSummary.discount;
      verifiedShippingFee = pricingSummary.shippingFee;
    }

    // 5. Authoritative Net Total Calculation
    const verifiedTax = typeof params.tax === 'number' && params.tax >= 0 ? params.tax : 0;
    const verifiedTotal = Math.max(0, verifiedSubtotal - verifiedDiscount + verifiedShippingFee + verifiedTax);

    // Offline / non-browser stock deduction happens locally; online browser deducts atomically in server create_order
    const isBrowserOnline = typeof window !== 'undefined' && Boolean(window.location?.host);
    if (!isBrowserOnline) {
      for (const item of verifiedItems) {
        const variants = storeService.getVariants(item.product.id);
        const targetVariant =
          (item.variantId ? variants.find((v) => v.id === item.variantId) : undefined) ||
          variants.find((v) => v.isActive !== false) ||
          variants[0];
        if (targetVariant) {
          storeService.adjustStock({
            variantId: targetVariant.id,
            quantityChange: -item.quantity,
            movementType: 'order_deduction',
            referenceId: orderId,
            notes: `Sold via Order ${orderId} (${params.customerName})`,
            createdBy: 'system',
            skipCloud: true,
          });
        }
      }
    }

    const isCOD = params.paymentMethod.toLowerCase().includes('cod');
    const isExplicitPrepaid = params.paymentMethod.toLowerCase().includes('prepaid');
    const hasVerifiedPayment = Boolean(params.razorpaySignature && params.razorpayPaymentId);

    // Explicit payment status takes precedence; online orders default to pending unless verified
    let paymentStatus: PaymentStatus;
    if (params.paymentStatus) {
      paymentStatus = params.paymentStatus;
    } else if (isCOD) {
      paymentStatus = 'pending';
    } else if (hasVerifiedPayment || isExplicitPrepaid) {
      paymentStatus = 'captured';
    } else {
      paymentStatus = 'pending';
    }

    const fulfilmentStatus: FulfilmentStatus = (paymentStatus === 'captured' || isCOD) ? 'processing' : 'unfulfilled';
    const now = new Date();

    const newOrder: Order = {
      id: orderId,
      customerName: params.customerName,
      email: params.email,
      phone: params.phone,
      shippingAddress: params.shippingAddress,
      city: params.city,
      state: params.state,
      pincode: params.pincode,
      country: params.country || 'India',
      items: verifiedItems,
      itemSnapshots,
      subtotal: verifiedSubtotal,
      discount: verifiedDiscount,
      shippingFee: verifiedShippingFee,
      tax: verifiedTax,
      total: verifiedTotal,
      date: now.toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      }),
      orderTime: now.toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      }),
      status: 'Processing',
      paymentStatus,
      fulfilmentStatus,
      paymentMethod: params.paymentMethod,
      razorpayOrderId: params.razorpayOrderId || `order_sim_${Math.random().toString(36).slice(2, 9)}`,
      razorpayPaymentId: params.razorpayPaymentId || (hasVerifiedPayment ? undefined : undefined),
      razorpaySignature: params.razorpaySignature,
      appliedCoupon: verifiedCouponCode,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };

    this.orders.unshift(newOrder);
    this.saveOrders();

    // Only dispatch confirmation email if payment is captured or is COD (after cloud orderToken exists)
    const dispatchConfirmationAfterSync = paymentStatus === 'captured' || isCOD;

    const addPendingSync = (id: string) => {
      try {
        const raw = localStorage.getItem(STORAGE_KEYS.PENDING_SYNC);
        const ids: string[] = raw ? JSON.parse(raw) : [];
        if (!ids.includes(id)) {
          ids.push(id);
          localStorage.setItem(STORAGE_KEYS.PENDING_SYNC, JSON.stringify(ids));
        }
      } catch {
        // ignore storage failure
      }
    };

    if (typeof window !== 'undefined' && window.location?.host) {
      const headers = authService.isAuthenticated()
        ? await authService.getAuthHeaders()
        : { 'Content-Type': 'application/json' };
      const apiResp = await fetch('/api/catalog', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'create_order',
          order: newOrder,
        }),
      });
      const apiJson = await apiResp.json().catch(() => null);
      if (!apiResp.ok || !apiJson?.success) {
        this.orders = this.orders.filter((o) => o.id !== orderId);
        this.saveOrders();
        throw new Error(apiJson?.message || `Failed to persist order to cloud database (HTTP ${apiResp.status})`);
      }
      if (apiJson.orderToken) {
        this.setOrderToken(orderId, apiJson.orderToken);
      }
      if (apiJson.repriced) {
        newOrder.subtotal = apiJson.repriced.subtotal;
        newOrder.discount = apiJson.repriced.discount;
        newOrder.shippingFee = apiJson.repriced.shippingFee;
        newOrder.tax = apiJson.repriced.tax;
        newOrder.total = apiJson.repriced.total;
        newOrder.appliedCoupon = apiJson.repriced.appliedCoupon || undefined;
      }
      this.saveCustomerOrderBookmark(newOrder, apiJson.orderToken);
      if (dispatchConfirmationAfterSync) {
        emailService.sendOrderConfirmationEmail(newOrder, apiJson.orderToken).catch((err) => {
          console.warn('[OrderService] Resend order confirmation email dispatch failed:', err);
        });
      }
      // Mirror confirmed server stock deduction locally without firing unauthenticated /api/catalog adjust_stock
      for (const item of verifiedItems) {
        const variants = storeService.getVariants(item.product.id);
        const targetVariant =
          (item.variantId ? variants.find((v) => v.id === item.variantId) : undefined) ||
          variants.find((v) => v.isActive !== false) ||
          variants[0];
        if (targetVariant) {
          try {
            storeService.adjustStock({
              variantId: targetVariant.id,
              quantityChange: -item.quantity,
              movementType: 'order_deduction',
              referenceId: orderId,
              notes: `Sold via Order ${orderId} (${params.customerName})`,
              createdBy: 'system',
              skipCloud: true,
            });
          } catch {
            // Will reconcile from cloud right below
          }
        }
      }
      this.saveOrders();
      storeService.syncWithSupabase().catch(() => {});
      broadcastOrderChange();
    } else if (isSupabaseConfigured) {
      try {
        const { error: ordErr } = await supabase.from('orders').insert([
          {
            id: orderId,
            customer_name: params.customerName,
            customer_email: params.email,
            customer_phone: params.phone,
            shipping_address_line1: params.shippingAddress,
            shipping_city: params.city,
            shipping_state: params.state,
            shipping_pincode: params.pincode,
            shipping_country: params.country || 'India',
            subtotal: verifiedSubtotal,
            discount_amount: verifiedDiscount,
            shipping_fee: verifiedShippingFee,
            tax_amount: verifiedTax,
            total_amount: verifiedTotal,
            applied_coupon_code: verifiedCouponCode || null,
            payment_method: params.paymentMethod,
            payment_status: paymentStatus,
            fulfilment_status: fulfilmentStatus,
            razorpay_order_id: (newOrder.razorpayOrderId && !newOrder.razorpayOrderId.startsWith('order_sim_')) ? newOrder.razorpayOrderId : null,
            razorpay_payment_id: newOrder.razorpayPaymentId || null,
            razorpay_signature: newOrder.razorpaySignature || null,
          }
        ]);
        if (ordErr) throw ordErr;

        if (itemSnapshots.length > 0) {
          const { error: itemErr } = await supabase.from('order_items').insert(
            itemSnapshots.map((snap) => ({
              order_id: orderId,
              product_variant_id: snap.variantId || null,
              product_id_snapshot: snap.productId,
              product_title_snapshot: snap.productTitle,
              variant_name_snapshot: snap.variantName,
              sku_snapshot: snap.sku,
              image_url_snapshot: snap.imageUrl,
              unit_price: snap.unitPrice,
              quantity: snap.quantity,
              line_subtotal: snap.lineSubtotal,
            }))
          );
          if (itemErr) throw itemErr;
        }
      } catch (err) {
        addPendingSync(orderId);
        console.warn('Supabase order sync failed (queued for sync):', err);
      }
    } else {
      addPendingSync(orderId);
    }

    return newOrder;
  }

  /**
   * Creates an unconfirmed pending order awaiting Razorpay payment verification
   */
  public async createPendingOrder(params: CreateOrderParams): Promise<Order> {
    return this.createOrder({
      ...params,
      paymentStatus: 'pending',
      razorpaySignature: undefined,
    });
  }

  /**
   * Confirms payment for an order after cryptographic verification
   */
  public async confirmOrderPayment(params: {
    orderId: string;
    razorpayPaymentId: string;
    razorpaySignature: string;
    paymentMethod?: string;
  }): Promise<Order> {
    const order = this.getOrderById(params.orderId);
    if (!order) throw new Error(`Order ${params.orderId} not found.`);

    order.paymentStatus = 'captured';
    order.fulfilmentStatus = 'processing';
    order.status = 'Processing';
    order.razorpayPaymentId = params.razorpayPaymentId;
    order.razorpaySignature = params.razorpaySignature;
    if (params.paymentMethod) order.paymentMethod = params.paymentMethod;
    order.updatedAt = new Date().toISOString();

    this.saveOrders();
    this.saveCustomerOrderBookmark(order);

    // Dispatch order confirmation email with signed order token verification
    emailService.sendOrderConfirmationEmail(order, this.getOrderToken(order.id)).catch((err) => {
      console.warn('[OrderService] Resend order confirmation email dispatch failed:', err);
    });

    broadcastOrderChange();

    return order;
  }

  /**
   * Marks an order as failed when payment fails or is rejected and idempotently restores stock
   */
  public async failOrderPayment(orderId: string, reason?: string): Promise<Order> {
    const order = this.getOrderById(orderId);
    if (!order) throw new Error(`Order ${orderId} not found.`);

    if (order.paymentStatus === 'captured') {
      return order;
    }

    const alreadyRestocked = storeService.getInventoryMovements().some(
      (m) => m.referenceId === orderId && m.movementType === 'order_restock'
    );

    if (!alreadyRestocked) {
      const snapshots = order.itemSnapshots || [];
      for (const snap of snapshots) {
        const variants = storeService.getVariants(snap.productId);
        const targetVariant =
          (snap.variantId ? variants.find((v) => v.id === snap.variantId) : undefined) ||
          (snap.sku ? variants.find((v) => v.sku === snap.sku) : undefined) ||
          variants[0];
        if (targetVariant && snap.quantity > 0) {
          storeService.adjustStock({
            variantId: targetVariant.id,
            quantityChange: snap.quantity,
            movementType: 'order_restock',
            referenceId: order.id,
            notes: `Auto-restocked after failed/abandoned payment (${reason || 'Payment incomplete'})`,
            createdBy: 'system',
            skipCloud: true,
          });
        }
      }
    }

    order.paymentStatus = 'failed';
    order.fulfilmentStatus = 'unfulfilled';
    order.adminNotes = reason ? `Payment Failed: ${reason}` : 'Payment Failed';
    order.updatedAt = new Date().toISOString();

    this.saveOrders();

    if (typeof window !== 'undefined' && window.location?.host) {
      try {
        const headers = authService.isAuthenticated()
          ? await authService.getAuthHeaders()
          : { 'Content-Type': 'application/json' };
        const failResp = await fetch('/api/razorpay', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            action: 'fail_payment',
            orderId,
            orderToken: this.getOrderToken(orderId),
            errorDescription: reason || 'Transaction failed or dismissed',
          }),
        });
        if (!failResp.ok) {
          console.warn('Cloud fail_payment warning:', failResp.status);
        }
        await storeService.syncWithSupabase().catch(() => {});
        import('./couponService')
          .then(({ couponService }) => couponService.syncWithSupabase().catch(() => {}))
          .catch(() => {});
      } catch (err) {
        console.warn('Cloud payment failure & restock sync deferred:', err);
      }
    }

    return order;
  }

  public async updateOrderStatus(
    orderId: string, 
    status: Order['status'], 
    fulfilmentStatus?: FulfilmentStatus
  ): Promise<Order & { emailResult?: EmailSendResult }> {
    const index = this.orders.findIndex((o) => o.id === orderId);
    if (index === -1) throw new Error(`Order ${orderId} not found.`);

    const prevOrder = { ...this.orders[index] };
    const updatedOrder: Order = {
      ...prevOrder,
      status,
      fulfilmentStatus: fulfilmentStatus
        ? fulfilmentStatus
        : status === 'Delivered'
          ? 'delivered'
          : status === 'Shipped'
            ? 'shipped'
            : status === 'Cancelled'
              ? 'cancelled'
              : 'processing',
      updatedAt: new Date().toISOString(),
    };

    if (typeof window !== 'undefined' && window.location?.host) {
      const headers = await authService.getAuthHeaders();
      const syncResp = await fetch('/api/catalog', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'sync_order',
          orderId,
          updates: { fulfilmentStatus: updatedOrder.fulfilmentStatus }
        }),
      });
      if (!syncResp.ok && syncResp.status !== 404) {
        const errJson = await syncResp.json().catch(() => null);
        throw new Error(errJson?.message || `Cloud order update failed (HTTP ${syncResp.status})`);
      }
    }

    this.orders[index] = updatedOrder;
    this.saveOrders();
    this.notifyListeners();

    // Await status update email dispatch via Resend
    let emailResult: EmailSendResult = { success: false, error: 'Not dispatched' };
    try {
      emailResult = await emailService.sendOrderStatusUpdateEmail(updatedOrder);
    } catch (err: any) {
      emailResult = { success: false, error: err.message };
    }

    return Object.assign(updatedOrder, { emailResult });
  }

  public async updateTracking(params: {
    orderId: string;
    courierPartner: string;
    awbNumber: string;
    trackingUrl?: string;
  }): Promise<Order & { emailResult?: EmailSendResult }> {
    const index = this.orders.findIndex((o) => o.id === params.orderId);
    if (index === -1) throw new Error(`Order ${params.orderId} not found.`);

    const prevOrder = { ...this.orders[index] };
    const updatedOrder: Order = {
      ...prevOrder,
      courierPartner: params.courierPartner,
      awbNumber: params.awbNumber,
      trackingUrl: params.trackingUrl || `https://track.shiprocket.in/${params.awbNumber}`,
      status: 'Shipped',
      fulfilmentStatus: 'shipped',
      updatedAt: new Date().toISOString(),
    };

    if (typeof window !== 'undefined' && window.location?.host) {
      const headers = await authService.getAuthHeaders();
      const syncResp = await fetch('/api/catalog', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'sync_order',
          orderId: params.orderId,
          updates: {
            fulfilmentStatus: 'shipped',
            courierName: params.courierPartner,
            trackingNumber: params.awbNumber,
          }
        }),
      });
      if (!syncResp.ok && syncResp.status !== 404) {
        const errJson = await syncResp.json().catch(() => null);
        throw new Error(errJson?.message || `Cloud tracking update failed (HTTP ${syncResp.status})`);
      }
      broadcastOrderChange();
    }

    this.orders[index] = updatedOrder;
    this.saveOrders();
    this.notifyListeners();

    // Await tracking update email dispatch via Resend
    let emailResult: EmailSendResult = { success: false, error: 'Not dispatched' };
    try {
      emailResult = await emailService.sendOrderTrackingUpdateEmail(updatedOrder);
    } catch (err: any) {
      emailResult = { success: false, error: err.message };
    }

    return Object.assign(updatedOrder, { emailResult });
  }

  public async cancelOrder(orderId: string, reason: string): Promise<Order & { emailResult?: EmailSendResult }> {
    const index = this.orders.findIndex((o) => o.id === orderId);
    if (index === -1) throw new Error(`Order ${orderId} not found.`);
    const order = this.orders[index];

    if (order.fulfilmentStatus === 'cancelled') {
      throw new Error('Order is already cancelled.');
    }

    const resolveRestockVariant = (snap: OrderItemSnapshot) => {
      const productVariants = storeService.getVariants(snap.productId);
      if (snap.variantId) {
        const byId = productVariants.find((v) => v.id === snap.variantId);
        if (byId) return byId;
      }
      if (snap.sku) {
        const bySku = productVariants.find((v) => v.sku.toUpperCase() === snap.sku.toUpperCase());
        if (bySku) return bySku;
      }
      return productVariants[0];
    };

    let usedServerAtomicCancel = false;
    let serverAdminNotes: string | undefined = undefined;

    if (typeof window !== 'undefined' && window.location?.host) {
      const headers = await authService.getAuthHeaders();
      const cancelResp = await fetch('/api/catalog', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'cancel_order',
          orderId,
          reason,
        }),
      });
      const cancelJson = await cancelResp.json().catch(() => null);
      if (cancelResp.status !== 404) {
        if (!cancelResp.ok || !cancelJson?.success) {
          throw new Error(cancelJson?.message || `Cloud cancel failed (HTTP ${cancelResp.status})`);
        }
        usedServerAtomicCancel = true;
        serverAdminNotes = cancelJson.adminNotes;
      }
    }

    if (!usedServerAtomicCancel) {
      // Offline / local fallback: variant-accurate restock + coupon release
      const alreadyRestocked =
        order.paymentStatus === 'failed' ||
        storeService.getInventoryMovements().some(
          (m) => m.referenceId === order.id && m.movementType === 'order_restock'
        );

      if (!alreadyRestocked) {
        const snapshots = order.itemSnapshots || [];
        for (const snap of snapshots) {
          const targetVariant = resolveRestockVariant(snap);
          if (targetVariant) {
            storeService.adjustStock({
              variantId: targetVariant.id,
              quantityChange: snap.quantity,
              movementType: 'order_restock',
              referenceId: order.id,
              notes: `Restocked upon cancellation of ${order.id}: ${reason}`,
              createdBy: 'admin',
              skipCloud: typeof window !== 'undefined' && Boolean(window.location?.host),
            });
          }
        }
      }

      if (order.appliedCoupon && order.paymentStatus !== 'captured') {
        try {
          const { couponService } = await import('./couponService');
          const rel = await couponService.releaseCouponReservation(order.id, this.getOrderToken(order.id));
          if (!rel.success) {
            console.warn('[OrderService] Coupon release warning on cancellation:', rel.message);
          }
        } catch (err) {
          console.warn('[OrderService] Coupon release error on cancellation:', err);
        }
      }
    }

    const updatedOrder: Order = {
      ...order,
      status: 'Cancelled',
      fulfilmentStatus: 'cancelled',
      adminNotes:
        serverAdminNotes ||
        (order.paymentStatus === 'captured'
          ? `Cancelled: ${reason} (refund pending confirmation)`
          : `Cancelled: ${reason}`),
      updatedAt: new Date().toISOString(),
    };

    this.orders[index] = updatedOrder;
    this.saveOrders();
    this.notifyListeners();

    if (usedServerAtomicCancel) {
      storeService.syncWithSupabase().catch(() => {});
      import('./couponService')
        .then(({ couponService }) => couponService.syncWithSupabase())
        .catch(() => {});
      broadcastOrderChange();
    }

    // Await cancellation notice via Resend
    let emailResult: EmailSendResult = { success: false, error: 'Not dispatched' };
    try {
      emailResult = await emailService.sendOrderCancellationEmail(updatedOrder, reason);
    } catch (err: any) {
      emailResult = { success: false, error: err.message };
    }

    return Object.assign(updatedOrder, { emailResult });
  }

  /**
   * Synchronize orders from remote Supabase PostgreSQL database
   */
  public async syncWithSupabase(): Promise<Order[]> {
    if (typeof window === 'undefined' || !window.location?.host) return this.orders;

    // 1. Flush any explicitly queued offline orders first
    let pendingIds: string[] = [];
    try {
      const rawPending = localStorage.getItem(STORAGE_KEYS.PENDING_SYNC);
      pendingIds = rawPending ? JSON.parse(rawPending) : [];
    } catch {
      pendingIds = [];
    }

    if (pendingIds.length > 0) {
      const stillPending: string[] = [];
      for (const pendingId of pendingIds) {
        const ord = this.orders.find((o) => o.id === pendingId);
        if (!ord) continue;
        try {
          const uploadResp = await fetch('/api/catalog', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'create_order', order: ord }),
          });
          const uploadJson = uploadResp.ok ? await uploadResp.json().catch(() => null) : null;
          if (!uploadResp.ok || !uploadJson?.success) {
            stillPending.push(pendingId);
          }
        } catch {
          stillPending.push(pendingId);
        }
      }
      pendingIds = stillPending;
      try {
        localStorage.setItem(STORAGE_KEYS.PENDING_SYNC, JSON.stringify(pendingIds));
      } catch {
        // ignore
      }
    }

    // 2. Pull cloud orders as source of truth
    const headers = await authService.getAuthHeaders();
    const resp = await fetch('/api/catalog', {
      method: 'POST',
      headers,
      body: JSON.stringify({ action: 'get_orders' }),
    });
    if (!resp.ok) {
      throw new Error(`Orders sync failed (HTTP ${resp.status})`);
    }
    const json = await resp.json();
    if (!json.success || !Array.isArray(json.orders)) {
      throw new Error(json.message || 'Orders sync returned invalid response');
    }
    const remoteOrders = json.orders as Order[];
    const pendingSet = new Set(pendingIds);
    const unsyncedOffline = this.orders.filter(
      (local) => pendingSet.has(local.id) && !remoteOrders.some((remote) => remote.id === local.id)
    );
    const dedupMap = new Map<string, Order>();
    for (const ord of [...remoteOrders, ...unsyncedOffline]) {
      if (!dedupMap.has(ord.id)) dedupMap.set(ord.id, ord);
    }
    this.orders = Array.from(dedupMap.values()).sort((a, b) =>
      new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
    );
    this.saveOrders();
    this.notifyListeners();

    if (pendingIds.length > 0) {
      throw new Error(`${pendingIds.length} offline order(s) could not be uploaded to cloud yet.`);
    }
    return this.orders;
  }

  /**
   * Permanently delete an order from memory, localStorage, and database
   */
  public async deleteOrder(orderId: string): Promise<{ success: boolean; message: string }> {
    const index = this.orders.findIndex((o) => o.id === orderId);
    if (index === -1) {
      return { success: false, message: `Order #${orderId} was not found.` };
    }

    if (typeof window !== 'undefined' && window.location?.host) {
      const headers = await authService.getAuthHeaders();
      const delResp = await fetch('/api/catalog', {
        method: 'POST',
        headers,
        body: JSON.stringify({ action: 'delete_order', orderId }),
      });
      if (!delResp.ok && delResp.status !== 404) {
        const errJson = await delResp.json().catch(() => null);
        throw new Error(errJson?.message || `Cloud order delete failed (HTTP ${delResp.status})`);
      }
    }

    this.orders.splice(index, 1);
    this.saveOrders();

    if (isSupabaseConfigured && supabase) {
      try {
        await supabase.from('order_items').delete().eq('order_id', orderId);
        await supabase.from('orders').delete().eq('id', orderId);
      } catch (err) {
        console.warn('Supabase order delete error:', err);
      }
    }

    return { success: true, message: `Order #${orderId} permanently deleted.` };
  }
}

export const orderService = new OrderService();
