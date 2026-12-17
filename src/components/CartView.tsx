import React, { useState, useEffect, useRef } from 'react';
import { 
  Trash2, 
  ArrowLeft, 
  Minus, 
  Plus, 
  ShoppingBag, 
  ShieldCheck, 
  ArrowRight,
  MapPin,
  CheckCircle2,
  Truck,
  Loader2,
  AlertCircle
} from 'lucide-react';
import { CartItem } from '../types';
import { pincodeService, PincodeDetails } from '../services/pincodeService';
import { couponService } from '../services/couponService';
import {
  computeCartSummary,
  getCartItemKey,
  getCartItemUnitPrice,
  getMaxStockForCartItem,
} from '../utils/cartPricing';

interface CartViewProps {
  items: CartItem[];
  onUpdateQuantity: (productId: string, quantity: number) => void;
  onRemoveItem: (productId: string) => void;
  onCheckout: () => void;
  onContinueShopping: () => void;
  appliedCoupon?: string | null;
  onAppliedCouponChange?: (code: string | null) => void;
}

export const CartView: React.FC<CartViewProps> = ({
  items,
  onUpdateQuantity,
  onRemoveItem,
  onCheckout,
  onContinueShopping,
  appliedCoupon: propCoupon,
  onAppliedCouponChange,
}) => {
  const [promoCode, setPromoCode] = useState(propCoupon || '');
  const [activeCoupon, setActiveCoupon] = useState<string | null>(propCoupon || null);
  const [discountAmount, setDiscountAmount] = useState(0);
  const [promoError, setPromoError] = useState('');
  const [isApplyingCoupon, setIsApplyingCoupon] = useState(false);
  const validationSeqRef = useRef(0);

  // Delivery PIN Code State & Auto-Detection
  const [pincode, setPincode] = useState<string>(() => {
    try {
      return localStorage.getItem('rass_shipping_pincode') || '400050';
    } catch {
      return '400050';
    }
  });

  const [locationDetails, setLocationDetails] = useState<PincodeDetails | null>(() => {
    try {
      const saved = localStorage.getItem('rass_shipping_location');
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return {
      pincode: '400050',
      city: 'Mumbai',
      state: 'Maharashtra',
      district: 'Mumbai',
      formattedLocation: 'Mumbai, Maharashtra',
    };
  });

  const [isDetecting, setIsDetecting] = useState<boolean>(false);
  const [pincodeError, setPincodeError] = useState<string>('');

  const handlePincodeLookup = async (codeToLookup: string) => {
    const clean = pincodeService.sanitize(codeToLookup);
    if (clean.length !== 6) {
      setPincodeError('Please enter a 6-digit PIN code');
      setLocationDetails(null);
      return;
    }

    setIsDetecting(true);
    setPincodeError('');
    const res = await pincodeService.lookup(clean);
    setIsDetecting(false);

    if (res.success && res.data) {
      setLocationDetails(res.data);
      setPincodeError('');
      try {
        localStorage.setItem('rass_shipping_pincode', clean);
        localStorage.setItem('rass_shipping_city', res.data.city);
        localStorage.setItem('rass_shipping_state', res.data.state);
        localStorage.setItem('rass_shipping_location', JSON.stringify(res.data));
      } catch {
        // ignore storage errors
      }
    } else {
      setLocationDetails(null);
      setPincodeError(res.error || 'Unable to detect location for this PIN code');
    }
  };

  const handlePincodeInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = pincodeService.sanitize(e.target.value);
    setPincode(val);
    if (val.length === 6) {
      handlePincodeLookup(val);
    } else {
      if (val.length === 0) {
        setLocationDetails(null);
        setPincodeError('');
      } else {
        setPincodeError('');
      }
    }
  };

  const { subtotal, discount, shippingFee, total, totalQuantity } = computeCartSummary({
    items,
    activeCoupon,
    couponDiscount: discountAmount,
  });

  const getCustomerEmailForCoupon = () => {
    try {
      return localStorage.getItem('rass_checkout_email') || undefined;
    } catch {
      return undefined;
    }
  };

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
  }, [propCoupon]);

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
    <div className="bg-[#FAF8F5] min-h-screen py-10 sm:py-16">
      <div className="max-w-[1060px] mx-auto px-4 sm:px-6">
        
        {/* Back Link */}
        <button 
          onClick={onContinueShopping}
          className="inline-flex items-center space-x-2 text-[11px] font-sans font-medium uppercase tracking-[0.16em] text-[#8C827A] hover:text-[#292624] transition-colors mb-6 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Continue Shopping</span>
        </button>

        {/* Title */}
        <div className="border-b border-[#E7E0DA] pb-6 mb-8 flex items-baseline justify-between">
          <div className="flex items-center space-x-3">
            <h1 className="font-playfair text-[30px] sm:text-[38px] text-[#292624] font-medium tracking-tight">
              Shopping Bag
            </h1>
            {totalQuantity > 0 && (
              <span className="font-sans text-[11.5px] font-semibold text-[#77716F] bg-white border border-[#E7E0DA] px-2.5 py-0.5 rounded-full">
                {totalQuantity} {totalQuantity === 1 ? 'piece' : 'pieces'}
              </span>
            )}
          </div>
        </div>

        {items.length === 0 ? (
          /* Empty State */
          <div className="text-center py-20 border border-[#E7E0DA] rounded-[12px] bg-white p-8 max-w-lg mx-auto shadow-2xs">
            <div className="w-16 h-16 rounded-full bg-[#FAF8F5] border border-[#E7E0DA] flex items-center justify-center text-[#A783A2] mx-auto mb-4">
              <ShoppingBag className="w-7 h-7 stroke-[1.5]" />
            </div>
            <p className="font-playfair text-[24px] text-[#292624] mb-2 font-medium">
              Your bag is currently empty
            </p>
            <p className="text-[13px] text-[#7A7471] mb-6 max-w-xs mx-auto leading-relaxed font-sans">
              Discover our handcrafted creations curated with fine pearls, gemstones, and artisan finishes.
            </p>
            <button
              onClick={onContinueShopping}
              className="px-8 py-3.5 rounded-full bg-[#24211E] hover:bg-black text-white text-[11.5px] font-sans font-medium tracking-[0.16em] uppercase transition-all shadow-sm active:scale-98 cursor-pointer"
            >
              Explore Collection
            </button>
          </div>
        ) : (
          /* Populated Bag with Coupon & Pincode Detection */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
            
            {/* Items List (7 cols) */}
            <div className="lg:col-span-7 divide-y divide-[#E7E0DA] border-y border-[#E7E0DA]">
              {items.map((item) => {
                const itemKey = getCartItemKey(item.product.id, item.variantId);
                const unitPrice = getCartItemUnitPrice(item);
                const maxStock = getMaxStockForCartItem(item);
                return (
                <div key={itemKey} className="py-6 flex gap-4 sm:gap-6 items-start group">
                  <div className="w-20 h-24 sm:w-24 sm:h-28 rounded-[10px] bg-[#F4F1EC] border border-[#E7E0DA] overflow-hidden shrink-0 shadow-2xs">
                    <img
                      src={item.product.cleanImage || item.product.image}
                      alt={item.product.name}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                  </div>

                  <div className="flex-1 min-w-0 flex flex-col justify-between self-stretch py-0.5">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-playfair text-[16.5px] sm:text-[18px] text-[#292624] font-medium leading-snug">
                          {item.product.name}
                        </h3>
                        <button
                          onClick={() => onRemoveItem(itemKey)}
                          className="text-[#A8A19C] hover:text-[#C53030] transition-colors p-1 cursor-pointer active:scale-90"
                          aria-label={`Remove ${item.product.name}`}
                          title="Remove item"
                        >
                          <Trash2 className="w-4 h-4 stroke-[1.8]" />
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
                          <span className="inline-block text-[10.5px] font-sans text-[#77716F] bg-white border border-[#E7E0DA] px-2 py-0.5 rounded mt-1.5">
                            {cleanedSize}
                          </span>
                        ) : null;
                      })()}
                    </div>

                    <div className="flex items-center justify-between pt-3 mt-auto">
                      {/* Quantity Stepper */}
                      <div className="inline-flex items-center border border-[#E7E0DA] rounded-full bg-white px-2 py-0.5 shadow-2xs">
                        <button
                          onClick={() => {
                            if (item.quantity > 1) {
                              onUpdateQuantity(itemKey, item.quantity - 1);
                            } else {
                              onRemoveItem(itemKey);
                            }
                          }}
                          className="w-6 h-6 rounded-full flex items-center justify-center text-[#77716F] hover:text-[#292624] hover:bg-[#FAF8F5] transition-colors active:scale-90 cursor-pointer"
                          aria-label="Decrease quantity"
                        >
                          <Minus className="w-3 h-3 stroke-[2.2]" />
                        </button>
                        <span className="w-6 text-center font-sans font-semibold text-[12px] text-[#292624]">
                          {item.quantity}
                        </span>
                        <button
                          onClick={() => onUpdateQuantity(itemKey, item.quantity + 1)}
                          disabled={item.quantity >= maxStock}
                          className="w-6 h-6 rounded-full flex items-center justify-center text-[#77716F] hover:text-[#292624] hover:bg-[#FAF8F5] disabled:opacity-35 transition-colors active:scale-90 cursor-pointer disabled:cursor-not-allowed"
                          aria-label="Increase quantity"
                        >
                          <Plus className="w-3 h-3 stroke-[2.2]" />
                        </button>
                      </div>

                      {/* Total in font-sans (NO SERIF in numbers) */}
                      <div className="text-right">
                        <span className="font-sans text-[15px] sm:text-[16px] font-semibold text-[#292624] block">
                          ₹{(unitPrice * item.quantity).toLocaleString('en-IN')}
                        </span>
                        {item.quantity > 1 && (
                          <span className="text-[10.5px] text-[#8C827A] font-sans block mt-0.5">
                            ₹{unitPrice.toLocaleString('en-IN')} each
                          </span>
                        )}
                      </div>
                    </div>

                  </div>
                </div>
                );
              })}
            </div>

            {/* Summary + Coupon + Pincode Section (5 cols) */}
            <div className="lg:col-span-5 bg-white border border-[#E7E0DA] rounded-[12px] p-5 sm:p-7 space-y-5 shadow-xs sticky top-24">
              <h2 className="font-serif text-[19px] text-[#292624] font-medium pb-3 border-b border-[#E7E0DA]">
                Order Summary
              </h2>

              {/* Coupon Code Option */}
              <div className="space-y-2 pt-1">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#8C827A]">
                  Coupon Code
                </label>

                {activeCoupon ? (
                  <div className="flex items-center justify-between p-3 bg-[#FAF8F5] rounded-[8px] border border-[#E7E0DA] text-xs">
                    <div>
                      <span className="font-sans font-semibold text-[#292624] tracking-wide block">
                        {activeCoupon} {isApplyingCoupon ? '(Recalculating...)' : `(-₹${discount.toLocaleString('en-IN')})`}
                      </span>
                      <span className="text-[10px] text-emerald-700 font-medium">
                        {isApplyingCoupon ? 'Checking updated eligibility...' : 'Promotional discount applied'}
                      </span>
                    </div>
                    <button
                      onClick={handleRemoveCoupon}
                      className="text-[#77716F] hover:text-[#292624] text-[11px] font-medium underline cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <div>
                    <form onSubmit={handleCouponSubmit} className="flex gap-2">
                      <input
                        type="text"
                        value={promoCode}
                        onChange={(e) => {
                          setPromoCode(e.target.value);
                          if (promoError) setPromoError('');
                        }}
                        placeholder="Coupon code"
                        className="flex-1 h-9 px-3 rounded-[6px] border border-[#E7E0DA] bg-[#FAF8F5] text-xs font-sans uppercase tracking-wider text-[#292624] placeholder:text-[#A8A19C] placeholder:normal-case placeholder:tracking-normal focus:outline-none focus:border-[#292624] focus:bg-white transition-colors"
                      />
                      <button
                        type="submit"
                        disabled={!promoCode.trim() || isApplyingCoupon}
                        className="px-4 h-9 rounded-[6px] bg-[#24211E] hover:bg-black disabled:opacity-40 text-white text-[11px] font-sans font-medium tracking-wider uppercase transition-colors shrink-0 cursor-pointer"
                      >
                        {isApplyingCoupon ? 'Checking...' : 'Apply'}
                      </button>
                    </form>
                    {promoError && (
                      <p className="text-[11px] font-sans text-red-600 mt-1 pl-1">{promoError}</p>
                    )}
                  </div>
                )}
              </div>

              {/* Delivery PIN Code & Automatic City/State Detection */}
              <div className="space-y-3 pt-3 border-t border-[#E7E0DA]">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-[#8C827A] flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-[#A783A2]" />
                    <span>Delivery Location & PIN Code</span>
                  </label>
                  {locationDetails && (
                    <span className="text-[10px] font-medium text-emerald-800 bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 rounded-full flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                      Auto-detected
                    </span>
                  )}
                </div>

                {/* Input Row */}
                <div className="relative flex gap-2">
                  <div className="relative flex-1">
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={pincode}
                      onChange={handlePincodeInputChange}
                      placeholder="Enter 6-digit PIN code (e.g. 400050)"
                      className="w-full h-9 pl-8 pr-8 rounded-[6px] border border-[#E7E0DA] bg-[#FAF8F5] text-xs font-sans tracking-wider text-[#292624] placeholder:text-[#A8A19C] placeholder:tracking-normal focus:outline-none focus:border-[#292624] focus:bg-white transition-colors"
                    />
                    <MapPin className="w-3.5 h-3.5 text-[#A8A19C] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    {isDetecting && (
                      <Loader2 className="w-3.5 h-3.5 text-[#A783A2] animate-spin absolute right-2.5 top-1/2 -translate-y-1/2" />
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handlePincodeLookup(pincode)}
                    disabled={pincode.length !== 6 || isDetecting}
                    className="px-3.5 h-9 rounded-[6px] bg-[#24211E] hover:bg-black disabled:opacity-40 text-white text-[11px] font-sans font-medium tracking-wider uppercase transition-colors shrink-0 cursor-pointer"
                  >
                    Check
                  </button>
                </div>

                {/* Auto-detected City & State Result Cards */}
                {locationDetails ? (
                  <div className="bg-[#FAF8F5] border border-[#E7E0DA] rounded-[8px] p-3 space-y-2 animate-fadeIn">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-[#8C827A] uppercase tracking-wider text-[10px]">
                        Detected Destination
                      </span>
                      <span className="text-emerald-700 font-medium flex items-center gap-1 text-[11px]">
                        <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                        Serviceable PIN
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div className="bg-white p-2.5 rounded-[6px] border border-[#E7E0DA] shadow-2xs">
                        <span className="text-[10px] text-[#8C827A] uppercase font-semibold tracking-wider block">City / District</span>
                        <span className="text-[13px] font-sans font-semibold text-[#292624] block truncate mt-0.5">
                          {locationDetails.city}
                        </span>
                      </div>
                      <div className="bg-white p-2.5 rounded-[6px] border border-[#E7E0DA] shadow-2xs">
                        <span className="text-[10px] text-[#8C827A] uppercase font-semibold tracking-wider block">State</span>
                        <span className="text-[13px] font-sans font-semibold text-[#292624] block truncate mt-0.5">
                          {locationDetails.state}
                        </span>
                      </div>
                    </div>

                    <div className="pt-1 flex items-center justify-between text-[11px] text-[#77716F]">
                      <div className="flex items-center gap-1.5">
                        <Truck className="w-3.5 h-3.5 text-[#A783A2] shrink-0" />
                        <span>Insured Delivery to <strong className="text-[#292624]">{locationDetails.city}</strong></span>
                      </div>
                      <span className="font-semibold text-[#292624]">2–4 Days</span>
                    </div>
                  </div>
                ) : (
                  !pincodeError && (
                    <p className="text-[11px] text-[#8C827A] font-sans">
                      Enter your 6-digit Indian PIN code to automatically detect your City and State for express delivery.
                    </p>
                  )
                )}

                {pincodeError && (
                  <div className="p-2.5 bg-red-50/80 border border-red-200 rounded-[6px] text-[11px] text-red-700 font-sans flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 text-red-500" />
                    <span>{pincodeError}</span>
                  </div>
                )}
              </div>

              {/* Price Calculations (NO SERIF in numbers, Neutral colors) */}
              <div className="space-y-2 text-[13px] text-[#77716F] pt-3 border-t border-[#E7E0DA]">
                <div className="flex justify-between items-baseline">
                  <span>Subtotal</span>
                  <span className="font-sans font-medium text-[#292624] text-[14px]">
                    ₹{subtotal.toLocaleString('en-IN')}
                  </span>
                </div>

                {(discount > 0 || (activeCoupon && isApplyingCoupon)) && (
                  <div className="flex justify-between items-baseline text-emerald-700 font-medium">
                    <span>{activeCoupon ? `Discount (${activeCoupon})` : 'VIP Privilege (10% above ₹30,000)'}</span>
                    <span className="font-sans font-semibold">
                      {isApplyingCoupon ? 'Recalculating...' : `-₹${discount.toLocaleString('en-IN')}`}
                    </span>
                  </div>
                )}

                <div className="flex justify-between items-baseline">
                  <span>Insured Express Shipping</span>
                  <span className="font-medium text-[#292624]">
                    {shippingFee === 0 ? 'Complimentary' : `₹${shippingFee}`}
                  </span>
                </div>

                {locationDetails && (
                  <div className="flex justify-between items-baseline text-[11.5px] text-[#8C827A]">
                    <span>Delivering To</span>
                    <span className="font-sans font-medium text-[#292624]">
                      {locationDetails.city}, {locationDetails.state} ({pincode})
                    </span>
                  </div>
                )}

                <div className="flex justify-between items-baseline text-[15px] text-[#292624] font-medium pt-2.5 border-t border-[#E7E0DA]">
                  <span className="font-semibold text-[13.5px] uppercase tracking-wider">Total Payable</span>
                  <span className="font-sans text-[18px] font-bold text-[#292624]">
                    {isApplyingCoupon ? 'Calculating...' : `₹${total.toLocaleString('en-IN')}`}
                  </span>
                </div>
              </div>

              {/* Checkout Button */}
              <button
                disabled={isApplyingCoupon}
                onClick={onCheckout}
                className="w-full h-12 sm:h-13 rounded-full bg-[#24211E] hover:bg-black disabled:opacity-60 text-white text-[12.5px] font-sans font-semibold tracking-[0.14em] uppercase transition-all shadow-[0_4px_16px_rgba(36,33,30,0.2)] hover:shadow-[0_6px_22px_rgba(36,33,30,0.3)] active:scale-[0.98] flex items-center justify-center space-x-2 cursor-pointer disabled:cursor-wait"
              >
                <span>{isApplyingCoupon ? 'Updating Total...' : 'Proceed to Checkout'}</span>
                <ArrowRight className="w-4 h-4 stroke-[2]" />
              </button>

              <p className="text-center text-[11px] text-[#8C827A] font-sans flex items-center justify-center gap-1.5 pt-1">
                <ShieldCheck className="w-3.5 h-3.5 text-[#8C827A]" />
                <span>256-bit encrypted secure checkout</span>
              </p>
            </div>

          </div>
        )}

      </div>
    </div>
  );
};
