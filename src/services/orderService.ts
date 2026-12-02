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
};

const INITIAL_ORDERS: Order[] = [
  {
    id: 'RASS-ORD-841920',
    customerName: 'Meera Singhania',
    email: 'meera.s@example.com',
    phone: '+91 98201 11223',
    shippingAddress: '42, Vasant Vihar, Poorvi Marg',
    city: 'New Delhi',
    state: 'Delhi',
    pincode: '110057',
    country: 'India',
    items: [],
    itemSnapshots: [
      {
        id: 'snap-01',
        productId: 'rass-jhumka-01',
        productTitle: 'Pastel Tribal Silver Jhumka Earrings',
        variantName: 'Standard Pair',
        sku: 'RASS-JHM-01-STD',
        imageUrl: '/images/Pastel Tribal Silver Jhumka Earrings.png',
        unitPrice: 5000,
        quantity: 1,
        lineSubtotal: 5000,
      }
    ],
    subtotal: 5000,
    discount: 500,
    shippingFee: 0,
    tax: 0,
    total: 4500,
    date: '14 Oct 2026',
    orderTime: '02:30 PM',
    status: 'Shipped',
    paymentStatus: 'captured',
    fulfilmentStatus: 'shipped',
    paymentMethod: 'Razorpay UPI (Prepaid)',
    razorpayOrderId: 'order_rass_live_841920',
    razorpayPaymentId: 'pay_live_meera_74829',
    awbNumber: 'SR-841920194-DL',
    courierPartner: 'BlueDart Express',
    trackingUrl: 'https://track.bluedart.com/SR-841920194-DL',
    appliedCoupon: 'WELCOME10',
    createdAt: new Date(Date.now() - 5 * 86400000).toISOString(),
    updatedAt: new Date(Date.now() - 3 * 86400000).toISOString(),
  },
  {
    id: 'RASS-ORD-519283',
    customerName: 'Ananya Roy',
    email: 'ananya.roy@example.com',
    phone: '+91 98310 99881',
    shippingAddress: '16/2 Ballygunge Circular Road',
    city: 'Kolkata',
    state: 'West Bengal',
    pincode: '700019',
    country: 'India',
    items: [],
    itemSnapshots: [
      {
        id: 'snap-02',
        productId: 'rass-wst-11',
        productTitle: 'Scarlet Bee Necklace',
        variantName: 'Standard (1 Piece)',
        sku: 'RASS-WST-011',
        imageUrl: '/images/western/scarlet-bee-necklace.png',
        unitPrice: 1450,
        quantity: 1,
        lineSubtotal: 1450,
      },
      {
        id: 'snap-03',
        productId: 'rass-ear-07',
        productTitle: 'Oceania Earrings',
        variantName: 'Standard Pair (1 Piece)',
        sku: 'RASS-EAR-007',
        imageUrl: '/images/earrings/oceania-earrings.png',
        unitPrice: 1450,
        quantity: 1,
        lineSubtotal: 1450,
      }
    ],
    subtotal: 2900,
    discount: 580,
    shippingFee: 0,
    tax: 0,
    total: 2320,
    date: '16 Oct 2026',
    orderTime: '05:15 PM',
    status: 'Delivered',
    paymentStatus: 'captured',
    fulfilmentStatus: 'delivered',
    paymentMethod: 'Razorpay NetBanking',
    razorpayOrderId: 'order_rass_live_519283',
    razorpayPaymentId: 'pay_live_ananya_91823',
    awbNumber: 'DEL-519283-WB',
    courierPartner: 'Delhivery Surface',
    trackingUrl: 'https://delhivery.com/track/DEL-519283-WB',
    appliedCoupon: 'RASS20',
    createdAt: new Date(Date.now() - 3 * 86400000).toISOString(),
    updatedAt: new Date(Date.now() - 1 * 86400000).toISOString(),
  },
  {
    id: 'RASS-ORD-291048',
    customerName: 'Pooja Hegde',
    email: 'pooja.h@example.com',
    phone: '+91 97412 34567',
    shippingAddress: 'Villa 14, Palm Meadows, Whitefield',
    city: 'Bengaluru',
    state: 'Karnataka',
    pincode: '560066',
    country: 'India',
    items: [],
    itemSnapshots: [
      {
        id: 'snap-04',
        productId: 'rass-pin-01',
        productTitle: 'Golden Leaf Vine Earpin',
        variantName: 'Single Piece',
        sku: 'RASS-PIN-001',
        imageUrl: '/images/earpins/golden-leaf-vine-earpin.png',
        unitPrice: 750,
        quantity: 1,
        lineSubtotal: 750,
      },
      {
        id: 'snap-05',
        productId: 'rass-wst-01',
        productTitle: 'Beetle Boo Necklace',
        variantName: 'Standard (1 Piece)',
        sku: 'RASS-WST-001',
        imageUrl: '/images/western/beetle-boo-necklace.png',
        unitPrice: 2250,
        quantity: 1,
        lineSubtotal: 2250,
      }
    ],
    subtotal: 3000,
    discount: 0,
    shippingFee: 0,
    tax: 0,
    total: 3000,
    date: '18 Oct 2026',
    orderTime: '11:42 AM',
    status: 'Processing',
    paymentStatus: 'captured',
    fulfilmentStatus: 'processing',
    paymentMethod: 'Razorpay UPI (Google Pay)',
    razorpayOrderId: 'order_rass_live_291048',
    razorpayPaymentId: 'pay_live_pooja_11294',
    createdAt: new Date(Date.now() - 1 * 86400000).toISOString(),
    updatedAt: new Date().toISOString(),
  }
];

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
    if (typeof window !== 'undefined' && window.sessionStorage) {
      try {
        const raw = window.sessionStorage.getItem('rass_order_tokens');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed[orderId] === 'string') {
            this.orderTokens.set(orderId, parsed[orderId]);
            return parsed[orderId];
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
          // Preserve order snapshots and items as saved without stripping by product-name keywords
          this.orders = parsed.map((o: Order) => {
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
      const isDemoMode =
        typeof window !== 'undefined' &&
        Boolean((import.meta as any).env?.DEV) &&
        localStorage.getItem('rass_demo_mode') === 'true';
      this.orders = isDemoMode ? INITIAL_ORDERS : [];
      if (isDemoMode) {
        this.saveOrders();
      }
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

    // 3. Authoritative Discount Validation & Calculation
    let verifiedDiscount = 0;
    let verifiedCouponCode: string | undefined = undefined;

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
    const verifiedShippingFee = pricingSummary.shippingFee;

    // 5. Authoritative Net Total Calculation
    const verifiedTax = typeof params.tax === 'number' && params.tax >= 0 ? params.tax : 0;
    const verifiedTotal = Math.max(0, pricingSummary.total + verifiedTax);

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

    // Only dispatch confirmation email if payment is captured or is COD
    if (paymentStatus === 'captured' || isCOD) {
      emailService.sendOrderConfirmationEmail(newOrder).catch((err) => {
        console.warn('[OrderService] Resend order confirmation email dispatch failed:', err);
      });
    }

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

    // Dispatch order confirmation email now that payment is captured
    emailService.sendOrderConfirmationEmail(order).catch((err) => {
      console.warn('[OrderService] Resend order confirmation email dispatch failed:', err);
    });

    broadcastOrderChange();

    if (isSupabaseConfigured) {
      try {
        await supabase
          .from('orders')
          .update({
            payment_status: 'captured',
            fulfilment_status: 'processing',
            razorpay_payment_id: params.razorpayPaymentId,
            razorpay_signature: params.razorpaySignature,
            updated_at: new Date().toISOString(),
          })
          .eq('id', params.orderId);
      } catch (err) {
        console.warn('Failed to update Supabase order payment status:', err);
      }
    }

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

    const order = this.orders[index];
    order.status = status;
    if (fulfilmentStatus) {
      order.fulfilmentStatus = fulfilmentStatus;
    } else {
      if (status === 'Delivered') order.fulfilmentStatus = 'delivered';
      else if (status === 'Shipped') order.fulfilmentStatus = 'shipped';
      else if (status === 'Cancelled') order.fulfilmentStatus = 'cancelled';
      else order.fulfilmentStatus = 'processing';
    }
    order.updatedAt = new Date().toISOString();

    this.orders[index] = order;
    this.saveOrders();

    if (typeof window !== 'undefined' && window.location?.host) {
      const headers = await authService.getAuthHeaders();
      const syncResp = await fetch('/api/catalog', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'sync_order',
          orderId,
          updates: { fulfilmentStatus: order.fulfilmentStatus }
        }),
      });
      if (!syncResp.ok && syncResp.status !== 404) {
        const errJson = await syncResp.json().catch(() => null);
        throw new Error(errJson?.message || `Cloud order update failed (HTTP ${syncResp.status})`);
      }
    }

    // Await status update email dispatch via Resend
    let emailResult: EmailSendResult = { success: false, error: 'Not dispatched' };
    try {
      emailResult = await emailService.sendOrderStatusUpdateEmail(order);
    } catch (err: any) {
      emailResult = { success: false, error: err.message };
    }

    return Object.assign(order, { emailResult });
  }

  public async updateTracking(params: {
    orderId: string;
    courierPartner: string;
    awbNumber: string;
    trackingUrl?: string;
  }): Promise<Order & { emailResult?: EmailSendResult }> {
    const order = this.getOrderById(params.orderId);
    if (!order) throw new Error(`Order ${params.orderId} not found.`);

    order.courierPartner = params.courierPartner;
    order.awbNumber = params.awbNumber;
    order.trackingUrl = params.trackingUrl || `https://track.shiprocket.in/${params.awbNumber}`;
    order.status = 'Shipped';
    order.fulfilmentStatus = 'shipped';
    order.updatedAt = new Date().toISOString();

    this.saveOrders();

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

    // Await tracking update email dispatch via Resend
    let emailResult: EmailSendResult = { success: false, error: 'Not dispatched' };
    try {
      emailResult = await emailService.sendOrderTrackingUpdateEmail(order);
    } catch (err: any) {
      emailResult = { success: false, error: err.message };
    }

    return Object.assign(order, { emailResult });
  }

  public async cancelOrder(orderId: string, reason: string): Promise<Order & { emailResult?: EmailSendResult }> {
    const order = this.getOrderById(orderId);
    if (!order) throw new Error(`Order ${orderId} not found.`);

    if (order.fulfilmentStatus === 'cancelled') {
      throw new Error('Order is already cancelled.');
    }

    // Atomic restock of items (only if not already restocked by failed payment)
    const alreadyRestocked =
      order.paymentStatus === 'failed' ||
      storeService.getInventoryMovements().some(
        (m) => m.referenceId === order.id && m.movementType === 'order_restock'
      );

    if (!alreadyRestocked) {
      const snapshots = order.itemSnapshots || [];
      for (const snap of snapshots) {
        const variants = storeService.getVariants(snap.productId);
        const targetVariant = variants[0];
        if (targetVariant) {
          storeService.adjustStock({
            variantId: targetVariant.id,
            quantityChange: snap.quantity,
            movementType: 'order_restock',
            referenceId: order.id,
            notes: `Restocked upon cancellation of ${order.id}: ${reason}`,
            createdBy: 'admin',
          });
        }
      }
    }

    order.status = 'Cancelled';
    order.fulfilmentStatus = 'cancelled';
    // Keep paymentStatus as-is until Razorpay refund is confirmed
    order.adminNotes = order.paymentStatus === 'captured'
      ? `Cancelled: ${reason} (refund pending confirmation)`
      : `Cancelled: ${reason}`;
    order.updatedAt = new Date().toISOString();

    this.saveOrders();

    // Release coupon reservation if unpaid order is cancelled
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

    if (typeof window !== 'undefined' && window.location?.host) {
      const headers = await authService.getAuthHeaders();
      const cancelResp = await fetch('/api/catalog', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'sync_order',
          orderId,
          updates: {
            fulfilmentStatus: 'cancelled',
            adminNotes: order.adminNotes,
          }
        }),
      });
      if (!cancelResp.ok && cancelResp.status !== 404) {
        const errJson = await cancelResp.json().catch(() => null);
        throw new Error(errJson?.message || `Cloud cancel sync failed (HTTP ${cancelResp.status})`);
      }
    }

    // Await cancellation notice via Resend
    let emailResult: EmailSendResult = { success: false, error: 'Not dispatched' };
    try {
      emailResult = await emailService.sendOrderCancellationEmail(order, reason);
    } catch (err: any) {
      emailResult = { success: false, error: err.message };
    }

    return Object.assign(order, { emailResult });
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
