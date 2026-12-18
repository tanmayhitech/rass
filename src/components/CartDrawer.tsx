import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Trash2,
  ArrowRight,
  Minus,
  Plus,
  ShoppingBag,
  Tag,
  Check,
  ShieldCheck
} from 'lucide-react';
import { CartItem } from '../types';
import { couponService } from '../services/couponService';
import { getOptimizedImageUrl, handleImageError } from '../utils/imageOptimizer';
import {
  computeCartSummary,
  getCartItemKey,
  getCartItemUnitPrice,
  getMaxStockForCartItem,
} from '../utils/cartPricing';

interface CartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  items: CartItem[];
  onUpdateQuantity: (productId: string, quantity: number) => void;
  onRemoveItem: (productId: string) => void;
  onCheckout: () => void;
  onViewCart?: () => void;
  appliedCoupon?: string | null;
  onAppliedCouponChange?: (code: string | null) => void;
}

export const CartDrawer: React.FC<CartDrawerProps> = ({
  isOpen,
  onClose,
  items,
  onUpdateQuantity,
  onRemoveItem,
  onCheckout,
  onViewCart,
  appliedCoupon: propCoupon,
  onAppliedCouponChange,
}) => {
  const [promoCode, setPromoCode] = useState(propCoupon || '');
  const [activeCoupon, setActiveCoupon] = useState<string | null>(propCoupon || null);
  const [discountAmount, setDiscountAmount] = useState(0);
  const [promoError, setPromoError] = useState('');
  const [isApplyingCoupon, setIsApplyingCoupon] = useState(false);
  const validationSeqRef = useRef(0);

  const getCustomerEmailForCoupon = () => {
    try {
      return localStorage.getItem('rass_checkout_email') || undefined;
    } catch {
      return undefined;
    }
  };

  // Silently refresh coupons when bag opens so newly created mobile/admin coupons work immediately
  useEffect(() => {
    if (isOpen) {
      couponService.syncWithSupabase().catch(() => {});
    }
  }, [isOpen]);

  // Lock body scroll when drawer is open
  useEffect(() => {
    if (isOpen) {
      const originalOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = originalOverflow;
      };
    }
  }, [isOpen]);

  const { subtotal, discount, shippingFee, total, totalQuantity } = computeCartSummary({
    items,
    activeCoupon,
    couponDiscount: discountAmount,
  });

  const applyCoupon = async (code: string) => {
    const cleaned = code.trim().toUpperCase();
    if (!cleaned) return;
    const reqId = ++validationSeqRef.current;
    setIsApplyingCoupon(true);
    try {
      const res = await couponService.validateCouponLive({
        code: cleaned,
        subtotal,
        customerEmail: getCustomerEmailForCoupon(),
      });
      if (reqId !== validationSeqRef.current) return;

      if (res.valid) {
        const finalCode = res.coupon?.code || cleaned;
        setActiveCoupon(finalCode);
        setDiscountAmount(res.discountAmount);
        setPromoCode(finalCode);
        setPromoError('');
        onAppliedCouponChange?.(finalCode);
      } else {
        setActiveCoupon(null);
        setDiscountAmount(0);
        setPromoError(res.message);
        onAppliedCouponChange?.(null);
      }
    } finally {
      if (reqId === validationSeqRef.current) {
        setIsApplyingCoupon(false);
      }
    }
  };

  // Sync incoming coupon from Welcome Offer / CartView / App
  useEffect(() => {
    const incoming = (propCoupon || '').trim().toUpperCase();
    if (incoming && subtotal > 0 && incoming !== activeCoupon) {
      applyCoupon(incoming);
    } else if (!incoming && activeCoupon) {
      setActiveCoupon(null);
      setDiscountAmount(0);
      setPromoCode('');
      setPromoError('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [propCoupon, isOpen]);

  // Recalculate and re-verify coupon eligibility whenever subtotal changes
  useEffect(() => {
    if (activeCoupon && subtotal > 0) {
      applyCoupon(activeCoupon);
    } else if (subtotal <= 0 && activeCoupon) {
      validationSeqRef.current += 1;
      setActiveCoupon(null);
      setDiscountAmount(0);
      setPromoCode('');
      setPromoError('');
      onAppliedCouponChange?.(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subtotal]);

  if (!isOpen) return null;

  const handleCouponSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!promoCode.trim() || isApplyingCoupon) return;
    applyCoupon(promoCode);
  };

  const handleRemoveCoupon = () => {
    validationSeqRef.current += 1;
    setActiveCoupon(null);
    setDiscountAmount(0);
    setPromoCode('');
    setPromoError('');
    onAppliedCouponChange?.(null);
  };

  return (
    <div 
      className="fixed inset-0 z-50 overflow-hidden flex justify-end" 
      role="dialog" 
      aria-modal="true"
      aria-labelledby="bag-heading"
    >
      {/* 1. Backdrop */}
      <div 
        className="fixed inset-0 bg-black/45 backdrop-blur-[2px] transition-opacity duration-300 animate-fadeIn" 
        onClick={onClose} 
      />

      {/* 2. Slide-out Drawer Panel */}
      <div className="relative w-full sm:w-[440px] bg-[#FAF8F5] shadow-[-16px_0_48px_rgba(20,18,16,0.16)] flex flex-col justify-between h-full border-l border-[#E7E0DA] z-10 animate-slideLeft">
        
        {/* Header */}
        <div className="px-5 py-4 sm:px-6 sm:py-5 border-b border-[#EAE3DC] bg-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <h2 id="bag-heading" className="font-playfair text-[21px] sm:text-[23px] text-[#1A1715] font-medium tracking-tight">
              Shopping Bag
            </h2>
            {totalQuantity > 0 && (
              <span className="font-sans text-[11px] font-medium text-[#68605A] bg-[#F5F1EC] px-2.5 py-0.5 rounded-full border border-[#E7E0DA]/80 tabular-nums">
                {totalQuantity} {totalQuantity === 1 ? 'piece' : 'pieces'}
              </span>
            )}
          </div>

          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full border border-[#E7E0DA] bg-[#FAF8F5] hover:border-[#1A1715] hover:bg-white flex items-center justify-center text-[#68605A] hover:text-[#1A1715] transition-all active:scale-90 cursor-pointer"
            aria-label="Close shopping bag"
          >
            <X className="w-4 h-4 stroke-[1.8]" />
          </button>
        </div>

        {/* Body: Items or Empty */}
        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5 space-y-3 overscroll-contain">
          {items.length === 0 ? (
            <div className="h-full min-h-[340px] flex flex-col items-center justify-center text-center py-14 px-6">
              <div className="w-16 h-16 rounded-full bg-white border border-[#E7E0DA] flex items-center justify-center text-[#8E6D87] mb-5 shadow-2xs">
                <ShoppingBag className="w-7 h-7 stroke-[1.4]" />
              </div>
              <p className="font-playfair text-[21px] text-[#1A1715] mb-2 font-medium">
                Your bag is empty
              </p>
              <p className="text-[13px] text-[#77716F] mb-7 max-w-[260px] leading-relaxed font-sans font-normal">
                Discover handcrafted pieces curated with fine pearls, gemstones, and artisan finishes.
              </p>
              <button
                onClick={onClose}
                className="px-8 py-3.5 rounded-full bg-[#1A1715] hover:bg-black text-white text-[11px] font-sans font-semibold tracking-[0.14em] uppercase transition-all shadow-sm active:scale-98 cursor-pointer"
              >
                Explore Collection
              </button>
            </div>
          ) : (
            items.map((item) => {
              const itemKey = getCartItemKey(item.product.id, item.variantId);
              const unitPrice = getCartItemUnitPrice(item);
              const maxStock = getMaxStockForCartItem(item);
              return (
              <div
                key={itemKey}
                className="p-3.5 bg-white rounded-2xl border border-[#EAE3DC] shadow-[0_2px_10px_rgba(26,23,21,0.03)] flex gap-3.5 items-stretch group transition-all duration-200 hover:border-[#D5C9BD] hover:shadow-[0_4px_16px_rgba(26,23,21,0.06)]"
              >
                {/* Thumbnail */}
                <div className="w-[82px] h-[98px] rounded-xl bg-[#F4F1EC] border border-[#EAE3DC]/80 overflow-hidden shrink-0">
                  <img
                    src={getOptimizedImageUrl(item.product.cleanImage || item.product.image)}
                    alt={item.product.name}
                    loading="lazy"
                    decoding="async"
                    onError={(e) => handleImageError(e, item.product.cleanImage || item.product.image)}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                </div>

                {/* Details */}
                <div className="flex-1 min-w-0 flex flex-col justify-between py-0.5">
                  <div>
                    <div className="flex items-start justify-between gap-2.5">
                      <h3 className="font-sans text-[13.5px] sm:text-[14px] text-[#1A1715] font-semibold leading-snug line-clamp-2">
                        {item.product.name}
                      </h3>
                      <button
                        onClick={() => onRemoveItem(itemKey)}
                        className="text-[#A89F96] hover:text-[#C53030] hover:bg-[#FDF2F2] rounded-lg transition-colors p-1.5 -mr-1.5 -mt-1 cursor-pointer active:scale-90 shrink-0"
                        aria-label={`Remove ${item.product.name}`}
                        title="Remove piece"
                      >
                        <Trash2 className="w-3.5 h-3.5 stroke-[1.8]" />
                      </button>
                    </div>

                    <p className="text-[11px] text-[#7A726B] font-sans mt-1 truncate">
                      {item.product.categoryDisplay}{item.product.metal ? ` · ${item.product.metal}` : ''}
                    </p>
                    {item.selectedSize && (
                      <span className="inline-block text-[10px] font-medium font-sans text-[#5C544E] bg-[#FAF8F5] border border-[#E7E0DA] px-2 py-0.5 rounded-md mt-1.5">
                        Size {item.selectedSize}
                      </span>
                    )}
                  </div>

                  <div className="flex items-end justify-between pt-3 mt-auto">
                    {/* Quantity Stepper */}
                    <div className="inline-flex items-center border border-[#E7E0DA] rounded-full bg-[#FAF8F5] p-0.5">
                      <button
                        onClick={() => {
                          if (item.quantity > 1) {
                            onUpdateQuantity(itemKey, item.quantity - 1);
                          } else {
                            onRemoveItem(itemKey);
                          }
                        }}
                        className="w-6 h-6 rounded-full flex items-center justify-center text-[#68605A] hover:text-[#1A1715] hover:bg-white transition-all active:scale-90 cursor-pointer"
                        aria-label="Decrease quantity"
                      >
                        <Minus className="w-3 h-3 stroke-[2.2]" />
                      </button>
                      <span className="min-w-[24px] px-1 text-center font-sans font-semibold text-[12px] text-[#1A1715] tabular-nums">
                        {item.quantity}
                      </span>
                      <button
                        onClick={() => onUpdateQuantity(itemKey, item.quantity + 1)}
                        disabled={item.quantity >= maxStock}
                        className="w-6 h-6 rounded-full flex items-center justify-center text-[#68605A] hover:text-[#1A1715] hover:bg-white disabled:opacity-35 transition-all active:scale-90 cursor-pointer disabled:cursor-not-allowed"
                        aria-label="Increase quantity"
                      >
                        <Plus className="w-3 h-3 stroke-[2.2]" />
                      </button>
                    </div>

                    {/* Price */}
                    <div className="text-right tabular-nums">
                      <span className="font-sans text-[14.5px] sm:text-[15.5px] font-semibold text-[#1A1715] block leading-none">
                        ₹{(unitPrice * item.quantity).toLocaleString('en-IN')}
                      </span>
                      {item.quantity > 1 && (
                        <span className="text-[10.5px] text-[#8C827A] font-sans block mt-1">
                          ₹{unitPrice.toLocaleString('en-IN')} each
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
              );
            })
          )}
        </div>

        {/* Footer with Coupon & Summary */}
        {items.length > 0 && (
          <div className="px-5 py-4 sm:px-6 sm:py-5 border-t border-[#EAE3DC] bg-white shadow-[0_-10px_30px_rgba(26,23,21,0.05)] space-y-4 shrink-0">
            
            {/* Coupon Input */}
            <div>
              {activeCoupon ? (
                <div className="flex items-center justify-between px-3.5 py-2.5 bg-[#F4FBF7] rounded-xl border border-emerald-200/80 text-xs font-sans">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-6 h-6 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                      <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                    </div>
                    <div className="min-w-0">
                      <span className="font-semibold text-[#1A1715] text-[12px] tracking-wide block leading-tight truncate">
                        {activeCoupon}{' '}
                        <span className="text-emerald-700">
                          {isApplyingCoupon ? '(Recalculating...)' : `(-₹${discount.toLocaleString('en-IN')})`}
                        </span>
                      </span>
                      <span className="text-[10.5px] text-emerald-700/90 font-medium">
                        {isApplyingCoupon ? 'Checking updated eligibility...' : 'Promo code applied'}
                      </span>
                    </div>
                  </div>
                  <button
                    onClick={handleRemoveCoupon}
                    className="text-[#68605A] hover:text-[#1A1715] text-[11px] font-medium px-2 py-1 rounded-md hover:bg-white/70 transition-colors cursor-pointer shrink-0"
                  >
                    Remove
                  </button>
                </div>
              ) : (
                <div>
                  <form
                    onSubmit={handleCouponSubmit}
                    className={`flex items-center p-1 rounded-xl border transition-colors ${
                      promoError
                        ? 'border-red-300 bg-red-50/40 focus-within:border-red-500'
                        : 'border-[#E7E0DA] bg-[#FAF8F5] focus-within:border-[#1A1715] focus-within:bg-white'
                    }`}
                  >
                    <Tag className="w-3.5 h-3.5 text-[#9C948C] ml-2.5 shrink-0" />
                    <input
                      type="text"
                      value={promoCode}
                      onChange={(e) => {
                        setPromoCode(e.target.value);
                        if (promoError) setPromoError('');
                      }}
                      placeholder="Promo code"
                      className="flex-1 h-8 px-2.5 bg-transparent text-[12px] font-sans uppercase tracking-wider text-[#1A1715] placeholder:text-[#9C948C] placeholder:normal-case placeholder:tracking-normal focus:outline-none min-w-0"
                    />
                    <button
                      type="submit"
                      disabled={!promoCode.trim() || isApplyingCoupon}
                      className="px-4 h-8 rounded-lg bg-[#1A1715] hover:bg-black disabled:bg-[#EAE3DC] disabled:text-[#8C827A] text-white text-[10.5px] font-sans font-semibold tracking-[0.1em] uppercase transition-colors shrink-0 cursor-pointer disabled:cursor-not-allowed"
                    >
                      {isApplyingCoupon ? 'Checking...' : 'Apply'}
                    </button>
                  </form>
                  {promoError && (
                    <p className="text-[11px] font-sans text-red-600 mt-1.5 pl-1">{promoError}</p>
                  )}
                </div>
              )}
            </div>

            {/* Price Summary */}
            <div className="space-y-2 text-xs font-sans tabular-nums">
              <div className="flex justify-between items-center text-[#7A726B]">
                <span className="text-[11.5px] tracking-wide">Subtotal</span>
                <span className="font-medium text-[#1A1715] text-[13.5px]">
                  ₹{subtotal.toLocaleString('en-IN')}
                </span>
              </div>

              {(discount > 0 || (activeCoupon && isApplyingCoupon)) && (
                <div className="flex justify-between items-center text-emerald-700 font-medium">
                  <span className="text-[11.5px] tracking-wide">
                    {activeCoupon ? `Discount (${activeCoupon})` : 'VIP Privilege (10% above ₹30,000)'}
                  </span>
                  <span className="font-semibold text-[13.5px]">
                    {isApplyingCoupon ? 'Recalculating...' : `-₹${discount.toLocaleString('en-IN')}`}
                  </span>
                </div>
              )}

              <div className="flex justify-between items-center text-[#7A726B]">
                <span className="text-[11.5px] tracking-wide">Shipping</span>
                <span className="font-medium text-[#1A1715] text-[12.5px]">
                  {shippingFee === 0 ? 'Complimentary' : `₹${shippingFee}`}
                </span>
              </div>

              <div className="flex justify-between items-baseline text-[#1A1715] pt-3 mt-1 border-t border-[#EAE3DC]">
                <span className="text-[12px] uppercase tracking-[0.1em] font-semibold text-[#5C544E]">
                  Total Payable
                </span>
                <span className="font-sans text-[19px] font-bold text-[#1A1715] tracking-tight">
                  {isApplyingCoupon ? 'Calculating...' : `₹${total.toLocaleString('en-IN')}`}
                </span>
              </div>
            </div>

            {/* Checkout Button */}
            <button
              disabled={isApplyingCoupon}
              onClick={() => {
                if (isApplyingCoupon) return;
                onClose();
                onCheckout();
              }}
              className="group w-full h-12 sm:h-[52px] rounded-full bg-[#1A1715] hover:bg-black disabled:opacity-60 text-white text-[12px] sm:text-[12.5px] font-sans font-semibold tracking-[0.13em] uppercase transition-all shadow-[0_6px_20px_rgba(26,23,21,0.2)] hover:shadow-[0_8px_26px_rgba(26,23,21,0.28)] active:scale-[0.985] flex items-center justify-center gap-2.5 cursor-pointer disabled:cursor-wait"
            >
              <span>{isApplyingCoupon ? 'Updating Total...' : 'Proceed to Checkout'}</span>
              {!isApplyingCoupon && (
                <>
                  <span className="text-white/40">•</span>
                  <span className="tabular-nums">₹{total.toLocaleString('en-IN')}</span>
                </>
              )}
              <ArrowRight className="w-4 h-4 stroke-[2] transition-transform duration-200 group-hover:translate-x-0.5" />
            </button>

            {/* View Full Bag & Trust Strip */}
            <div className="pt-1 space-y-2.5 text-center">
              {onViewCart && (
                <button
                  onClick={() => {
                    onClose();
                    onViewCart();
                  }}
                  className="w-full py-2 rounded-full border border-[#E7E0DA] bg-[#FAF8F5] hover:bg-[#F3EDE5] hover:border-[#D5C9BD] text-[11px] font-sans font-medium tracking-[0.1em] uppercase text-[#4A433E] hover:text-[#1A1715] transition-all cursor-pointer"
                >
                  View Full Bag &amp; Check Pincode →
                </button>
              )}
              <div className="flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-xl bg-[#FAF8F5]/80 border border-[#EAE3DC]/70 text-[11px] font-sans text-[#68605A]">
                <ShieldCheck className="w-3.5 h-3.5 text-[#8E6D87] stroke-[1.8] shrink-0" />
                <span>100% Insured Delivery • Tamper-proof Packaging</span>
              </div>
            </div>
          </div>
        )}

      </div>
    </div>
  );
};

