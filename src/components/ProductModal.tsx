import React, { useState, useEffect, useRef } from 'react';
import { 
  X, 
  Heart, 
  ShoppingBag, 
  ShieldCheck, 
  Truck, 
  RefreshCw, 
  ChevronDown, 
  Gem, 
  ArrowRight,
  ZoomIn,
  ZoomOut,
  MessageCircle,
  Mail
} from 'lucide-react';
import { Product, ProductVariant } from '../types';
import { getOptimizedImageUrl, handleImageError } from '../utils/imageOptimizer';

interface ProductModalProps {
  product: Product | null;
  isOpen: boolean;
  onClose: () => void;
  onAddToCart: (product: Product, quantity: number, variant?: ProductVariant) => void;
  onBuyNow: (product: Product, quantity: number, variant?: ProductVariant) => void;
  isWishlisted: boolean;
  onToggleWishlist: (product: Product) => void;
}

export const ProductModal: React.FC<ProductModalProps> = ({
  product,
  isOpen,
  onClose,
  onAddToCart,
  onBuyNow,
  isWishlisted,
  onToggleWishlist,
}) => {
  const [quantity, setQuantity] = useState(1);
  const [selectedVariantId, setSelectedVariantId] = useState<string | undefined>(undefined);
  const [activeAccordion, setActiveAccordion] = useState<string | null>(null);
  const [showAtelierContact, setShowAtelierContact] = useState(false);

  // Interactive Zoom States (Laptop & Mobile)
  const [isDesktopZoomed, setIsDesktopZoomed] = useState(false);
  const [desktopScale, setDesktopScale] = useState(1);
  const [isDesktopPinching, setIsDesktopPinching] = useState(false);
  const [zoomPos, setZoomPos] = useState({ x: 50, y: 50 });
  const [mobileScale, setMobileScale] = useState(1);
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  const [pinchOrigin, setPinchOrigin] = useState({ x: 50, y: 50 });
  const [isTouchInteracting, setIsTouchInteracting] = useState(false);
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);
  const lastTapRef = useRef<number>(0);
  const panStartRef = useRef<{ x: number; y: number } | null>(null);
  const pinchStartRef = useRef<{
    dist: number;
    scale: number;
    midX: number;
    midY: number;
    panX: number;
    panY: number;
  } | null>(null);
  const wasPinchingRef = useRef(false);
  const isDesktopHoldRef = useRef(false);
  const wheelResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const imageContainerRef = useRef<HTMLDivElement>(null);

  const isMobileZoomed = mobileScale > 1.02;
  const activeDesktopScale = isDesktopZoomed ? 2.35 : desktopScale;
  const isAnyDesktopZoom = activeDesktopScale > 1.02;

  // Derived ordered gallery entries with meaningful per-image alt text
  const galleryEntries = React.useMemo(() => {
    if (!product) return [];
    const entries: Array<{ url: string; altText: string }> = [];
    const seen = new Set<string>();
    const pushUnique = (rawUrl?: string, altText?: string) => {
      const u = String(rawUrl || '').trim();
      if (!u || seen.has(u)) return;
      seen.add(u);
      entries.push({
        url: u,
        altText: (altText || '').trim() || (entries.length === 0 ? product.name : `${product.name} — Angle ${entries.length + 1}`),
      });
    };

    if (Array.isArray(product.galleryImages) && product.galleryImages.length > 0) {
      const sorted = [...product.galleryImages].sort((a, b) => {
        if (Boolean(a.isPrimary) !== Boolean(b.isPrimary)) return a.isPrimary ? -1 : 1;
        return (Number(a.displayOrder) || 0) - (Number(b.displayOrder) || 0);
      });
      const primaryClean = sorted[0]?.cleanUrl;
      if (primaryClean && primaryClean !== sorted[0]?.url) {
        pushUnique(primaryClean, `${product.name} — Studio View`);
      }
      for (const g of sorted) {
        pushUnique(g.url, g.altText);
      }
    } else {
      pushUnique(product.cleanImage, product.name);
      pushUnique(
        product.image,
        product.cleanImage && product.cleanImage !== product.image ? `${product.name} — Lifestyle View` : product.name
      );
      for (const extra of product.additionalImages || []) {
        pushUnique(extra);
      }
    }
    return entries;
  }, [product]);

  const activeEntry = galleryEntries[selectedImageIndex] || galleryEntries[0];
  const activeImage = activeEntry?.url || product?.cleanImage || product?.image || '';

  // Deduplicate repetitive skin-safety details already displayed in the Skin Safety spec row
  const curatedDetails = React.useMemo(() => {
    if (!product?.details) return [];
    return product.details.filter((item) => {
      const lower = item.toLowerCase();
      return !(
        (lower.includes('skin-safe') || lower.includes('skin safe')) &&
        (lower.includes('hypoallergenic') || lower.includes('nickel-free') || lower.includes('nickel free'))
      );
    });
  }, [product?.details]);

  // Clamp pan cleanly to exact visible image boundaries for the given scale
  const clampMobilePan = (x: number, y: number, scale: number) => {
    if (!imageContainerRef.current || scale <= 1) return { x: 0, y: 0 };
    const rect = imageContainerRef.current.getBoundingClientRect();
    const maxX = Math.max(0, (rect.width * (scale - 1)) / 2);
    const maxY = Math.max(0, (rect.height * (scale - 1)) / 2);
    return {
      x: Math.max(-maxX, Math.min(maxX, x)),
      y: Math.max(-maxY, Math.min(maxY, y)),
    };
  };

  const resetMobileZoom = () => {
    setMobileScale(1);
    setPanOffset({ x: 0, y: 0 });
    setPinchOrigin({ x: 50, y: 50 });
    setIsTouchInteracting(false);
    panStartRef.current = null;
    pinchStartRef.current = null;
    wasPinchingRef.current = false;
  };

  const resetDesktopZoom = () => {
    if (wheelResetTimerRef.current) {
      clearTimeout(wheelResetTimerRef.current);
      wheelResetTimerRef.current = null;
    }
    isDesktopHoldRef.current = false;
    setIsDesktopPinching(false);
    setIsDesktopZoomed(false);
    setDesktopScale(1);
    setZoomPos({ x: 50, y: 50 });
  };

  // Reset quantity, variant, zoom, and accordion state when new product opens
  useEffect(() => {
    if (isOpen) {
      setQuantity(1);
      const firstAvailVariant =
        (product?.variants || []).find((v) => v.isActive !== false && v.stockQuantity > 0) ||
        (product?.variants || []).find((v) => v.isActive !== false);
      setSelectedVariantId(firstAvailVariant?.id);
      setActiveAccordion(null);
      resetDesktopZoom();
      resetMobileZoom();
      setSelectedImageIndex(0);
    }
  }, [isOpen, product?.id]);

  // Attach non-passive wheel listener on the image container so trackpad pinch-to-zoom zooms cleanly without scrolling/zooming the page
  useEffect(() => {
    const el = imageContainerRef.current;
    if (!el || !isOpen) return;

    const handleWheelPinch = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();

      const rect = el.getBoundingClientRect();
      const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
      const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
      setZoomPos({ x, y });
      setIsDesktopPinching(true);
      setDesktopScale((prev) => {
        const base = isDesktopZoomed ? 2.35 : prev;
        return Math.max(1, Math.min(3.5, base * Math.exp(-e.deltaY * 0.014)));
      });
      if (isDesktopZoomed) setIsDesktopZoomed(false);

      if (wheelResetTimerRef.current) clearTimeout(wheelResetTimerRef.current);
      wheelResetTimerRef.current = setTimeout(() => {
        setIsDesktopPinching(false);
        setDesktopScale(1);
        setIsDesktopZoomed(false);
      }, 220);
    };

    el.addEventListener('wheel', handleWheelPinch, { passive: false });
    return () => {
      el.removeEventListener('wheel', handleWheelPinch);
      if (wheelResetTimerRef.current) clearTimeout(wheelResetTimerRef.current);
    };
  }, [isOpen, isDesktopZoomed]);

  const updateDesktopZoomPoint = (clientX: number, clientY: number) => {
    if (!imageContainerRef.current) return;
    const rect = imageContainerRef.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
    const y = Math.max(0, Math.min(100, ((clientY - rect.top) / rect.height) * 100));
    setZoomPos({ x, y });
  };

  // Desktop Press-and-Hold Zoom + Trackpad Move (auto-returns to 1x on finger/mouse release)
  const handleDesktopPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch' || e.button !== 0) return;
    if (typeof window !== 'undefined' && window.innerWidth < 768) return;
    e.preventDefault();
    isDesktopHoldRef.current = true;
    updateDesktopZoomPoint(e.clientX, e.clientY);
    setIsDesktopZoomed(true);
  };

  const handleDesktopPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    if (!isDesktopZoomed && desktopScale <= 1.02) return;
    updateDesktopZoomPoint(e.clientX, e.clientY);
  };

  const handleDesktopPointerRelease = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    if (isDesktopHoldRef.current) {
      isDesktopHoldRef.current = false;
      setIsDesktopZoomed(false);
      setDesktopScale(1);
    }
  };

  const toggleDesktopZoomButton = (e: React.MouseEvent) => {
    e.stopPropagation();
    isDesktopHoldRef.current = false;
    setIsDesktopPinching(false);
    setDesktopScale(1);
    setIsDesktopZoomed((prev) => !prev);
    if (!isDesktopZoomed) {
      setZoomPos({ x: 50, y: 50 });
    }
  };

  // Mobile Pinch-to-Zoom (springs cleanly back to 1x as soon as fingers lift), plus Double-Tap & Zoom Button
  const getTouchDistance = (t1: React.Touch, t2: React.Touch) => {
    const dx = t1.clientX - t2.clientX;
    const dy = t1.clientY - t2.clientY;
    return Math.hypot(dx, dy);
  };

  const getTouchMidpoint = (t1: React.Touch, t2: React.Touch) => ({
    x: (t1.clientX + t2.clientX) / 2,
    y: (t1.clientY + t2.clientY) / 2,
  });

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && imageContainerRef.current) {
      e.preventDefault();
      wasPinchingRef.current = true;
      setIsTouchInteracting(true);
      panStartRef.current = null;
      const mid = getTouchMidpoint(e.touches[0], e.touches[1]);
      const rect = imageContainerRef.current.getBoundingClientRect();
      setPinchOrigin({
        x: Math.max(0, Math.min(100, ((mid.x - rect.left) / rect.width) * 100)),
        y: Math.max(0, Math.min(100, ((mid.y - rect.top) / rect.height) * 100)),
      });
      pinchStartRef.current = {
        dist: getTouchDistance(e.touches[0], e.touches[1]),
        scale: mobileScale,
        midX: mid.x,
        midY: mid.y,
        panX: panOffset.x,
        panY: panOffset.y,
      };
      return;
    }

    if (e.touches.length === 1) {
      const touch = e.touches[0];
      const now = Date.now();
      const isDoubleTap = now - lastTapRef.current < 300;
      lastTapRef.current = now;

      if (isDoubleTap && imageContainerRef.current) {
        wasPinchingRef.current = false;
        setIsTouchInteracting(false);
        panStartRef.current = null;
        if (mobileScale > 1.05) {
          resetMobileZoom();
        } else {
          const targetScale = 2.4;
          const rect = imageContainerRef.current.getBoundingClientRect();
          const dx = touch.clientX - rect.left - rect.width / 2;
          const dy = touch.clientY - rect.top - rect.height / 2;
          const focusedPan = clampMobilePan(-(targetScale - 1) * dx, -(targetScale - 1) * dy, targetScale);
          setPinchOrigin({ x: 50, y: 50 });
          setMobileScale(targetScale);
          setPanOffset(focusedPan);
        }
        return;
      }

      if (mobileScale > 1.05) {
        setIsTouchInteracting(true);
        panStartRef.current = {
          x: touch.clientX - panOffset.x,
          y: touch.clientY - panOffset.y,
        };
      }
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && pinchStartRef.current) {
      e.preventDefault();
      const newDist = getTouchDistance(e.touches[0], e.touches[1]);
      const mid = getTouchMidpoint(e.touches[0], e.touches[1]);
      const ratio = newDist / Math.max(1, pinchStartRef.current.dist);
      const nextScale = Math.max(1, Math.min(3.5, pinchStartRef.current.scale * ratio));
      setMobileScale(nextScale);
      setPanOffset(
        clampMobilePan(
          pinchStartRef.current.panX + (mid.x - pinchStartRef.current.midX),
          pinchStartRef.current.panY + (mid.y - pinchStartRef.current.midY),
          nextScale
        )
      );
      return;
    }

    if (e.touches.length === 1 && mobileScale > 1.05 && panStartRef.current) {
      const touch = e.touches[0];
      const nextPan = clampMobilePan(
        touch.clientX - panStartRef.current.x,
        touch.clientY - panStartRef.current.y,
        mobileScale
      );
      setPanOffset(nextPan);
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (e.touches.length < 2) {
      pinchStartRef.current = null;
      // Pinch-to-zoom release: return smoothly to normal as soon as fingers lift
      if (wasPinchingRef.current) {
        resetMobileZoom();
        return;
      }
    }
    if (e.touches.length === 0) {
      setIsTouchInteracting(false);
      panStartRef.current = null;
      if (mobileScale < 1.08) {
        resetMobileZoom();
      }
    } else if (e.touches.length === 1 && mobileScale > 1.05) {
      const touch = e.touches[0];
      panStartRef.current = {
        x: touch.clientX - panOffset.x,
        y: touch.clientY - panOffset.y,
      };
    }
  };

  const toggleMobileZoom = (e: React.MouseEvent) => {
    e.stopPropagation();
    wasPinchingRef.current = false;
    setIsTouchInteracting(false);
    setPinchOrigin({ x: 50, y: 50 });
    if (isMobileZoomed) {
      resetMobileZoom();
    } else {
      const targetScale = 2.3;
      const rect = imageContainerRef.current?.getBoundingClientRect();
      const maxY = rect ? (rect.height * (targetScale - 1)) / 2 : 0;
      // Gently bias upward (upper bust / jewellery focal zone) while staying cleanly within frame
      setMobileScale(targetScale);
      setPanOffset(clampMobilePan(0, maxY * 0.35, targetScale));
    }
  };

  // Sync per-product SEO title & meta description while modal is open
  useEffect(() => {
    if (!isOpen || !product || typeof document === 'undefined') return;
    const prevTitle = document.title;
    const metaDesc = document.querySelector('meta[name="description"]');
    const prevDesc = metaDesc?.getAttribute('content') || '';
    document.title = product.seoTitle?.trim() || `${product.name} — Rass by Riddhima`;
    if (metaDesc && (product.seoDescription?.trim() || product.description)) {
      metaDesc.setAttribute('content', (product.seoDescription?.trim() || product.description).slice(0, 160));
    }
    return () => {
      document.title = prevTitle;
      if (metaDesc) metaDesc.setAttribute('content', prevDesc);
    };
  }, [isOpen, product]);

  // Lock body scroll when Quick View modal is active
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  // Escape key closes modal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Pre-compute active variant and stock BEFORE early return so all hooks remain unconditional
  const activeVariants = (product?.variants || []).filter((v) => v.isActive !== false);
  const hasVariantCatalog = (product?.variants || []).length > 0;
  const selectedVariantStale = Boolean(
    selectedVariantId && activeVariants.length > 0 && !activeVariants.some((v) => v.id === selectedVariantId)
  );
  const selectedVariant = selectedVariantStale
    ? undefined
    : ((selectedVariantId ? activeVariants.find((v) => v.id === selectedVariantId) : undefined) || activeVariants[0]);
  const displayPrice =
    selectedVariant && typeof selectedVariant.priceOverride === 'number' && selectedVariant.priceOverride >= 0
      ? selectedVariant.priceOverride
      : (product?.price ?? 0);
  const variantStock = selectedVariant
    ? Math.max(0, selectedVariant.stockQuantity)
    : (hasVariantCatalog ? 0 : product?.stockCount);
  const isSoldOut = !product?.inStock || selectedVariantStale || (variantStock !== undefined && variantStock <= 0);
  const maxAvailableQty = isSoldOut ? 0 : Math.max(1, variantStock ?? 25);

  useEffect(() => {
    setSelectedImageIndex(0);
    setSelectedVariantId(undefined);
    setQuantity(1);
    setShowAtelierContact(false);
  }, [product?.id, isOpen]);

  useEffect(() => {
    if (selectedImageIndex >= galleryEntries.length && galleryEntries.length > 0) {
      setSelectedImageIndex(0);
    }
  }, [galleryEntries.length, selectedImageIndex]);

  useEffect(() => {
    if (maxAvailableQty > 0 && quantity > maxAvailableQty) {
      setQuantity(maxAvailableQty);
    }
  }, [maxAvailableQty, quantity]);

  if (!isOpen || !product) return null;

  const contactSku = selectedVariant?.sku || product.sku || product.id;
  const contactVariant =
    selectedVariant?.variantName && selectedVariant.variantName !== 'Standard'
      ? ` (${selectedVariant.variantName})`
      : '';
  const contactMessage = `Namaste Team Rass!\n\nI would like to enquire about this sold-out piece:\n• Product: ${product.name}${contactVariant}\n• SKU: ${contactSku}\n• Price: ₹${displayPrice.toLocaleString('en-IN')}\n\nPlease let me know if it can be restocked or crafted to order.`;
  const whatsappContactUrl = `https://wa.me/919819733572?text=${encodeURIComponent(contactMessage)}`;
  const emailContactUrl = `mailto:Rassbyridhima@gmail.com?subject=${encodeURIComponent(`Restock Enquiry: ${product.name} (${contactSku})`)}&body=${encodeURIComponent(contactMessage)}`;

  const toggleAccordion = (key: string) => {
    setActiveAccordion(activeAccordion === key ? null : key);
  };

  const discountPercent = product.originalPrice && product.originalPrice > displayPrice
    ? Math.round(((product.originalPrice - displayPrice) / product.originalPrice) * 100)
    : 0;

  return (
    <div 
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center p-0 md:p-6 lg:p-8" 
      role="dialog" 
      aria-modal="true"
      aria-labelledby="quickview-title"
    >
      {/* 1. Backdrop */}
      <div 
        className="fixed inset-0 bg-black/60 backdrop-blur-xs transition-opacity animate-fadeIn" 
        onClick={onClose} 
        aria-hidden="true"
      />

      {/* 2. Main Modal Container */}
      {/* Mobile: Full-width pull-up sheet (max-h 92vh) | Desktop: Centered luxury split dialog */}
      <div className="relative bg-[#FAF8F5] rounded-t-[24px] md:rounded-[20px] max-w-4xl lg:max-w-5xl w-full max-h-[92vh] md:max-h-[88vh] md:h-[650px] lg:h-[680px] overflow-hidden shadow-[0_28px_80px_-16px_rgba(28,24,20,0.38)] border-t md:border border-[#E7E0DA] flex flex-col z-10 animate-slideUp md:animate-fadeIn">
        
        {/* Mobile Pull-up Grabber Handle */}
        <div className="md:hidden w-10 h-1 bg-[#D6CDC5] rounded-full mx-auto mt-2 mb-1 shrink-0" />

        {/* Mobile Header Bar */}
        <div className="md:hidden px-4 py-2 border-b border-[#E7E0DA]/80 flex items-center justify-between bg-[#FAF8F5]/95 shrink-0">
          <div className="flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.18em] text-[#7A716A] uppercase truncate pr-2">
            <span className="text-[#8E6D87]">✦</span>
            <span className="truncate">{product.categoryDisplay} • {isSoldOut ? 'Sold Out' : 'Ready to Ship'}</span>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white text-[#292624] flex items-center justify-center border border-[#E7E0DA] shadow-xs active:scale-90 shrink-0"
            aria-label="Close Quick View"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* SCROLLABLE BODY ON MOBILE (< md), SPLIT COLUMNS ON DESKTOP (md+) */}
        <div className="flex-1 overflow-y-auto md:overflow-hidden flex flex-col md:flex-row md:h-full overscroll-contain">
          {/* ======================================================== */}
          {/* LEFT COLUMN: FULL BLEED EDGE-TO-EDGE LUXURY PHOTOGRAPHY  */}
          {/* ======================================================== */}
          <div className="w-full md:w-[48%] lg:w-[50%] md:h-full relative overflow-hidden bg-[#F2EDE7] shrink-0 select-none border-b md:border-b-0 md:border-r border-[#E7E0DA]">
            
            {/* Interactive Image Container (Uncropped native portrait on mobile, full-bleed on desktop) */}
            <div 
              ref={imageContainerRef}
              onPointerDown={handleDesktopPointerDown}
              onPointerMove={handleDesktopPointerMove}
              onPointerUp={handleDesktopPointerRelease}
              onPointerCancel={handleDesktopPointerRelease}
              onMouseLeave={handleDesktopPointerRelease}
              onTouchStart={handleTouchStart}
              onTouchMove={handleTouchMove}
              onTouchEnd={handleTouchEnd}
              onTouchCancel={() => {
                if (wasPinchingRef.current) resetMobileZoom();
              }}
              onDragStart={(e) => e.preventDefault()}
              className={`relative w-full md:h-full overflow-hidden select-none group ${
                isMobileZoomed ? 'touch-none' : 'touch-pan-y md:touch-none'
              } ${
                isAnyDesktopZoom ? 'cursor-zoom-out' : 'md:cursor-zoom-in'
              }`}
            >
              <img
                src={getOptimizedImageUrl(activeImage)}
                alt={activeEntry?.altText || product.name}
                draggable={false}
                style={{
                  transformOrigin: isAnyDesktopZoom
                    ? `${zoomPos.x}% ${zoomPos.y}%`
                    : `${pinchOrigin.x}% ${pinchOrigin.y}%`,
                  transform: isAnyDesktopZoom
                    ? `scale(${activeDesktopScale})`
                    : isMobileZoomed
                    ? `translate(${panOffset.x}px, ${panOffset.y}px) scale(${mobileScale})`
                    : 'scale(1)',
                  transition: isTouchInteracting || isDesktopPinching
                    ? 'none'
                    : isDesktopZoomed
                    ? 'transform 0.16s cubic-bezier(0.22, 1, 0.36, 1)'
                    : 'transform 0.32s cubic-bezier(0.22, 1, 0.36, 1)',
                }}
                className="w-full h-auto md:h-full block md:object-cover md:object-center will-change-transform pointer-events-none"
                loading="eager"
                {...({ fetchpriority: 'high' } as any)}
                decoding="async"
                onError={(e) => handleImageError(e, activeImage)}
              />

              {/* Multi-Image Angle Switcher Thumbnails (Zero text overlay) */}
              {galleryEntries.length > 1 && (
                <div
                  className="absolute bottom-4 left-4 z-20 flex items-center gap-2"
                  onPointerDown={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                >
                  {galleryEntries.map((entry, idx) => (
                    <button
                      key={entry.url}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedImageIndex(idx);
                        resetDesktopZoom();
                        resetMobileZoom();
                      }}
                      className={`w-11 h-11 rounded-lg overflow-hidden border-2 transition-all duration-200 bg-white shadow-xs cursor-pointer ${
                        selectedImageIndex === idx 
                          ? 'border-[#8E6D87] scale-105 shadow-sm ring-2 ring-[#8E6D87]/20' 
                          : 'border-white/80 opacity-75 hover:opacity-100'
                      }`}
                      aria-label={entry.altText}
                    >
                      <img
                        src={getOptimizedImageUrl(entry.url)}
                        alt={entry.altText}
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              )}

              {/* Desktop & Mobile Icon-Only Zoom Toggle (Zero text overlay) */}
              <div
                className="hidden md:block absolute bottom-4 right-4 z-20"
                onPointerDown={(e) => e.stopPropagation()}
              >
                <button
                  onClick={toggleDesktopZoomButton}
                  className={`w-9 h-9 rounded-full flex items-center justify-center shadow-sm backdrop-blur-md transition-all cursor-pointer ${
                    isAnyDesktopZoom
                      ? 'bg-[#24211E] text-white'
                      : 'bg-white/85 hover:bg-white text-[#292624] border border-[#E7E0DA]/80 opacity-80 group-hover:opacity-100'
                  }`}
                  aria-label={isAnyDesktopZoom ? 'Exit zoom' : 'Inspect details'}
                >
                  {isAnyDesktopZoom ? <ZoomOut className="w-4 h-4" /> : <ZoomIn className="w-4 h-4" />}
                </button>
              </div>

              <div className="md:hidden absolute bottom-3.5 right-3.5 z-20">
                <button
                  onClick={toggleMobileZoom}
                  onTouchStart={(e) => e.stopPropagation()}
                  className={`w-10 h-10 rounded-full flex items-center justify-center shadow-md backdrop-blur-md transition-all active:scale-90 cursor-pointer ${
                    isMobileZoomed
                      ? 'bg-[#24211E] text-white ring-2 ring-white/80'
                      : 'bg-white/95 text-[#292624] border border-[#E7E0DA]'
                  }`}
                  aria-label={isMobileZoomed ? 'Reset zoom' : 'Zoom in on jewellery'}
                >
                  {isMobileZoomed ? (
                    <ZoomOut className="w-4.5 h-4.5" />
                  ) : (
                    <ZoomIn className="w-4.5 h-4.5 text-[#8E6D87]" />
                  )}
                </button>
              </div>
            </div>

          </div>

          {/* ======================================================== */}
          {/* RIGHT COLUMN: PINNED HEADER + CLEAN SCROLLABLE DETAILS   */}
          {/* ======================================================== */}
          <div className="w-full md:w-[52%] lg:w-[50%] md:h-full flex flex-col md:overflow-hidden bg-[#FAF8F5]">
            
            {/* Desktop Pinned Top Bar: Eyebrow + Close Button (Prevents scroll overlap) */}
            <div className="hidden md:flex items-center justify-between gap-3 px-7 lg:px-9 pt-5 pb-3.5 border-b border-[#E7E0DA]/65 bg-[#FAF8F5] shrink-0">
              <div className="flex items-center flex-wrap gap-2">
                <span className="text-[10.5px] font-semibold tracking-[0.22em] text-[#7A716A] uppercase">
                  {product.categoryDisplay}
                </span>
                <span className="text-[#D6CDC5] text-xs select-none" aria-hidden="true">•</span>
                <span className={`text-[10.5px] font-medium tracking-[0.14em] uppercase ${isSoldOut ? 'text-rose-700 font-semibold' : 'text-[#6E6764]'}`}>
                  {isSoldOut ? 'Sold Out' : 'Ready to Ship'}
                </span>
                {product.isBestseller && (
                  <span className="inline-flex items-center bg-[#24211E] text-white text-[9px] uppercase tracking-[0.16em] font-medium px-2.5 py-0.5 rounded-full">
                    Bestseller
                  </span>
                )}
              </div>

              <button
                onClick={onClose}
                className="w-9 h-9 rounded-full bg-white hover:bg-[#24211E] hover:text-white text-[#292624] flex items-center justify-center border border-[#E7E0DA] transition-all duration-200 cursor-pointer shrink-0 active:scale-95"
                aria-label="Close Quick View"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 md:overflow-y-auto px-5 py-4 sm:px-7 sm:py-6 lg:px-9 lg:py-7 overscroll-contain">
              
              {/* Mobile-only Bestseller Badge (Category & Ready to Ship live in mobile top bar) */}
              {product.isBestseller && (
                <div className="flex md:hidden items-center mb-2">
                  <span className="inline-flex items-center bg-[#24211E] text-white text-[9px] uppercase tracking-[0.16em] font-medium px-2.5 py-0.5 rounded-full">
                    Bestseller
                  </span>
                </div>
              )}

              {/* 1. Product Title */}
              <h2 
                id="quickview-title"
                className="font-editorial text-[26px] sm:text-[32px] lg:text-[36px] leading-[1.12] text-[#24211E] font-normal mb-2.5 sm:mb-3"
              >
                {product.name}
              </h2>

              {/* 2. Pricing Row */}
              <div className="flex items-baseline flex-wrap gap-x-2.5 sm:gap-x-3 gap-y-1.5 mb-4 sm:mb-5 pb-3.5 sm:pb-4 border-b border-[#E7E0DA]/75">
                <span className="font-sans text-[24px] sm:text-[28px] text-[#24211E] font-semibold tracking-tight leading-none">
                  ₹{displayPrice.toLocaleString('en-IN')}
                </span>
                {product.originalPrice && product.originalPrice > displayPrice && (
                  <span className="text-[13.5px] sm:text-[14px] text-[#9E9793] line-through leading-none">
                    ₹{product.originalPrice.toLocaleString('en-IN')}
                  </span>
                )}
                {discountPercent > 0 && (
                  <span className="text-[10px] font-semibold tracking-[0.12em] uppercase text-[#7A5875] bg-[#A783A2]/12 px-2.5 py-0.5 rounded-full border border-[#A783A2]/25 self-center">
                    {discountPercent}% OFF
                  </span>
                )}
                <span className="text-[11px] text-[#7A716A] ml-auto tracking-wide">
                  Inclusive of taxes
                </span>
              </div>

              {/* 3. Editorial Description */}
              <p className="font-sans text-[13px] sm:text-[13.5px] leading-[1.65] text-[#5C5652] mb-4 sm:mb-5">
                {product.description}
              </p>

              {/* 4. Two-Column Editorial Detail Card */}
              <div className="bg-white/70 rounded-xl border border-[#E7E0DA]/85 p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 mb-4 sm:mb-6">
                <div className="flex items-start gap-2.5">
                  <div className="w-7 h-7 rounded-full bg-[#F4ECF2] flex items-center justify-center shrink-0 mt-0.5">
                    <Gem className="w-3.5 h-3.5 text-[#8E6D87]" />
                  </div>
                  <div className="min-w-0">
                    <span className="block text-[9.5px] font-semibold tracking-[0.16em] uppercase text-[#8C827A] mb-0.5">
                      Craft Detail
                    </span>
                    <span className="block text-[12px] font-medium text-[#24211E] leading-snug">
                      {product.gemstones}
                    </span>
                  </div>
                </div>

                <div className="flex items-start gap-2.5 pt-3 border-t border-[#E7E0DA]/75 sm:border-t-0 sm:pt-0 sm:border-l sm:pl-4">
                  <div className="w-7 h-7 rounded-full bg-[#F4ECF2] flex items-center justify-center shrink-0 mt-0.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#8E6D87]" />
                  </div>
                  <div className="min-w-0">
                    <span className="block text-[9.5px] font-semibold tracking-[0.16em] uppercase text-[#8C827A] mb-0.5">
                      Base & Finish
                    </span>
                    <span className="block text-[12px] font-medium text-[#24211E] leading-snug">
                      {product.metal || 'Solid Brass with Silver Polish'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Variant / Size Selector (shown when multiple active variants exist) */}
              {activeVariants.length > 1 && (
                <div className="mb-4 sm:mb-5">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[10.5px] font-semibold tracking-[0.16em] uppercase text-[#7A716A]">
                      Select {activeVariants[0].optionType && activeVariants[0].optionType !== 'Standard' ? activeVariants[0].optionType : 'Variant'}
                    </span>
                    {selectedVariantStale ? (
                      <span className="text-[11px] font-semibold text-rose-700">
                        Previous option unavailable — choose an active option
                      </span>
                    ) : selectedVariant && (
                      <span className="text-[11px] font-medium text-[#5C5652]">
                        {selectedVariant.stockQuantity > 0 ? `${selectedVariant.stockQuantity} in stock` : 'Sold out'}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {activeVariants.map((v) => {
                      const isSel = selectedVariant?.id === v.id;
                      const out = v.stockQuantity <= 0;
                      return (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => {
                            setSelectedVariantId(v.id);
                            setQuantity(1);
                          }}
                          className={`px-3.5 py-1.5 rounded-full text-xs font-medium border transition-all cursor-pointer ${
                            isSel
                              ? 'bg-[#24211E] text-white border-[#24211E] shadow-2xs'
                              : out
                                ? 'bg-[#F4F1EC] text-[#9E9793] border-[#E7E0DA] line-through'
                                : 'bg-white text-[#24211E] border-[#E7E0DA] hover:border-[#8E6D87]'
                          }`}
                        >
                          {v.optionValue && v.optionValue !== 'Standard' ? v.optionValue : v.variantName}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 5. Mobile Quantity Selector (Balanced Full-Width Row) */}
              <div className="flex md:hidden items-center justify-between py-2.5 px-3.5 bg-white/70 rounded-xl border border-[#E7E0DA]/85 mb-4">
                <span className="text-[10.5px] font-semibold text-[#292624] tracking-[0.18em] uppercase">Quantity</span>
                <div className="inline-flex items-center border border-[#E7E0DA] rounded-full bg-white px-1.5 py-0.5">
                  <button
                    onClick={() => setQuantity(Math.max(1, quantity - 1))}
                    disabled={isSoldOut || quantity <= 1}
                    className="w-8 h-7 flex items-center justify-center text-[#77716F] hover:text-[#292624] disabled:opacity-40 font-medium text-base active:scale-90 cursor-pointer"
                    aria-label="Decrease quantity"
                  >
                    −
                  </button>
                  <span className="w-7 text-center text-xs font-semibold text-[#292624] tabular-nums">{isSoldOut ? 0 : quantity}</span>
                  <button
                    onClick={() => setQuantity(Math.min(maxAvailableQty, quantity + 1))}
                    disabled={isSoldOut || quantity >= maxAvailableQty}
                    className="w-8 h-7 flex items-center justify-center text-[#77716F] hover:text-[#292624] disabled:opacity-40 font-medium text-base active:scale-90 cursor-pointer"
                    aria-label="Increase quantity"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* 6. DESKTOP ACTION STACK (Soft Mauve Add to Bag + Luxury Hero Buy Now / Sold-Out Contact Atelier) */}
              <div className="hidden md:flex flex-col gap-3 mb-6">
                {isSoldOut ? (
                  <>
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => setShowAtelierContact((prev) => !prev)}
                        className="flex-1 h-12 rounded-full bg-gradient-to-r from-[#24211E] via-[#342E2A] to-[#24211E] hover:from-[#171513] hover:via-[#24211E] hover:to-[#171513] text-[#FAF8F5] text-[11.5px] font-semibold tracking-[0.18em] uppercase transition-all duration-300 flex items-center justify-center gap-2 shadow-[0_6px_20px_rgba(36,33,30,0.22)] cursor-pointer active:scale-[0.99]"
                      >
                        <MessageCircle className="w-4 h-4 text-[#E7C697]" />
                        <span>{showAtelierContact ? 'Choose Contact Method' : 'Contact Atelier'}</span>
                      </button>

                      {/* Wishlist */}
                      <button
                        onClick={() => onToggleWishlist(product)}
                        className={`w-12 h-12 rounded-full border flex items-center justify-center transition-all shrink-0 hover:scale-105 active:scale-95 cursor-pointer ${
                          isWishlisted 
                            ? 'bg-[#E2D5E5]/60 text-[#8E6D87] border-[#8E6D87]' 
                            : 'bg-white text-[#292624] border-[#E7E0DA] hover:border-[#8E6D87]/50'
                        }`}
                        aria-label={isWishlisted ? 'Remove from wishlist' : 'Save to wishlist'}
                      >
                        <Heart className={`w-4 h-4 ${isWishlisted ? 'fill-[#8E6D87] text-[#8E6D87]' : 'text-[#5C5856]'}`} />
                      </button>
                    </div>

                    {showAtelierContact && (
                      <div className="p-3.5 rounded-2xl bg-white border border-[#E7E0DA] shadow-xs space-y-2.5 animate-fadeIn">
                        <p className="text-[11px] text-[#5C5652] font-medium">
                          This piece is currently sold out. Reach out directly for restock updates or made-to-order requests:
                        </p>
                        <div className="grid grid-cols-2 gap-2.5">
                          <a
                            href={whatsappContactUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="h-10 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold tracking-wider uppercase flex items-center justify-center gap-1.5 transition-colors shadow-2xs"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>WhatsApp</span>
                          </a>
                          <a
                            href={emailContactUrl}
                            className="h-10 rounded-xl bg-[#FAF8F5] hover:bg-[#F3EBF1] text-[#292624] border border-[#E7E0DA] hover:border-[#8E6D87]/50 text-[11px] font-semibold tracking-wider uppercase flex items-center justify-center gap-1.5 transition-colors"
                          >
                            <Mail className="w-3.5 h-3.5 text-[#8E6D87]" />
                            <span>Email Us</span>
                          </a>
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <div className="flex items-center gap-2.5">
                      {/* Inline Quantity Pill */}
                      <div className="inline-flex items-center h-11 border border-[#E7E0DA] rounded-full bg-white px-2 shrink-0">
                        <button
                          onClick={() => setQuantity(Math.max(1, quantity - 1))}
                          disabled={quantity <= 1}
                          className="w-7 h-7 flex items-center justify-center text-[#77716F] hover:text-[#292624] disabled:opacity-40 font-medium text-base active:scale-90 cursor-pointer transition-colors"
                          aria-label="Decrease quantity"
                        >
                          −
                        </button>
                        <span className="w-6 text-center text-xs font-semibold text-[#292624] tabular-nums">{quantity}</span>
                        <button
                          onClick={() => setQuantity(Math.min(maxAvailableQty, quantity + 1))}
                          disabled={quantity >= maxAvailableQty}
                          className="w-7 h-7 flex items-center justify-center text-[#77716F] hover:text-[#292624] disabled:opacity-40 font-medium text-base active:scale-90 cursor-pointer transition-colors"
                          aria-label="Increase quantity"
                        >
                          +
                        </button>
                      </div>

                      {/* Soft Signature Mauve Add to Bag */}
                      <button
                        onClick={() => {
                          onAddToCart(product, Math.min(quantity, maxAvailableQty), selectedVariant);
                          onClose();
                        }}
                        className="flex-1 h-11 rounded-full text-[11px] font-semibold tracking-[0.16em] uppercase transition-all flex items-center justify-center gap-2 bg-[#F3EBF1] hover:bg-[#EAE0E7] text-[#5B3D55] border border-[#8E6D87]/35 hover:border-[#8E6D87]/60 cursor-pointer active:scale-[0.98]"
                      >
                        <ShoppingBag className="w-4 h-4 text-[#8E6D87]" />
                        <span>Add to Bag</span>
                      </button>

                      {/* Wishlist */}
                      <button
                        onClick={() => onToggleWishlist(product)}
                        className={`w-11 h-11 rounded-full border flex items-center justify-center transition-all shrink-0 hover:scale-105 active:scale-95 cursor-pointer ${
                          isWishlisted 
                            ? 'bg-[#E2D5E5]/60 text-[#8E6D87] border-[#8E6D87]' 
                            : 'bg-white text-[#292624] border-[#E7E0DA] hover:border-[#8E6D87]/50'
                        }`}
                        aria-label={isWishlisted ? 'Remove from wishlist' : 'Save to wishlist'}
                      >
                        <Heart className={`w-4 h-4 ${isWishlisted ? 'fill-[#8E6D87] text-[#8E6D87]' : 'text-[#5C5856]'}`} />
                      </button>
                    </div>

                    {/* Primary Hero Buy Now Button with Lustre Sheen */}
                    <button
                      onClick={() => {
                        onBuyNow(product, Math.min(quantity, maxAvailableQty), selectedVariant);
                        onClose();
                      }}
                      className="group/buy w-full h-12 rounded-full text-[11.5px] font-semibold tracking-[0.2em] uppercase transition-all duration-300 flex items-center justify-center gap-2 hover-sheen bg-black hover:bg-[#141414] text-white shadow-[0_6px_20px_rgba(0,0,0,0.24)] hover:shadow-[0_10px_28px_rgba(0,0,0,0.34)] cursor-pointer active:scale-[0.99]"
                    >
                      <span>Buy Now</span>
                      <ArrowRight className="w-3.5 h-3.5 text-[#E7C697] group-hover/buy:translate-x-1 transition-transform duration-300" />
                    </button>
                  </>
                )}
              </div>

              {/* 7. Balanced 3-Column Trust Strip (Responsive Stack on Mobile, Zero Truncation) */}
              <div className="grid grid-cols-3 gap-1.5 sm:gap-2 py-2.5 px-2 sm:px-3 bg-[#F4EFE9]/75 rounded-xl border border-[#E7E0DA]/60 text-[10.5px] sm:text-[11px] text-[#5C5652] mb-4 sm:mb-5">
                <div className="flex flex-col sm:flex-row items-center justify-center text-center gap-1 sm:gap-1.5 leading-tight">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#8E6D87] shrink-0" />
                  <span>100% Skin-Safe</span>
                </div>
                <div className="flex flex-col sm:flex-row items-center justify-center text-center gap-1 sm:gap-1.5 leading-tight">
                  <Truck className="w-3.5 h-3.5 text-[#8E6D87] shrink-0" />
                  <span>Free Ship ₹3999+</span>
                </div>
                <div className="flex flex-col sm:flex-row items-center justify-center text-center gap-1 sm:gap-1.5 leading-tight">
                  <RefreshCw className="w-3.5 h-3.5 text-[#8E6D87] shrink-0" />
                  <span>48h Exchange</span>
                </div>
              </div>

              {/* 8. Specifications & Care Accordions */}
              <div className="divide-y divide-[#E7E0DA]/80 border-t border-b border-[#E7E0DA]/80 text-xs">
                {/* Specifications */}
                <div>
                  <button
                    onClick={() => toggleAccordion('specs')}
                    className="w-full py-3.5 flex items-center justify-between text-left font-semibold text-[#292624] hover:text-[#8E6D87] transition-colors cursor-pointer"
                  >
                    <span className="uppercase tracking-[0.15em] text-[10.5px]">Specifications & Materials</span>
                    <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${activeAccordion === 'specs' ? 'rotate-180' : ''}`} />
                  </button>
                  {activeAccordion === 'specs' && (
                    <div className="pb-4 text-[12px] text-[#5C5652] space-y-1.5 animate-fadeIn">
                      <p><strong className="text-[#24211E]">Base Metal:</strong> {product.metal || 'Solid Brass with Anti-Tarnish Finish'}</p>
                      <p><strong className="text-[#24211E]">Skin Safety:</strong> 100% Skin-safe & Hypoallergenic (Lead & Nickel Free)</p>
                      <p><strong className="text-[#24211E]">Craftsmanship:</strong> Curated from master craftsmanship clusters (Jaipur / Rajkot / Bengal)</p>
                      {product.dimensions && <p><strong className="text-[#24211E]">Dimensions:</strong> {product.dimensions}</p>}
                      {product.weight && <p><strong className="text-[#24211E]">Net Weight:</strong> {product.weight}</p>}
                      {curatedDetails.length > 0 && (
                        <ul className="list-disc list-inside mt-2 space-y-1 text-[#6E6764]">
                          {curatedDetails.map((d, i) => (
                            <li key={i}>{d}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </div>

                {/* Jewellery Care */}
                <div>
                  <button
                    onClick={() => toggleAccordion('care')}
                    className="w-full py-3.5 flex items-center justify-between text-left font-semibold text-[#292624] hover:text-[#8E6D87] transition-colors cursor-pointer"
                  >
                    <span className="uppercase tracking-[0.15em] text-[10.5px]">A Little Love & Care ♡</span>
                    <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${activeAccordion === 'care' ? 'rotate-180' : ''}`} />
                  </button>
                  {activeAccordion === 'care' && (
                    <div className="pb-4 text-[12px] text-[#5C5652] space-y-1.5 animate-fadeIn">
                      <p className="text-[#24211E] font-medium">Your jewellery is special, and with a little care, you can keep it beautiful for longer:</p>
                      <p>✨ Keep away from water, perfumes and lotions.</p>
                      <p>✨ Store each piece separately in a jewellery pouch or airtight box to prevent scratches and tangling.</p>
                      <p>✨ Keep away from direct sunlight, moisture and humidity.</p>
                      <p>✨ Clean gently with a soft, dry cloth after every use.</p>
                      <p>✨ Handle delicate pieces with love and care.</p>
                      <p className="italic text-[#8B5E86] pt-1">“A little reminder: Jewellery is made to make you shine. Treat every piece with love, and it will remain a beautiful part of your story. With love, Team Rass by Ridhima ♡”</p>
                    </div>
                  )}
                </div>
              </div>

            </div>
          </div>
        </div>

        {/* 3. PINNED MOBILE BOTTOM ACTION BAR (< md) */}
        <div className="md:hidden shrink-0 p-3 bg-white/98 backdrop-blur-md border-t border-[#E7E0DA] flex flex-col gap-2 z-30 shadow-[0_-4px_16px_rgba(0,0,0,0.06)]">
          {isSoldOut && showAtelierContact && (
            <div className="grid grid-cols-2 gap-2 animate-fadeIn">
              <a
                href={whatsappContactUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="h-10 rounded-full bg-emerald-600 text-white text-[11px] font-semibold tracking-wider uppercase flex items-center justify-center gap-1.5 shadow-xs"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>WhatsApp</span>
              </a>
              <a
                href={emailContactUrl}
                className="h-10 rounded-full bg-[#FAF8F5] text-[#292624] border border-[#E7E0DA] text-[11px] font-semibold tracking-wider uppercase flex items-center justify-center gap-1.5"
              >
                <Mail className="w-3.5 h-3.5 text-[#8E6D87]" />
                <span>Email Us</span>
              </a>
            </div>
          )}

          <div className="flex items-center gap-2">
            {isSoldOut ? (
              <button
                type="button"
                onClick={() => setShowAtelierContact((prev) => !prev)}
                className="flex-1 h-12 rounded-full bg-gradient-to-r from-[#24211E] via-[#342E2A] to-[#24211E] text-[#FAF8F5] text-[11px] font-semibold tracking-[0.14em] uppercase transition-all flex items-center justify-center gap-2 shadow-sm active:scale-95"
              >
                <MessageCircle className="w-4 h-4 text-[#E7C697]" />
                <span>{showAtelierContact ? 'Hide Contact Options' : 'Contact Atelier'}</span>
              </button>
            ) : (
              <>
                <button
                  onClick={() => {
                    onAddToCart(product, Math.min(quantity, maxAvailableQty), selectedVariant);
                    onClose();
                  }}
                  className="flex-1 h-12 rounded-full text-[11px] font-semibold tracking-[0.12em] uppercase transition-all flex items-center justify-center gap-1.5 bg-[#F3EBF1] hover:bg-[#EAE0E7] text-[#5B3D55] border border-[#8E6D87]/35 active:scale-95"
                >
                  <ShoppingBag className="w-3.5 h-3.5 text-[#8E6D87]" />
                  <span>Add to Bag</span>
                </button>

                <button
                  onClick={() => {
                    onBuyNow(product, Math.min(quantity, maxAvailableQty), selectedVariant);
                    onClose();
                  }}
                  className="flex-[1.2] h-12 rounded-full text-[11px] font-semibold tracking-[0.12em] uppercase transition-all flex items-center justify-center gap-1.5 bg-black hover:bg-[#141414] text-white shadow-sm active:scale-95"
                >
                  <span>Buy Now</span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#E7C697]" />
                </button>
              </>
            )}

            <button
              onClick={() => onToggleWishlist(product)}
              className={`w-12 h-12 rounded-full border border-[#E7E0DA] flex items-center justify-center transition-all shrink-0 active:scale-90 ${
                isWishlisted 
                  ? 'bg-[#E2D5E5] text-[#8E6D87] border-[#8E6D87]' 
                  : 'bg-white text-[#292624]'
              }`}
              aria-label={isWishlisted ? 'Remove from wishlist' : 'Save to wishlist'}
            >
              <Heart className={`w-4.5 h-4.5 ${isWishlisted ? 'fill-[#8E6D87]' : ''}`} />
            </button>
          </div>
        </div>

      </div>
    </div>
  );
};
