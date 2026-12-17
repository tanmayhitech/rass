import React, { useState, useEffect, useRef } from 'react';
import { 
  X, 
  CheckCircle, 
  CheckCircle2,
  ShieldCheck, 
  Lock, 
  Smartphone, 
  Package,
  Calendar,
  ChevronDown,
  ChevronUp,
  Loader2,
  MapPin,
  Download,
  Tag,
  Copy,
  Check
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { CartItem, Order } from '../types';

import { orderService } from '../services/orderService';
import { paymentService } from '../services/paymentService';
import { couponService } from '../services/couponService';
import { storeService } from '../services/storeService';
import { pincodeService } from '../services/pincodeService';
import { getOptimizedImageUrl, handleImageError } from '../utils/imageOptimizer';
import { computeCartSummary, getCartItemKey, getCartItemUnitPrice } from '../utils/cartPricing';

interface CheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  items: CartItem[];
  onOrderComplete: (order: Order) => void;
  onTrackOrder?: (orderId: string, token?: string) => void;
  initialCoupon?: string;
  onAppliedCouponChange?: (code: string | null) => void;
}

export const CheckoutModal: React.FC<CheckoutModalProps> = ({
  isOpen,
  onClose,
  items,
  onOrderComplete,
  onTrackOrder,
  initialCoupon,
  onAppliedCouponChange,
}) => {
  const [formData, setFormData] = useState(() => {
    let savedPin = '400050';
    let savedCity = 'Mumbai';
    let savedState = 'Maharashtra';
    let savedName = '';
    let savedEmail = '';
    let savedPhone = '';
    let savedAddress = '';
    try {
      if (typeof window !== 'undefined') {
        savedPin = localStorage.getItem('rass_shipping_pincode') || '400050';
        savedCity = localStorage.getItem('rass_shipping_city') || 'Mumbai';
        savedState = localStorage.getItem('rass_shipping_state') || 'Maharashtra';
        const profileRaw = localStorage.getItem('rass_customer_profile');
        if (profileRaw) {
          const p = JSON.parse(profileRaw);
          savedName = p.name || '';
          savedEmail = p.email || '';
          savedPhone = p.phone || '';
          savedAddress = p.address || '';
        } else {
          savedEmail = localStorage.getItem('rass_checkout_email') || '';
        }
      }
    } catch {
      // ignore
    }
    return {
      name: savedName,
      email: savedEmail,
      phone: savedPhone,
      address: savedAddress,
      city: savedCity,
      state: savedState,
      pincode: savedPin,
      paymentMethod: 'razorpay',
    };
  });

  const [isPincodeLoading, setIsPincodeLoading] = useState(false);
  const [pincodeDetected, setPincodeDetected] = useState(true);
  const [pincodeError, setPincodeError] = useState('');

  // Sync shipping info from localStorage when modal opens
  useEffect(() => {
    if (isOpen) {
      try {
        const savedPin = localStorage.getItem('rass_shipping_pincode');
        const savedCity = localStorage.getItem('rass_shipping_city');
        const savedState = localStorage.getItem('rass_shipping_state');
        if (savedPin && savedCity && savedState) {
          setFormData(prev => ({
            ...prev,
            pincode: savedPin,
            city: savedCity,
            state: savedState,
          }));
          setPincodeDetected(true);
          setPincodeError('');
        }
      } catch {
        // ignore
      }
    }
  }, [isOpen]);

  const [couponInput, setCouponInput] = useState(initialCoupon || '');
  const [appliedCouponCode, setAppliedCouponCode] = useState<string | null>(initialCoupon || null);
  const [couponDiscount, setCouponDiscount] = useState(0);
  const [couponMessage, setCouponMessage] = useState<{ text: string; isError: boolean } | null>(null);
  const [isApplyingCoupon, setIsApplyingCoupon] = useState(false);
  const validationSeqRef = useRef(0);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [completedOrder, setCompletedOrder] = useState<Order | null>(null);
  const [showItemSummary, setShowItemSummary] = useState(false);
  const [copiedToken, setCopiedToken] = useState(false);
  const [copiedAccessToken, setCopiedAccessToken] = useState(false);

  // Reset completed order receipt whenever modal closes or reopens with a fresh cart
  useEffect(() => {
    if (!isOpen) {
      setCompletedOrder(null);
      setIsSubmitting(false);
    }
  }, [isOpen]);

  const handleClose = () => {
    setCompletedOrder(null);
    setIsSubmitting(false);
    onClose();
  };

  const handleCopyToken = () => {
    if (completedOrder?.id) {
      navigator.clipboard.writeText(completedOrder.id);
      setCopiedToken(true);
      setTimeout(() => setCopiedToken(false), 2000);
    }
  };

  const {
    subtotal,
    discount,
    shippingFee: shipping,
    total,
    totalQuantity: totalItemsCount,
  } = computeCartSummary({
    items,
    activeCoupon: appliedCouponCode,
    couponDiscount,
  });

  const handleApplyCoupon = async (codeToApply: string) => {
    const cleaned = codeToApply.trim().toUpperCase();
    if (!cleaned) return;
    const reqId = ++validationSeqRef.current;
    setIsApplyingCoupon(true);
    try {
      const res = await couponService.validateCouponLive({
        code: cleaned,
        subtotal,
        customerEmail: formData.email || undefined,
      });
      if (reqId !== validationSeqRef.current) return;

      if (res.valid) {
        const finalCode = res.coupon?.code || cleaned;
        setAppliedCouponCode(finalCode);
        setCouponInput(finalCode);
        setCouponDiscount(res.discountAmount);
        setCouponMessage({ text: res.message, isError: false });
        onAppliedCouponChange?.(finalCode);
      } else {
        setAppliedCouponCode(null);
        setCouponDiscount(0);
        setCouponMessage({ text: res.message, isError: true });
        onAppliedCouponChange?.(null);
      }
    } finally {
      if (reqId === validationSeqRef.current) {
        setIsApplyingCoupon(false);
      }
    }
  };

  // Sync incoming initialCoupon when modal opens or coupon prop changes
  useEffect(() => {
    if (!isOpen) return;
    const normalizedInitial = (initialCoupon || '').trim().toUpperCase();
    if (normalizedInitial && subtotal > 0) {
      handleApplyCoupon(normalizedInitial);
    } else if (!normalizedInitial && appliedCouponCode) {
      setAppliedCouponCode(null);
      setCouponDiscount(0);
      setCouponInput('');
      setCouponMessage(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialCoupon]);

  // Re-validate active coupon whenever subtotal or customer email changes so discount never goes stale
  useEffect(() => {
    if (!isOpen || !appliedCouponCode) return;
    if (subtotal <= 0) {
      validationSeqRef.current += 1;
      setAppliedCouponCode(null);
      setCouponDiscount(0);
      setCouponInput('');
      setCouponMessage(null);
      onAppliedCouponChange?.(null);
      return;
    }
    const cleanEmail = formData.email.trim();
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return;
    }
    const timer = setTimeout(() => {
      handleApplyCoupon(appliedCouponCode);
    }, 450);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subtotal, formData.email]);

  const handleRemoveCoupon = () => {
    validationSeqRef.current += 1;
    setAppliedCouponCode(null);
    setCouponDiscount(0);
    setCouponInput('');
    setCouponMessage(null);
    onAppliedCouponChange?.(null);
  };

  // Lock body scroll
  useEffect(() => {
    if (isOpen) {
      const originalOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = originalOverflow;
      };
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const next = { ...formData, [e.target.name]: e.target.value };
    setFormData(next);
    try {
      if (e.target.name === 'email') {
        localStorage.setItem('rass_checkout_email', e.target.value.trim());
      }
      localStorage.setItem(
        'rass_customer_profile',
        JSON.stringify({ name: next.name, email: next.email, phone: next.phone, address: next.address })
      );
    } catch {
      // ignore storage errors
    }
  };

  const handlePincodeChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawValue = e.target.value;
    const cleanPin = pincodeService.sanitize(rawValue);
    
    setFormData(prev => ({ ...prev, pincode: cleanPin }));

    if (cleanPin.length === 6) {
      setIsPincodeLoading(true);
      setPincodeError('');
      const res = await pincodeService.lookup(cleanPin);
      setIsPincodeLoading(false);

      if (res.success && res.data) {
        setFormData(prev => ({
          ...prev,
          city: res.data!.city,
          state: res.data!.state,
        }));
        setPincodeDetected(true);
        setPincodeError('');
        try {
          localStorage.setItem('rass_shipping_pincode', cleanPin);
          localStorage.setItem('rass_shipping_city', res.data!.city);
          localStorage.setItem('rass_shipping_state', res.data!.state);
        } catch {
          // ignore
        }
      } else {
        setPincodeDetected(false);
        setPincodeError(res.error || 'PIN code not recognized');
      }
    } else {
      setPincodeDetected(false);
      if (cleanPin.length === 0) {
        setPincodeError('');
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);

    const razorpayKey = import.meta.env.VITE_RAZORPAY_KEY_ID || 'rzp_test_TvGgknGYczp7Fz';

    // Lazy-load Razorpay Checkout SDK only when customer initiates checkout
    if (typeof (window as any).Razorpay === 'undefined') {
      await new Promise<void>((resolve) => {
        const existing = document.querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]');
        if (existing) {
          existing.addEventListener('load', () => resolve(), { once: true });
          existing.addEventListener('error', () => resolve(), { once: true });
          return;
        }
        const script = document.createElement('script');
        script.src = 'https://checkout.razorpay.com/v1/checkout.js';
        script.async = true;
        script.onload = () => resolve();
        script.onerror = () => resolve();
        document.body.appendChild(script);
      });
    }

    // Security Gate (ADV-13): Fail safely if Razorpay SDK or public key is unavailable
    if (typeof (window as any).Razorpay === 'undefined') {
      alert(
        'Payment Gateway is temporarily unavailable: The secure Razorpay payment module failed to load. ' +
        'Please check your internet connection or contact concierge support. Order has NOT been created.'
      );
      setIsSubmitting(false);
      return;
    }

    if (!razorpayKey || !razorpayKey.startsWith('rzp_')) {
      alert(
        'Payment gateway configuration is missing (Razorpay Key ID not configured). ' +
        'Transaction cannot proceed safely. Order has NOT been created.'
      );
      setIsSubmitting(false);
      return;
    }

    // Re-validate applied coupon against live cloud state right before payment/order creation
    let effectiveDiscount = discount;
    let effectiveCoupon = appliedCouponCode || undefined;
    let validatedCouponObj = appliedCouponCode ? couponService.getCouponByCode(appliedCouponCode) : undefined;
    if (appliedCouponCode) {
      const liveCouponCheck = await couponService.validateCouponLive({
        code: appliedCouponCode,
        subtotal,
        customerEmail: formData.email,
      });
      if (!liveCouponCheck.valid) {
        setAppliedCouponCode(null);
        setCouponDiscount(0);
        setCouponMessage({ text: liveCouponCheck.message, isError: true });
        onAppliedCouponChange?.(null);
        alert(`Coupon "${appliedCouponCode}" is no longer valid: ${liveCouponCheck.message}`);
        setIsSubmitting(false);
        return;
      }
      // Always synchronize displayed discount with fresh server calculation before creating order
      setCouponDiscount(liveCouponCheck.discountAmount);
      effectiveDiscount = liveCouponCheck.discountAmount;
      effectiveCoupon = liveCouponCheck.coupon?.code || appliedCouponCode;
      if (liveCouponCheck.coupon) {
        validatedCouponObj = liveCouponCheck.coupon;
      }
    }

    const effectiveShipping = subtotal >= 3999 ? 0 : 250;
    const effectiveTotal = Math.max(0, subtotal - effectiveDiscount + effectiveShipping);

    // 1. Create authoritative repriced pending order in database (with atomic stock deduction)
    let pendingOrder: Order;
    try {
      pendingOrder = await orderService.createPendingOrder({
        customerName: formData.name,
        email: formData.email,
        phone: formData.phone,
        shippingAddress: formData.address,
        city: formData.city,
        state: formData.state,
        pincode: formData.pincode,
        country: 'India',
        items: [...items],
        subtotal,
        discount: effectiveDiscount,
        shippingFee: effectiveShipping,
        tax: 0,
        total: effectiveTotal,
        paymentMethod: 'Razorpay Secure (UPI, Cards, NetBanking)',
        appliedCoupon: effectiveCoupon,
      });
    } catch (err: any) {
      storeService.syncWithSupabase().catch(() => {});
      alert(`Could not initialize order: ${err.message}`);
      setIsSubmitting(false);
      return;
    }

    // 2. Reserve coupon atomically BEFORE charging customer (using authoritative server-repriced discount)
    if (pendingOrder.appliedCoupon) {
      const couponObj = validatedCouponObj || couponService.getCouponByCode(pendingOrder.appliedCoupon);
      if (!couponObj) {
        await paymentService.recordPaymentFailure({
          orderId: pendingOrder.id,
          errorCode: 'COUPON_NOT_FOUND',
          errorDescription: `Coupon ${pendingOrder.appliedCoupon} unavailable`,
        });
        setAppliedCouponCode(null);
        setCouponDiscount(0);
        alert(`Coupon "${pendingOrder.appliedCoupon}" is no longer available. Please review your order total and try again.`);
        setIsSubmitting(false);
        return;
      }
      const reserveRes = await couponService.recordRedemption({
        couponId: couponObj.id,
        couponCode: pendingOrder.appliedCoupon,
        orderId: pendingOrder.id,
        customerEmail: formData.email,
        discountApplied: pendingOrder.discount,
      });
      if (!reserveRes.success) {
        await paymentService.recordPaymentFailure({
          orderId: pendingOrder.id,
          errorCode: 'COUPON_RESERVATION_FAILED',
          errorDescription: reserveRes.message || 'Coupon reservation rejected',
        });
        setAppliedCouponCode(null);
        setCouponDiscount(0);
        setCouponMessage({ text: reserveRes.message || 'Coupon could not be reserved.', isError: true });
        alert(`Coupon "${pendingOrder.appliedCoupon}" could not be applied: ${reserveRes.message || 'Limit reached or unavailable.'}`);
        setIsSubmitting(false);
        return;
      }
    }

    // 3. Create authoritative Razorpay Order on server before opening Checkout
    let serverRzpOrder: { razorpayOrderId: string; amount: number; currency: string };
    try {
      serverRzpOrder = await paymentService.createRazorpayOrder({
        orderId: pendingOrder.id,
        amount: pendingOrder.total,
      });
    } catch (err: any) {
      await paymentService.recordPaymentFailure({
        orderId: pendingOrder.id,
        errorCode: 'RAZORPAY_ORDER_CREATE_FAILED',
        errorDescription: err.message,
      });
      alert(`Could not initialize secure payment session: ${err.message}`);
      setIsSubmitting(false);
      return;
    }

    // 4. Launch Razorpay Checkout with server-issued order_id
    const options = {
      key: razorpayKey,
      amount: serverRzpOrder.amount, // Authoritative paise from server
      currency: serverRzpOrder.currency,
      name: 'Rass by Riddhima',
      description: 'Luxury Handcrafted Demi-Fine Jewellery',
      image: '/favicon.svg',
      order_id: serverRzpOrder.razorpayOrderId,
      prefill: {
        name: formData.name,
        email: formData.email,
        contact: formData.phone,
      },
      notes: {
        address: `${formData.address}, ${formData.city}, ${formData.state} - ${formData.pincode}`,
        order_id: pendingOrder.id,
      },
      theme: {
        color: '#A783A2',
      },
      handler: async function (response: any) {
        try {
          if (!response?.razorpay_order_id || !response?.razorpay_payment_id || !response?.razorpay_signature) {
            throw new Error('Incomplete Razorpay callback payload (missing order_id, payment_id, or signature).');
          }

          // 5. Server-authoritative HMAC-SHA256 + Razorpay API verification
          const verifyResult = await paymentService.verifyPayment({
            orderId: pendingOrder.id,
            razorpayOrderId: response.razorpay_order_id,
            razorpayPaymentId: response.razorpay_payment_id,
            razorpaySignature: response.razorpay_signature,
          });

          if (verifyResult.success && verifyResult.order) {

            setCompletedOrder(verifyResult.order);
            onOrderComplete(verifyResult.order);
            setIsSubmitting(false);

            confetti({
              particleCount: 130,
              spread: 90,
              origin: { y: 0.6 },
              colors: ['#A783A2', '#C8D4C1', '#B49A6C', '#FAF8F5'],
            });
          } else {
            throw new Error(verifyResult.error || 'Payment signature verification failed.');
          }
        } catch (err: any) {
          alert(`Payment verification failed: ${err.message}. Order has NOT been confirmed.`);
          setIsSubmitting(false);
        }
      },
      modal: {
        ondismiss: async function () {
          await paymentService.recordPaymentFailure({
            orderId: pendingOrder.id,
            errorDescription: 'Customer closed payment window without completing transaction',
          });
          setIsSubmitting(false);
        },
      },
    };

    try {
      const rzp = new (window as any).Razorpay(options);
      rzp.on('payment.failed', async function (response: any) {
        await paymentService.recordPaymentFailure({
          orderId: pendingOrder.id,
          errorCode: response.error?.code,
          errorDescription: response.error?.description,
        });
        alert(`Payment failed: ${response.error?.description || 'Transaction unsuccessful'}`);
        setIsSubmitting(false);
      });
      rzp.open();
    } catch (err: any) {
      await paymentService.recordPaymentFailure({
        orderId: pendingOrder.id,
        errorDescription: `Launch error: ${err.message}`,
      });
      alert(`Failed to open Razorpay payment interface: ${err.message}`);
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto font-sans" role="dialog" aria-modal="true">
      {/* Backdrop */}
      <div 
        className="fixed inset-0 bg-[#292624]/60 backdrop-blur-xs transition-opacity duration-300" 
        onClick={handleClose} 
      />

      <div className="min-h-full flex items-center justify-center p-3 sm:p-6 lg:p-8">
        <div className="relative bg-[#FAF8F5] rounded-[16px] max-w-3xl w-full overflow-hidden shadow-[0_25px_60px_rgba(41,38,36,0.3)] border border-[#E7E0DA] my-4 sm:my-8 animate-fadeIn">
          
          {/* Header */}
          <div className="px-5 py-4 sm:px-6 sm:py-5 bg-white border-b border-[#E7E0DA] flex items-center justify-between">
            <div className="flex items-center space-x-2.5">
              <div className="w-8 h-8 rounded-full bg-[#FAF8F5] border border-[#E7E0DA] flex items-center justify-center text-[#A783A2]">
                <Lock className="w-4 h-4 stroke-[2]" />
              </div>
              <div>
                <h2 className="font-sans text-[17px] sm:text-[20px] text-[#292624] font-semibold tracking-tight leading-none">
                  {completedOrder ? 'Order Confirmed' : 'Secure Checkout'}
                </h2>
                <p className="text-[11px] text-[#8C827A] mt-1 font-normal">
                  256-bit Encrypted SSL • 100% Insured Delivery
                </p>
              </div>
            </div>

            <button
              onClick={handleClose}
              className="w-8 h-8 rounded-full border border-[#E7E0DA] hover:border-[#A783A2] hover:bg-[#FAF8F5] text-[#77716F] hover:text-[#292624] flex items-center justify-center transition-all"
              aria-label="Close checkout"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {completedOrder ? (
            /* Order Success State (All font-sans) */
            <div className="p-6 sm:p-10 text-center space-y-6">
              <div className="w-16 h-16 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 mx-auto flex items-center justify-center shadow-xs">
                <CheckCircle className="w-9 h-9" />
              </div>

              <div>
                <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#A783A2] block mb-1">
                  Thank You For Your Patronage
                </span>
                <h3 className="font-sans text-[24px] sm:text-[30px] text-[#292624] mb-2 font-semibold tracking-tight">
                  Your piece is in the making.
                </h3>
                <p className="text-[13px] text-[#77716F] max-w-md mx-auto leading-relaxed font-normal">
                  Your order <strong className="font-semibold text-[#292624]">{completedOrder.id}</strong> has been confirmed. Our master karigars are preparing your piece with hallmarked packaging.
                </p>
              </div>

              {/* Order Receipt Box */}
              {(() => {
                const accessToken = orderService.getOrderToken(completedOrder.id);
                const orderSnapshots = (completedOrder.itemSnapshots && completedOrder.itemSnapshots.length > 0)
                  ? completedOrder.itemSnapshots
                  : (Array.isArray(completedOrder.items) && completedOrder.items.length > 0)
                    ? completedOrder.items.map(i => ({
                        productTitle: i?.product?.name || 'Jewellery Design',
                        sku: i?.product?.sku || 'RASS-SKU',
                        variantName: i?.selectedSize || 'Standard',
                        imageUrl: i?.product?.cleanImage || i?.product?.image || '/images/cat_rings.png',
                        unitPrice: i?.product?.price || 0,
                        quantity: i?.quantity || 1,
                        lineSubtotal: (i?.product?.price || 0) * (i?.quantity || 1),
                      }))
                    : [];

                return (
                  <div className="bg-white p-5 sm:p-6 rounded-[14px] border border-[#E7E0DA] text-left text-xs space-y-3.5 max-w-lg mx-auto shadow-sm font-sans">
                    {/* Order ID, Tracking Token & Status */}
                    <div className="flex flex-wrap justify-between items-start gap-2 border-b border-[#E7E0DA] pb-3">
                      <div className="space-y-2">
                        <div>
                          <span className="text-[#8C827A] text-[11px] font-medium block">Order ID</span>
                          <div className="flex items-center space-x-1.5 mt-0.5">
                            <span className="font-mono font-bold text-[#292624] bg-[#FAF8F5] px-2.5 py-0.5 rounded border border-[#E7E0DA] text-[13px]">
                              {completedOrder.id}
                            </span>
                            <button
                              type="button"
                              onClick={handleCopyToken}
                              className="p-1 rounded border border-[#E7E0DA] bg-white hover:bg-[#FAF8F5] text-[#77716F] hover:text-[#292624] transition-colors cursor-pointer inline-flex items-center gap-1"
                              title="Copy Order ID"
                            >
                              {copiedToken ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                                  <span className="text-[10px] text-emerald-700 font-medium">Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5" />
                                  <span className="text-[10px]">Copy</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>

                        {accessToken && (
                          <div>
                            <span className="text-[#8C827A] text-[10.5px] font-medium block">Verification Token (save for tracking)</span>
                            <div className="flex items-center space-x-1.5 mt-0.5">
                              <span className="font-mono text-[#5C5652] bg-[#FAF8F5] px-2 py-0.5 rounded border border-[#E7E0DA] text-[11px] max-w-[190px] truncate">
                                {accessToken}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard.writeText(accessToken);
                                  setCopiedAccessToken(true);
                                  setTimeout(() => setCopiedAccessToken(false), 2000);
                                }}
                                className="p-1 rounded border border-[#E7E0DA] bg-white hover:bg-[#FAF8F5] text-[#77716F] hover:text-[#292624] transition-colors cursor-pointer inline-flex items-center gap-1"
                                title="Copy Verification Token"
                              >
                                {copiedAccessToken ? (
                                  <>
                                    <Check className="w-3 h-3 text-emerald-600" />
                                    <span className="text-[10px] text-emerald-700 font-medium">Copied</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3 h-3" />
                                    <span className="text-[10px]">Copy</span>
                                  </>
                                )}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="text-right">
                        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[10.5px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
                          <CheckCircle2 className="w-3 h-3 mr-1 text-emerald-600" />
                          Payment Confirmed
                        </span>
                        {completedOrder.razorpayPaymentId && (
                          <span className="block font-mono text-[9.5px] text-[#8C827A] mt-0.5">
                            {completedOrder.razorpayPaymentId}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Patron Details */}
                    <div className="flex justify-between items-start border-b border-[#E7E0DA] pb-3">
                      <div>
                        <span className="text-[#8C827A] text-[11px] font-medium block">Client Details:</span>
                        <span className="font-semibold text-[#292624] text-[12.5px] block">{completedOrder.customerName}</span>
                        <span className="text-[11px] text-[#77716F] block">{completedOrder.phone}</span>
                        <span className="text-[11px] text-[#77716F] block">{completedOrder.email}</span>
                      </div>
                      <div className="text-right max-w-[220px]">
                        <span className="text-[#8C827A] text-[11px] font-medium block">Delivering To:</span>
                        <span className="text-[#292624] text-[11px] leading-snug block">
                          {completedOrder.shippingAddress}, {completedOrder.city}, {completedOrder.state} - {completedOrder.pincode}
                        </span>
                      </div>
                    </div>

                    {/* Purchased Products Snapshot */}
                    <div className="border-b border-[#E7E0DA] pb-3 space-y-2">
                      <div className="flex justify-between items-center">
                        <span className="text-[#8C827A] font-semibold text-[11px] uppercase tracking-wider">
                          Purchased Pieces ({orderSnapshots.length})
                        </span>
                        <span className="text-[#8C827A] text-[10.5px]">Price &amp; Details</span>
                      </div>

                      <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                        {orderSnapshots.map((snap, idx) => (
                          <div key={idx} className="flex items-center justify-between p-2 rounded-lg bg-[#FAF8F5] border border-[#E7E0DA]/80">
                            <div className="flex items-center space-x-2.5 min-w-0">
                              <img
                                src={getOptimizedImageUrl(snap.imageUrl || '/images/cat_rings.png')}
                                alt={snap.productTitle}
                                loading="lazy"
                                decoding="async"
                                onError={(e) => handleImageError(e, snap.imageUrl || '/images/cat_rings.png')}
                                className="w-10 h-10 rounded object-cover border border-[#E7E0DA] bg-white shrink-0"
                              />
                              <div className="text-left min-w-0">
                                <p className="font-semibold text-[#292624] text-[11.5px] truncate max-w-[200px]">
                                  {snap.productTitle}
                                </p>
                                <p className="text-[10px] text-[#77716F] truncate">
                                  SKU: {snap.sku} • {snap.variantName} • Qty: {snap.quantity}
                                </p>
                              </div>
                            </div>
                            <span className="font-semibold text-[#292624] text-xs font-mono shrink-0 ml-2">
                              ₹{snap.lineSubtotal.toLocaleString('en-IN')}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Financial Summary */}
                    <div className="space-y-1.5 pt-1">
                      <div className="flex justify-between items-center text-[#77716F] text-[11.5px]">
                        <span>Merchandise Subtotal:</span>
                        <span className="font-mono text-[#292624]">₹{completedOrder.subtotal.toLocaleString('en-IN')}</span>
                      </div>

                      {completedOrder.discount > 0 && (
                        <div className="flex justify-between items-center text-emerald-800 text-[11.5px]">
                          <span>Discount Applied ({completedOrder.appliedCoupon || 'Promotion'}):</span>
                          <span className="font-mono font-medium">-₹{completedOrder.discount.toLocaleString('en-IN')}</span>
                        </div>
                      )}

                      <div className="flex justify-between items-center text-[#77716F] text-[11.5px]">
                        <span>Insured Express Shipping:</span>
                        <span className="font-mono text-emerald-800 font-medium">
                          {completedOrder.shippingFee === 0 ? 'COMPLIMENTARY' : `₹${completedOrder.shippingFee}`}
                        </span>
                      </div>

                      <div className="flex justify-between items-center pt-2 border-t border-[#E7E0DA]">
                        <span className="text-[13px] font-bold text-[#292624]">Total Amount Paid:</span>
                        <span className="font-sans text-[17px] font-bold text-[#292624] font-mono">
                          ₹{completedOrder.total.toLocaleString('en-IN')}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Reassurance */}
              <div className="text-[11.5px] text-[#8C827A] flex items-center justify-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#A783A2]" />
                <span>Invoice and Certificate of Authenticity sent to {completedOrder.email}</span>
              </div>

              <div className="pt-2 flex flex-col sm:flex-row flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={async () => {
                    const { PDFService } = await import('../services/pdfService');
                    PDFService.downloadInvoice(completedOrder);
                  }}
                  className="inline-flex items-center space-x-2 px-5 py-3 rounded-full bg-white border border-[#E7E0DA] hover:bg-[#FAF8F5] text-[#292624] text-[12px] font-semibold tracking-[0.08em] uppercase transition-all shadow-xs cursor-pointer"
                >
                  <Download className="w-4 h-4 text-[#A783A2]" />
                  <span>Download Invoice (PDF)</span>
                </button>
                {onTrackOrder && (
                  <button
                    type="button"
                    onClick={() => {
                      const ordId = completedOrder.id;
                      const tok = orderService.getOrderToken(ordId) || completedOrder.email;
                      handleClose();
                      onTrackOrder(ordId, tok);
                    }}
                    className="inline-flex items-center space-x-2 px-5 py-3 rounded-full bg-[#24211E] hover:bg-[#8E6D87] text-white text-[12px] font-semibold tracking-[0.08em] uppercase transition-all shadow-xs cursor-pointer"
                  >
                    <Package className="w-4 h-4 text-[#E7C697]" />
                    <span>Track Order</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-7 py-3 rounded-full bg-[#A783A2] hover:bg-[#966F91] text-white text-[12px] font-semibold tracking-[0.12em] uppercase transition-all shadow-md active:scale-98 cursor-pointer"
                >
                  Continue Shopping
                </button>
              </div>
            </div>
          ) : (
            /* Checkout Form (Pure font-sans) */
            <form onSubmit={handleSubmit} className="p-4 sm:p-7 space-y-6">
              
              {/* Order Items Preview (Collapsible on Mobile, Visible on Desktop) */}
              <div className="bg-white rounded-[12px] border border-[#E7E0DA] overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowItemSummary(!showItemSummary)}
                  className="w-full p-3.5 sm:p-4 flex items-center justify-between text-left hover:bg-[#FAF8F5] transition-colors"
                >
                  <div className="flex items-center space-x-2.5">
                    <Package className="w-4 h-4 text-[#A783A2]" />
                    <span className="text-xs font-semibold uppercase tracking-wider text-[#292624]">
                      Order Summary ({totalItemsCount} {totalItemsCount === 1 ? 'item' : 'items'})
                    </span>
                  </div>
                  <div className="flex items-center space-x-2">
                    <span className="font-sans text-[14.5px] font-semibold text-[#292624]">
                      ₹{total.toLocaleString('en-IN')}
                    </span>
                    {showItemSummary ? (
                      <ChevronUp className="w-4 h-4 text-[#8C827A]" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-[#8C827A]" />
                    )}
                  </div>
                </button>

                {showItemSummary && (
                  <div className="p-4 border-t border-[#E7E0DA] bg-[#FAF8F5]/60 space-y-3 max-h-48 overflow-y-auto divide-y divide-[#E7E0DA]/70">
                    {items.map((item) => {
                      const itemKey = getCartItemKey(item.product.id, item.variantId);
                      const unitPrice = getCartItemUnitPrice(item);
                      return (
                      <div key={itemKey} className="pt-2.5 first:pt-0 flex items-center justify-between text-xs">
                        <div className="flex items-center space-x-3">
                          <img
                            src={getOptimizedImageUrl(item.product.cleanImage || item.product.image)}
                            alt={item.product.name}
                            loading="lazy"
                            decoding="async"
                            onError={(e) => handleImageError(e, item.product.cleanImage || item.product.image)}
                            className="w-10 h-12 rounded-[6px] object-cover bg-white border border-[#E7E0DA]"
                          />
                          <div>
                            <span className="font-sans font-medium text-[#292624] block truncate max-w-[180px] sm:max-w-[280px]">
                              {item.product.name}
                            </span>
                            <span className="text-[10.5px] text-[#8C827A]">
                              Qty: {item.quantity}{item.selectedSize && item.selectedSize !== 'Standard' && !item.selectedSize.startsWith('Standard Doorway') ? ` • ${item.selectedSize}` : ''} • {item.product.categoryDisplay}
                            </span>
                          </div>
                        </div>
                        <span className="font-sans font-semibold text-[#292624]">
                          ₹{(unitPrice * item.quantity).toLocaleString('en-IN')}
                        </span>
                      </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 1. Shipping Details */}
              <div>
                <h3 className="text-[11px] font-semibold tracking-[0.16em] uppercase text-[#8C827A] mb-3 flex items-center space-x-1.5">
                  <span className="w-4 h-4 rounded-full bg-[#A783A2] text-white text-[9px] flex items-center justify-center font-bold">1</span>
                  <span>Shipping & Delivery Details</span>
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-3.5">
                  <div>
                    <label className="block text-[11px] font-medium text-[#292624] mb-1">Full Name</label>
                    <input
                      type="text"
                      name="name"
                      required
                      placeholder="Enter your full name"
                      value={formData.name}
                      onChange={handleInputChange}
                      className="w-full h-11 sm:h-10 px-3.5 rounded-[8px] border border-[#E7E0DA] bg-white text-xs sm:text-[13px] text-[#292624] placeholder:text-[#A8A19C] focus:outline-none focus:border-[#A783A2]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-[#292624] mb-1">Email for Invoice & Tracking</label>
                    <input
                      type="email"
                      name="email"
                      required
                      placeholder="you@example.com"
                      value={formData.email}
                      onChange={handleInputChange}
                      className="w-full h-11 sm:h-10 px-3.5 rounded-[8px] border border-[#E7E0DA] bg-white text-xs sm:text-[13px] text-[#292624] placeholder:text-[#A8A19C] focus:outline-none focus:border-[#A783A2]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-[#292624] mb-1">Mobile (for Delivery OTP & SMS)</label>
                    <input
                      type="tel"
                      name="phone"
                      required
                      placeholder="+91 98765 43210"
                      value={formData.phone}
                      onChange={handleInputChange}
                      className="w-full h-11 sm:h-10 px-3.5 rounded-[8px] border border-[#E7E0DA] bg-white text-xs sm:text-[13px] text-[#292624] placeholder:text-[#A8A19C] focus:outline-none focus:border-[#A783A2]"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-[11px] font-medium text-[#292624]">PIN Code</label>
                      {isPincodeLoading && (
                        <span className="text-[10px] text-[#A783A2] flex items-center gap-1 font-sans">
                          <Loader2 className="w-3 h-3 animate-spin" /> Detecting...
                        </span>
                      )}
                      {pincodeDetected && !isPincodeLoading && formData.city && (
                        <span className="text-[10px] text-emerald-700 font-medium flex items-center gap-1 font-sans">
                          <CheckCircle2 className="w-3 h-3 text-emerald-600" /> Auto-detected
                        </span>
                      )}
                    </div>
                    <div className="relative">
                      <input
                        type="text"
                        name="pincode"
                        inputMode="numeric"
                        maxLength={6}
                        required
                        value={formData.pincode}
                        onChange={handlePincodeChange}
                        placeholder="e.g. 400050"
                        className="w-full h-11 sm:h-10 px-3.5 rounded-[8px] border border-[#E7E0DA] bg-white text-xs sm:text-[13px] text-[#292624] tracking-wider focus:outline-none focus:border-[#A783A2]"
                      />
                      {isPincodeLoading && (
                        <Loader2 className="w-4 h-4 text-[#A783A2] animate-spin absolute right-3 top-1/2 -translate-y-1/2" />
                      )}
                    </div>
                    {pincodeError && (
                      <p className="text-[10.5px] text-red-600 mt-1 font-sans">{pincodeError}</p>
                    )}
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium text-[#292624] mb-1">Street Address, Flat / Villa No.</label>
                    <input
                      type="text"
                      name="address"
                      required
                      placeholder="House / Flat No., Building, Street"
                      value={formData.address}
                      onChange={handleInputChange}
                      className="w-full h-11 sm:h-10 px-3.5 rounded-[8px] border border-[#E7E0DA] bg-white text-xs sm:text-[13px] text-[#292624] placeholder:text-[#A8A19C] focus:outline-none focus:border-[#A783A2]"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-[11px] font-medium text-[#292624]">City</label>
                      {pincodeDetected && formData.city && (
                        <span className="text-[9.5px] text-[#8C827A] uppercase font-sans">Auto-filled</span>
                      )}
                    </div>
                    <input
                      type="text"
                      name="city"
                      required
                      value={formData.city}
                      onChange={handleInputChange}
                      className="w-full h-11 sm:h-10 px-3.5 rounded-[8px] border border-[#E7E0DA] bg-white text-xs sm:text-[13px] text-[#292624] focus:outline-none focus:border-[#A783A2]"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-[11px] font-medium text-[#292624]">State</label>
                      {pincodeDetected && formData.state && (
                        <span className="text-[9.5px] text-[#8C827A] uppercase font-sans">Auto-filled</span>
                      )}
                    </div>
                    <input
                      type="text"
                      name="state"
                      required
                      value={formData.state}
                      onChange={handleInputChange}
                      className="w-full h-11 sm:h-10 px-3.5 rounded-[8px] border border-[#E7E0DA] bg-white text-xs sm:text-[13px] text-[#292624] focus:outline-none focus:border-[#A783A2]"
                    />
                  </div>
                </div>
              </div>

              {/* 2. Payment Method (ONLY SECURE PREPAID, COD REMOVED) */}
              <div>
                <h3 className="text-[11px] font-semibold tracking-[0.16em] uppercase text-[#8C827A] mb-3 flex items-center space-x-1.5">
                  <span className="w-4 h-4 rounded-full bg-[#A783A2] text-white text-[9px] flex items-center justify-center font-bold">2</span>
                  <span>Payment Method</span>
                </h3>

                <div className="p-4 rounded-[12px] border border-[#A783A2] bg-[#E2D5E5]/20 ring-1 ring-[#A783A2]/50 flex items-start space-x-3.5">
                  <div className="w-9 h-9 rounded-full bg-white border border-[#E7E0DA] flex items-center justify-center text-[#A783A2] shrink-0 mt-0.5">
                    <Smartphone className="w-4.5 h-4.5" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#292624]">
                        Razorpay Secure Online Payment
                      </span>
                      <span className="text-[10px] text-emerald-800 font-semibold bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                        Prepaid Only
                      </span>
                    </div>
                    <p className="text-[11px] text-[#77716F] mt-0.5">
                      Pay instantly with UPI (Google Pay, PhonePe, Paytm), Debit/Credit Cards, or NetBanking.
                    </p>
                    <div className="flex items-center gap-2 mt-2 text-[10px] text-[#8C827A]">
                      <span className="px-1.5 py-0.5 rounded bg-white border border-[#E7E0DA]">UPI</span>
                      <span className="px-1.5 py-0.5 rounded bg-white border border-[#E7E0DA]">Cards</span>
                      <span className="px-1.5 py-0.5 rounded bg-white border border-[#E7E0DA]">NetBanking</span>
                      <span className="px-1.5 py-0.5 rounded bg-white border border-[#E7E0DA]">EMI</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* 3. Privilege / Promotional Coupon */}
              <div className="bg-white p-3.5 rounded-[12px] border border-[#E7E0DA]">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#77716F] flex items-center gap-1.5">
                    <Tag className="w-3.5 h-3.5 text-[#A783A2]" />
                    <span>Have a Promotional Code?</span>
                  </span>
                  {appliedCouponCode && (
                    <button
                      type="button"
                      onClick={handleRemoveCoupon}
                      className="text-[11px] text-rose-600 hover:underline font-medium"
                    >
                      Remove
                    </button>
                  )}
                </div>

                {appliedCouponCode ? (
                  <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs flex items-center justify-between">
                    <div className="flex items-center space-x-2">
                      <span className="font-mono font-bold text-emerald-800">{appliedCouponCode}</span>
                      <span className="text-emerald-700">{isApplyingCoupon ? 'Recalculating...' : 'Applied'}</span>
                    </div>
                    <span className="font-bold text-emerald-800">
                      {isApplyingCoupon ? '...' : `-₹${discount.toLocaleString('en-IN')}`}
                    </span>
                  </div>
                ) : (
                  <div className="flex space-x-2">
                    <input
                      type="text"
                      placeholder="e.g. RASS20, WELCOME10"
                      value={couponInput}
                      onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                      className="flex-1 px-3 py-2 rounded-lg border border-[#E7E0DA] bg-[#FAF8F5] text-xs font-mono uppercase focus:outline-none focus:border-[#A783A2]"
                    />
                    <button
                      type="button"
                      disabled={isApplyingCoupon || !couponInput.trim()}
                      onClick={() => handleApplyCoupon(couponInput)}
                      className="px-4 py-2 rounded-lg bg-[#292624] disabled:opacity-40 text-white text-xs font-semibold hover:bg-black uppercase tracking-wider cursor-pointer"
                    >
                      {isApplyingCoupon ? 'Checking...' : 'Apply'}
                    </button>
                  </div>
                )}

                {couponMessage && (
                  <p className={`text-[11px] mt-1.5 ${couponMessage.isError ? 'text-rose-600' : 'text-emerald-700 font-medium'}`}>
                    {couponMessage.text}
                  </p>
                )}
              </div>

              {/* Price Calculation Card (All font-sans) */}
              <div className="p-4 rounded-[12px] bg-white border border-[#E7E0DA] text-xs space-y-2">
                <div className="flex justify-between text-[#77716F]">
                  <span>Items Subtotal ({totalItemsCount} items)</span>
                  <span className="font-sans font-medium text-[#292624]">₹{subtotal.toLocaleString('en-IN')}</span>
                </div>
                {(discount > 0 || (appliedCouponCode && isApplyingCoupon)) && (
                  <div className="flex justify-between text-emerald-800 font-medium">
                    <span>Discount {appliedCouponCode ? `(${appliedCouponCode})` : '(VIP Tier)'}</span>
                    <span className="font-sans">{isApplyingCoupon ? 'Recalculating...' : `-₹${discount.toLocaleString('en-IN')}`}</span>
                  </div>
                )}
                <div className="flex justify-between text-[#77716F]">
                  <span>Insured Express Shipping</span>
                  <span className="text-emerald-800 font-semibold">
                    {shipping === 0 ? 'Complimentary' : `₹${shipping}`}
                  </span>
                </div>
                <div className="flex justify-between text-[15px] font-sans font-bold text-[#292624] pt-2 border-t border-[#E7E0DA]">
                  <span>Total Payable</span>
                  <span className="font-sans text-[17px]">
                    {isApplyingCoupon ? 'Calculating...' : `₹${total.toLocaleString('en-IN')}`}
                  </span>
                </div>
              </div>

              {/* Pay Now Button (Simple, High Trust, Minimal Text) */}
              <div className="pt-2 space-y-2 text-center">
                {items.length === 0 && (
                  <p className="text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                    Items in your bag are no longer available. Please review your bag before checking out.
                  </p>
                )}
                <button
                  type="submit"
                  disabled={isSubmitting || isApplyingCoupon || items.length === 0}
                  className="w-full h-12 sm:h-13 rounded-full bg-[#24211E] hover:bg-black text-white text-[13px] sm:text-[14px] font-sans font-medium tracking-[0.08em] uppercase transition-all shadow-md active:scale-98 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center space-x-2 cursor-pointer"
                >
                  {isSubmitting || isApplyingCoupon ? (
                    <div className="flex items-center space-x-2">
                      <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      <span>{isApplyingCoupon ? 'Updating Coupon...' : 'Processing...'}</span>
                    </div>
                  ) : (
                    <>
                      <Lock className="w-3.5 h-3.5 text-white/80" />
                      <span>Pay ₹{total.toLocaleString('en-IN')}</span>
                    </>
                  )}
                </button>

                <p className="text-[11px] text-[#8C827A] font-sans flex items-center justify-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
                  <span>256-bit encrypted secure checkout</span>
                </p>
              </div>

            </form>
          )}

        </div>
      </div>
    </div>
  );
};
