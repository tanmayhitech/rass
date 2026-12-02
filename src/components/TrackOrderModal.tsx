import React, { useState, useEffect } from 'react';
import {
  X,
  Search,
  Package,
  Truck,
  CheckCircle2,
  Clock,
  AlertCircle,
  ExternalLink,
  Copy,
  Check,
  Sparkles,
  ArrowLeft,
} from 'lucide-react';
import { orderService, CustomerOrderBookmark } from '../services/orderService';
import { getOptimizedImageUrl, handleImageError } from '../utils/imageOptimizer';
import { Order, OrderItemSnapshot } from '../types';

interface TrackOrderModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialOrderId?: string;
  initialVerification?: string;
}

type TrackedOrderData = Partial<Order> & {
  id: string;
  customerName: string;
  city: string;
  state: string;
  total: number;
  date: string;
  status: string;
  itemSnapshots: OrderItemSnapshot[];
};

export const TrackOrderModal: React.FC<TrackOrderModalProps> = ({
  isOpen,
  onClose,
  initialOrderId = '',
  initialVerification = '',
}) => {
  const [orderIdInput, setOrderIdInput] = useState(initialOrderId);
  const [verificationInput, setVerificationInput] = useState(initialVerification);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [trackedOrder, setTrackedOrder] = useState<TrackedOrderData | null>(null);
  const [bookmarks, setBookmarks] = useState<CustomerOrderBookmark[]>([]);
  const [copiedId, setCopiedId] = useState(false);

  const performLookup = async (id: string, verification: string) => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const res = await orderService.trackOrder(id, verification);
      if (res.success && res.order) {
        setTrackedOrder(res.order);
      } else {
        setTrackedOrder(null);
        setErrorMsg(res.message || 'Unable to find an order matching those details.');
      }
    } catch (err: any) {
      setTrackedOrder(null);
      setErrorMsg(err?.message || 'Unable to check order status right now.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    setBookmarks(orderService.getCustomerOrderBookmarks());
    setErrorMsg(null);

    if (initialOrderId) {
      setOrderIdInput(initialOrderId);
      const ver = initialVerification || orderService.getOrderToken(initialOrderId) || '';
      setVerificationInput(ver);
      if (ver) {
        performLookup(initialOrderId, ver);
      }
    } else {
      setTrackedOrder(null);
    }
  }, [isOpen, initialOrderId, initialVerification]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    if (isOpen) {
      window.addEventListener('keydown', onKeyDown);
      document.body.style.overflow = 'hidden';
    }
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = '';
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await performLookup(orderIdInput, verificationInput);
  };

  const handleCopyOrderId = () => {
    if (!trackedOrder?.id) return;
    navigator.clipboard.writeText(trackedOrder.id).catch(() => {});
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 1800);
  };

  const statusSteps = [
    { key: 'Pending', label: 'Order Placed', icon: Clock },
    { key: 'Processing', label: 'Crafting & Packing', icon: Package },
    { key: 'Shipped', label: 'Dispatched', icon: Truck },
    { key: 'Delivered', label: 'Delivered', icon: CheckCircle2 },
  ];

  const activeStepIdx = trackedOrder
    ? trackedOrder.status === 'Delivered'
      ? 3
      : trackedOrder.status === 'Shipped'
        ? 2
        : trackedOrder.status === 'Processing' || trackedOrder.paymentStatus === 'captured'
          ? 1
          : 0
    : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="track-order-title"
    >
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-xs transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-xl bg-[#FAF8F5] rounded-t-[24px] sm:rounded-[20px] border border-[#E7E0DA] shadow-2xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-white border-b border-[#E7E0DA] flex items-center justify-between shrink-0">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-full bg-[#F3EBF1] border border-[#E2D5E5] flex items-center justify-center text-[#8E6D87]">
              <Package className="w-4 h-4" />
            </div>
            <div>
              <h2 id="track-order-title" className="font-sans text-sm sm:text-base font-semibold text-[#292624]">
                Track Your Order
              </h2>
              <p className="text-[11px] text-[#77716F]">
                Verify with Order ID &amp; Email, Phone, or Tracking Token
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-[#FAF8F5] hover:bg-[#EFECE6] text-[#292624] flex items-center justify-center border border-[#E7E0DA] cursor-pointer transition-colors"
            aria-label="Close Track Order"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 font-sans">
          {!trackedOrder ? (
            <>
              <form onSubmit={handleSubmit} className="bg-white p-4 sm:p-5 rounded-2xl border border-[#E7E0DA] space-y-3.5 shadow-2xs">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#68605A] mb-1">
                    Order ID
                  </label>
                  <input
                    type="text"
                    required
                    value={orderIdInput}
                    onChange={(e) => setOrderIdInput(e.target.value)}
                    placeholder="e.g. RASS-ORD-A1B234"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E7E0DA] bg-[#FAF8F5] text-xs font-mono uppercase text-[#292624] focus:outline-none focus:border-[#8E6D87]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#68605A] mb-1">
                    Email, Registered Phone, or Order Token
                  </label>
                  <input
                    type="text"
                    required
                    value={verificationInput}
                    onChange={(e) => setVerificationInput(e.target.value)}
                    placeholder="Email address, 10-digit phone, or token"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E7E0DA] bg-[#FAF8F5] text-xs text-[#292624] focus:outline-none focus:border-[#8E6D87]"
                  />
                </div>

                {errorMsg && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full h-11 rounded-full bg-[#24211E] hover:bg-[#8E6D87] disabled:opacity-60 text-white text-xs font-semibold tracking-[0.14em] uppercase flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Search className="w-3.5 h-3.5" />
                  <span>{isLoading ? 'Checking Live Status...' : 'Check Order Status'}</span>
                </button>
              </form>

              {/* Recent Orders Placed on This Device */}
              {bookmarks.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between px-1">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#77716F]">
                      Your Recent Orders (This Device)
                    </span>
                    <span className="text-[11px] text-[#8E6D87] font-medium">
                      {bookmarks.length} saved
                    </span>
                  </div>
                  <div className="space-y-2">
                    {bookmarks.map((b) => (
                      <div
                        key={b.orderId}
                        onClick={() => {
                          const ver = b.orderToken || b.email;
                          setOrderIdInput(b.orderId);
                          setVerificationInput(ver);
                          performLookup(b.orderId, ver);
                        }}
                        className="p-3.5 rounded-xl bg-white border border-[#E7E0DA] hover:border-[#8E6D87] flex items-center justify-between gap-3 cursor-pointer transition-all shadow-2xs"
                      >
                        <div className="min-w-0">
                          <span className="font-mono font-bold text-xs text-[#292624] block">
                            {b.orderId}
                          </span>
                          <span className="text-[11px] text-[#77716F] block truncate">
                            {b.itemCount} piece{b.itemCount !== 1 ? 's' : ''} • {b.date}
                          </span>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="font-bold text-xs text-[#292624] tabular-nums block">
                            ₹{b.total.toLocaleString('en-IN')}
                          </span>
                          <span className="text-[10.5px] font-semibold text-[#8E6D87]">
                            View Status →
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="space-y-4">
              <button
                type="button"
                onClick={() => setTrackedOrder(null)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#8E6D87] hover:underline cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Track another order</span>
              </button>

              {/* Status Banner Card */}
              <div className="bg-white p-5 rounded-2xl border border-[#E7E0DA] space-y-4 shadow-2xs">
                <div className="flex flex-wrap items-start justify-between gap-3 pb-3.5 border-b border-[#E7E0DA]">
                  <div>
                    <span className="text-[10.5px] uppercase tracking-wider text-[#77716F] font-semibold block">
                      Order ID
                    </span>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <span className="font-mono font-bold text-sm text-[#292624]">
                        {trackedOrder.id}
                      </span>
                      <button
                        type="button"
                        onClick={handleCopyOrderId}
                        className="p-1 rounded border border-[#E7E0DA] text-[#77716F] hover:text-[#292624] cursor-pointer"
                        title="Copy Order ID"
                      >
                        {copiedId ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                      </button>
                    </div>
                    <span className="text-[11px] text-[#77716F] block mt-0.5">
                      {trackedOrder.date}{trackedOrder.orderTime ? ` • ${trackedOrder.orderTime}` : ''}
                    </span>
                  </div>

                  <div className="text-right">
                    <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-[10.5px] font-semibold border ${
                      trackedOrder.status === 'Cancelled'
                        ? 'bg-rose-50 text-rose-800 border-rose-200'
                        : trackedOrder.status === 'Delivered'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-[#FAF5EB] text-[#8E6D87] border-[#E7E0DA]'
                    }`}>
                      {trackedOrder.status}
                    </span>
                    <span className="block text-[10.5px] text-[#77716F] mt-1">
                      Payment: <strong className="uppercase">{trackedOrder.paymentStatus || 'captured'}</strong>
                    </span>
                  </div>
                </div>

                {/* Progress Timeline */}
                {trackedOrder.status === 'Cancelled' ? (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
                    This order has been cancelled. If you made a prepaid payment, any eligible refund is processed to your original payment method.
                  </div>
                ) : (
                  <div className="grid grid-cols-4 gap-2 pt-1">
                    {statusSteps.map((st, idx) => {
                      const Icon = st.icon;
                      const reached = idx <= activeStepIdx;
                      return (
                        <div key={st.key} className="text-center space-y-1.5">
                          <div className={`w-8 h-8 rounded-full mx-auto flex items-center justify-center border ${
                            reached
                              ? 'bg-[#8E6D87] border-[#8E6D87] text-white'
                              : 'bg-[#FAF8F5] border-[#E7E0DA] text-[#A8A099]'
                          }`}>
                            <Icon className="w-3.5 h-3.5" />
                          </div>
                          <span className={`block text-[10px] leading-tight font-medium ${
                            reached ? 'text-[#292624] font-semibold' : 'text-[#8C827A]'
                          }`}>
                            {st.label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Shipment / AWB Tracking Box */}
                {(trackedOrder.awbNumber || trackedOrder.courierPartner) && (
                  <div className="p-3.5 rounded-xl bg-[#FAF8F5] border border-[#E7E0DA] flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="text-[10.5px] text-[#77716F] uppercase tracking-wider font-semibold block">
                        Courier Tracking
                      </span>
                      <span className="font-semibold text-[#292624]">
                        {trackedOrder.courierPartner || 'Express Courier'}
                      </span>
                      {trackedOrder.awbNumber && (
                        <span className="ml-2 font-mono text-[#8E6D87] font-semibold">
                          {trackedOrder.awbNumber}
                        </span>
                      )}
                    </div>
                    {trackedOrder.trackingUrl && (
                      <a
                        href={trackedOrder.trackingUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#24211E] text-white text-[11px] font-semibold hover:bg-[#8E6D87] transition-colors"
                      >
                        <span>Track Shipment</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                )}

                {/* Items List */}
                <div className="space-y-2 pt-1">
                  <span className="text-[10.5px] uppercase tracking-wider text-[#77716F] font-semibold block">
                    Ordered Pieces ({trackedOrder.itemSnapshots.length})
                  </span>
                  {trackedOrder.itemSnapshots.map((item, idx) => (
                    <div key={item.id || idx} className="flex items-center justify-between p-2.5 rounded-xl bg-[#FAF8F5] border border-[#E7E0DA]/80">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={getOptimizedImageUrl(item.imageUrl || '/images/cat_necklaces.png')}
                          alt={item.productTitle}
                          onError={(e) => handleImageError(e, item.imageUrl || '/images/cat_necklaces.png')}
                          className="w-10 h-10 rounded-lg object-cover border border-[#E7E0DA] shrink-0"
                        />
                        <div className="min-w-0">
                          <span className="text-xs font-semibold text-[#292624] block truncate">
                            {item.productTitle}
                          </span>
                          <span className="text-[10.5px] text-[#77716F] block truncate">
                            {item.variantName || 'Standard'} • Qty {item.quantity}
                          </span>
                        </div>
                      </div>
                      <span className="text-xs font-bold text-[#292624] tabular-nums shrink-0 ml-2">
                        ₹{item.lineSubtotal.toLocaleString('en-IN')}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Totals */}
                <div className="pt-3 border-t border-[#E7E0DA] flex items-center justify-between text-xs">
                  <span className="text-[#77716F]">
                    Destination: <strong className="text-[#292624]">{trackedOrder.city}, {trackedOrder.state}</strong>
                  </span>
                  <span className="font-bold text-sm text-[#292624] tabular-nums">
                    Total: ₹{trackedOrder.total.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>

              <div className="text-[11px] text-[#77716F] flex items-center justify-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#A783A2]" />
                <span>Questions? Contact Rassbyridhima@gmail.com</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
