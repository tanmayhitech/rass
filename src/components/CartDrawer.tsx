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
  ShieldCheck,
  Lock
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

                    {(() => {
                      const activeVars = (item.product.variants || []).filter((v) => v.isActive !== false);
                      const cleanedSize = String(item.selectedSize || '').trim();
                      const showVariantPill =
                        activeVars.length > 1 &&
                        cleanedSize &&
                        cleanedSize.toLowerCase() !== 'standard' &&
                        !cleanedSize.toLowerCase().startsWith('standard doorway');
                      return showVariantPill ? (
                        <span className="inline-block text-[10px] font-medium font-sans text-[#5C544E] bg-[#FAF8F5] border border-[#E7E0DA] px-2 py-0.5 rounded-md mt-1.5">
                          {cleanedSize}
                        </span>
                      ) : null;
                    })()}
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

        {/* Footer: Luxury Checkout Summary */}
        {items.length > 0 && (
          <div className="px-5 pt-4 pb-5 sm:px-6 sm:pt-5 sm:pb-6 border-t border-[#E6DFD6] bg-white shadow-[0_-12px_36px_rgba(24,20,16,0.06)] space-y-4 shrink-0">
            
            {/* 1. Sleek Minimal Promo Row */}
            <div>
              {activeCoupon ? (
                <div className="flex items-center justify-between px-3 py-2 bg-[#F4F9F5] rounded-lg border border-emerald-200/75 text-xs font-sans">
                  <div className="flex items-center gap-2 min-w-0">
                    <Check className="w-3.5 h-3.5 text-emerald-700 stroke-[2.5] shrink-0" />
                    <span className="font-semibold text-[#1A1715] text-[11.5px] tracking-wide truncate">
                      {activeCoupon}
                    </span>
                    <span className="text-emerald-700 font-medium text-[11.5px] shrink-0">
                      {isApplyingCoupon ? 'Updating...' : `−₹${discount.toLocaleString('en-IN')}`}
                    </span>
                  </div>
                  <button
                    onClick={handleRemoveCoupon}
                    className="text-[#78716A] hover:text-[#1A1715] text-[11px] font-medium underline underline-offset-2 transition-colors cursor-pointer shrink-0 ml-2"
                  >
                    Remove
                  </button>
                </div>
              ) : (
                <div>
                  <form
                    onSubmit={handleCouponSubmit}
                    className={`flex items-center h-9 px-2.5 rounded-lg border transition-colors ${
                      promoError
                        ? 'border-red-300 bg-red-50/30 focus-within:border-red-500'
                        : 'border-[#E6DFD6] bg-[#FAF8F5] focus-within:border-[#1A1715] focus-within:bg-white'
                    }`}
                  >
                    <Tag className="w-3.5 h-3.5 text-[#9C948C] shrink-0" />
                    <input
                      type="text"
                      value={promoCode}
                      onChange={(e) => {
                        setPromoCode(e.target.value);
                        if (promoError) setPromoError('');
                      }}
                      placeholder="Have a promo code?"
                      className="flex-1 h-full px-2.5 bg-transparent text-[11.5px] font-sans uppercase tracking-wider text-[#1A1715] placeholder:text-[#8E867E] placeholder:normal-case placeholder:tracking-normal focus:outline-none min-w-0"
                    />
                    <button
                      type="submit"
                      disabled={!promoCode.trim() || isApplyingCoupon}
                      className="text-[10.5px] font-sans font-semibold tracking-[0.12em] uppercase px-2.5 py-1 rounded-md transition-colors shrink-0 cursor-pointer disabled:cursor-not-allowed text-white bg-[#1A1715] hover:bg-black disabled:bg-transparent disabled:text-[#A89F96]"
                    >
                      {isApplyingCoupon ? '...' : 'Apply'}
                    </button>
                  </form>
                  {promoError && (
                    <p className="text-[11px] font-sans text-red-600 mt-1.5 pl-0.5">{promoError}</p>
                  )}
                </div>
              )}
            </div>

            {/* 2. Clean Editorial Order Ledger */}
            <div className="space-y-2 text-xs font-sans tabular-nums">
              <div className="flex justify-between items-center text-[#78716A]">
                <span className="text-[12px]">Subtotal</span>
                <span className="font-medium text-[#1A1715] text-[13px]">
                  ₹{subtotal.toLocaleString('en-IN')}
                </span>
              </div>

              {(discount > 0 || (activeCoupon && isApplyingCoupon)) && (
                <div className="flex justify-between items-center text-emerald-700 font-medium">
                  <span className="text-[12px]">
                    {activeCoupon ? `Promo (${activeCoupon})` : 'VIP Privilege'}
                  </span>
                  <span className="font-semibold text-[13px]">
                    {isApplyingCoupon ? 'Updating...' : `−₹${discount.toLocaleString('en-IN')}`}
                  </span>
                </div>
              )}

              <div className="flex justify-between items-center text-[#78716A]">
                <span className="text-[12px] flex items-center gap-1.5">
                  <span>Shipping</span>
                  {shippingFee > 0 && (
                    <span className="text-[10px] text-[#8E6D87] font-medium">
                      (Free ₹3,999+)
                    </span>
                  )}
                </span>
                <span className={`font-medium text-[12.5px] ${shippingFee === 0 ? 'text-emerald-700' : 'text-[#1A1715]'}`}>
                  {shippingFee === 0 ? 'Complimentary' : `₹${shippingFee}`}
                </span>
              </div>

              <div className="flex items-end justify-between pt-2.5 border-t border-[#ECE5DD]">
                <div>
                  <span className="text-[13px] font-semibold text-[#1A1715] block leading-tight">
                    Total
                  </span>
                  <span className="text-[10px] text-[#8C827A] block mt-0.5">
                    Inclusive of all taxes
                  </span>
                </div>
                <span className="font-sans text-[19px] font-semibold text-[#1A1715] tracking-tight leading-none">
                  {isApplyingCoupon ? 'Calculating...' : `₹${total.toLocaleString('en-IN')}`}
                </span>
              </div>
            </div>

            {/* 3. Single Undeniable Checkout CTA + Minimal Secondary Link */}
            <div className="space-y-3 pt-0.5">
              <button
                disabled={isApplyingCoupon}
                onClick={() => {
                  if (isApplyingCoupon) return;
                  onClose();
                  onCheckout();
                }}
                className="group w-full h-12 rounded-full bg-[#1A1715] hover:bg-black disabled:opacity-60 text-white text-[11.5px] font-sans font-semibold tracking-[0.16em] uppercase transition-all shadow-[0_8px_22px_rgba(24,20,16,0.18)] hover:shadow-[0_10px_28px_rgba(24,20,16,0.26)] active:scale-[0.985] flex items-center justify-center gap-2.5 cursor-pointer disabled:cursor-wait hover-sheen"
              >
                <Lock className="w-3.5 h-3.5 text-[#C5A880] shrink-0" />
                <span>{isApplyingCoupon ? 'Updating Total...' : 'Proceed to Checkout'}</span>
                {!isApplyingCoupon && (
                  <>
                    <span className="text-white/35">·</span>
                    <span className="tabular-nums">₹{total.toLocaleString('en-IN')}</span>
                  </>
                )}
                <ArrowRight className="w-3.5 h-3.5 text-[#C5A880] stroke-[2] transition-transform duration-200 group-hover:translate-x-0.5" />
              </button>

              {onViewCart && (
                <div className="text-center">
                  <button
                    onClick={() => {
                      onClose();
                      onViewCart();
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-sans font-medium tracking-[0.06em] text-[#68605A] hover:text-[#1A1715] underline underline-offset-4 decoration-[#D5C9BD] hover:decoration-[#1A1715] transition-colors cursor-pointer"
                  >
                    <span>View Full Bag &amp; Check Pincode</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              )}

              <div className="flex items-center justify-center gap-1.5 pt-1 text-[10.5px] font-sans text-[#8C827A]">
                <ShieldCheck className="w-3.5 h-3.5 text-[#8E6D87] stroke-[1.7] shrink-0" />
                <span>100% Insured Delivery · Tamper-proof Packaging</span>
              </div>
            </div>
          </div>
        )}

      </div>
    </div>
  );
};

