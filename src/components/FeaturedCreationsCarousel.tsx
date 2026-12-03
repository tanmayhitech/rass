import React, { useState, useRef, useEffect, useMemo } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Product } from '../types';
import { ProductCard } from './ProductCard';
import { AnalyticsService } from '../services/analyticsService';

interface FeaturedCreationsCarouselProps {
  products: Product[];
  wishlistIds: string[];
  cartProductIds?: string[];
  onToggleWishlist: (product: Product) => void;
  onSelectProduct: (product: Product) => void;
  onAddToCart: (product: Product, quantity: number) => void;
  onExploreAll: () => void;
}

export const FeaturedCreationsCarousel: React.FC<FeaturedCreationsCarouselProps> = ({
  products,
  wishlistIds,
  cartProductIds = [],
  onToggleWishlist,
  onSelectProduct,
  onAddToCart,
  onExploreAll,
}) => {
  const [activeTab, setActiveTab] = useState<'bestsellers' | 'new'>('new');
  const scrollRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(true);
  
  // Auto-scroll loop states
  const [isPaused, setIsPaused] = useState(false);
  const [hasInteracted, setHasInteracted] = useState(false);
  const [scrollCycle, setScrollCycle] = useState(0);
  const resumeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Desktop Drag-to-Scroll
  const [isDragging, setIsDragging] = useState(false);
  const dragStartXRef = useRef(0);
  const scrollStartXRef = useRef(0);
  const hasDraggedRef = useRef(false);

  // Derived filtered product lists:
  // 1. Newly Added: every newly added product (rass-prod-* or isNew, newest first), then tribal edits
  // 2. Bestsellers: most sold products from live order analytics, then pinned isBestseller items
  const newlyAddedProducts = useMemo(() => {
    const customNew = products
      .filter((p) => p.id.startsWith('rass-prod-') || p.isNew)
      .sort((a, b) => {
        const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return tb - ta;
      });
    const tribalFallback = products.filter(
      (p) => p.category === 'tribal' && !customNew.some((np) => np.id === p.id)
    );
    return [...customNew, ...tribalFallback];
  }, [products]);

  const bestsellerProducts = useMemo(() => {
    let topSoldIds: string[] = [];
    try {
      topSoldIds = AnalyticsService.getProductPerformance('units')
        .filter((perf) => perf.unitsSold > 0)
        .map((perf) => perf.productId);
    } catch {
      topSoldIds = [];
    }

    const soldRanked = topSoldIds
      .map((id) => products.find((p) => p.id === id))
      .filter((p): p is Product => Boolean(p));

    const pinnedBestsellers = products.filter(
      (p) => p.isBestseller && !soldRanked.some((sp) => sp.id === p.id)
    );

    const combined = [...soldRanked, ...pinnedBestsellers];
    return combined.length > 0 ? combined : newlyAddedProducts;
  }, [products, newlyAddedProducts]);

  const displayProducts = activeTab === 'bestsellers' ? bestsellerProducts : newlyAddedProducts;
  const visibleProducts = displayProducts.slice(0, 18);

  // Clean up any pending resume timeout on unmount
  useEffect(() => {
    return () => {
      if (resumeTimeoutRef.current) clearTimeout(resumeTimeoutRef.current);
    };
  }, []);

  // Auto-scroll loop: reliably advances carousel cards one slot at a time and wraps cleanly
  useEffect(() => {
    if (visibleProducts.length <= 1 || isPaused || isDragging) return;

    const interval = setInterval(() => {
      const container = scrollRef.current;
      if (!container) return;

      const { scrollLeft, scrollWidth, clientWidth } = container;
      if (scrollWidth <= clientWidth + 8) return;

      const cards = Array.from(container.children) as HTMLElement[];
      if (cards.length === 0) return;

      // If at or near the horizontal end, loop smoothly back to the first card
      if (scrollLeft + clientWidth >= scrollWidth - 20) {
        container.scrollTo({ left: 0, behavior: 'smooth' });
      } else {
        // Find the next card whose offsetLeft is meaningfully ahead of scrollLeft
        const nextCard = cards.find((card) => card.offsetLeft > scrollLeft + 24);
        const fallbackStep = cards[0].offsetWidth + (window.innerWidth >= 640 ? 24 : 16);
        const targetLeft = nextCard
          ? Math.min(nextCard.offsetLeft, scrollWidth - clientWidth)
          : Math.min(scrollLeft + fallbackStep, scrollWidth - clientWidth);

        container.scrollTo({ left: targetLeft, behavior: 'smooth' });
      }
      setScrollCycle((c) => c + 1);
    }, 2800);

    return () => clearInterval(interval);
  }, [isPaused, isDragging, activeTab, visibleProducts.length]);

  const handleUserInteractionStart = () => {
    if (resumeTimeoutRef.current) clearTimeout(resumeTimeoutRef.current);
    setHasInteracted(true);
    setIsPaused(true);
  };

  const handleUserInteractionEnd = () => {
    if (resumeTimeoutRef.current) clearTimeout(resumeTimeoutRef.current);
    resumeTimeoutRef.current = setTimeout(() => {
      setIsPaused(false);
    }, 3500);
  };

  const handleTabChange = (tab: 'bestsellers' | 'new') => {
    handleUserInteractionStart();
    setActiveTab(tab);
    if (scrollRef.current) {
      scrollRef.current.scrollTo({ left: 0, behavior: 'smooth' });
    }
    setScrollCycle((c) => c + 1);
    handleUserInteractionEnd();
  };

  const handleScroll = () => {
    if (scrollRef.current) {
      const { scrollLeft, scrollWidth, clientWidth } = scrollRef.current;
      setCanScrollLeft(scrollLeft > 10);
      setCanScrollRight(scrollLeft < scrollWidth - clientWidth - 10);
    }
  };

  // Desktop Mouse Drag Handlers
  const handleMouseDown = (e: React.MouseEvent) => {
    if (!scrollRef.current) return;
    setIsDragging(true);
    hasDraggedRef.current = false;
    dragStartXRef.current = e.pageX - scrollRef.current.offsetLeft;
    scrollStartXRef.current = scrollRef.current.scrollLeft;
    handleUserInteractionStart();
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging || !scrollRef.current) return;
    e.preventDefault();
    const x = e.pageX - scrollRef.current.offsetLeft;
    const walk = (x - dragStartXRef.current) * 1.35;
    if (Math.abs(walk) > 6) {
      hasDraggedRef.current = true;
    }
    scrollRef.current.scrollLeft = scrollStartXRef.current - walk;
  };

  const handleMouseUpOrLeave = () => {
    if (isDragging) {
      setIsDragging(false);
      handleUserInteractionEnd();
    }
  };

  const handleCardClick = (product: Product) => {
    if (hasDraggedRef.current) return;
    onSelectProduct(product);
  };

  const scroll = (direction: 'left' | 'right') => {
    handleUserInteractionStart();
    if (scrollRef.current) {
      const firstCard = scrollRef.current.firstElementChild as HTMLElement | null;
      const scrollDistance = firstCard 
        ? firstCard.offsetWidth + (window.innerWidth >= 640 ? 24 : 16) 
        : clientWidthRatio(scrollRef.current.clientWidth);

      const offset = direction === 'left' ? -scrollDistance : scrollDistance;
      scrollRef.current.scrollBy({ left: offset, behavior: 'smooth' });
      setScrollCycle((c) => c + 1);
    }
    handleUserInteractionEnd();
  };

  const clientWidthRatio = (width: number) => {
    if (width >= 1024) return width / 3;
    if (width >= 640) return width / 2;
    return width * 0.85;
  };

  if (displayProducts.length === 0) return null;

  return (
    <section 
      className="w-full max-w-[1280px] mx-auto px-3 xs:px-4 sm:px-8 lg:px-12 pt-14 xs:pt-16 sm:pt-20 lg:pt-24 pb-12 sm:pb-20"
    >
      {/* Symmetrically Centered Luxury Minimal Editorial Header */}
      <div className="text-center max-w-3xl mx-auto mb-9 sm:mb-14 px-2 sm:px-4">
        
        {/* Eyebrow: Subtle Gradient Hairline Rules with Editorial Spacing */}
        <div className="flex items-center justify-center gap-2 sm:gap-4 mb-3.5 sm:mb-5">
          <div className="w-4 sm:w-16 h-[1px] bg-gradient-to-r from-transparent to-[#8E6D87]/45 shrink-0" />
          <span className="font-sans font-semibold text-[9.5px] sm:text-[11px] tracking-[0.16em] sm:tracking-[0.28em] text-[#7A5973] uppercase select-none whitespace-nowrap">
            {activeTab === 'new' ? 'CURATED CREATIONS • NEW TRIBAL EDIT' : 'CURATED CREATIONS • SIGNATURE EDIT'}
          </span>
          <div className="w-4 sm:w-16 h-[1px] bg-gradient-to-l from-transparent to-[#8E6D87]/45 shrink-0" />
        </div>

        {/* Main Title with Generous Breathing Room & Editorial Serif Accent */}
        <h2 className="font-editorial text-[32px] sm:text-[46px] lg:text-[52px] leading-[1.1] text-[#24211E] font-normal tracking-[-0.015em] transition-all duration-300">
          {activeTab === 'new' ? (
            <>The Rass <span className="font-serif italic font-normal text-[#8E6D87]">Collection</span></>
          ) : (
            <>Signature <span className="font-serif italic font-normal text-[#8E6D87]">Bestsellers</span></>
          )}
        </h2>

        {/* Subtitle with Balanced Measure & Airy 3-Line Rhythm */}
        <p className="font-sans text-[13.5px] sm:text-[15.5px] text-[#635C58] mt-3.5 sm:mt-4 font-normal leading-[1.7] max-w-[310px] sm:max-w-[430px] mx-auto transition-all duration-300">
          {activeTab === 'new'
            ? 'Handcrafted hasalis, coin drop chokers, and silver malas curated from heritage artisan clusters in Rajasthan and Bengal.'
            : 'Our most coveted statement hasalis, royal bridal chokers, temple jhumkas, and everyday heirloom earrings adored by patrons.'}
        </p>

        {/* Minimal Luxury Capsule Switcher with Animated Sliding Pill */}
        <div className="flex justify-center mt-7 sm:mt-10">
          <div className="relative inline-grid grid-cols-2 items-center p-1 sm:p-1.5 bg-[#F3EEE8] rounded-full border border-[#E4DDD4] shadow-sm select-none">
            {/* Smooth Sliding Pill Indicator (GPU-accelerated 60fps) */}
            <div
              className={`absolute top-1 bottom-1 sm:top-1.5 sm:bottom-1.5 w-[calc(50%-4px)] sm:w-[calc(50%-6px)] rounded-full bg-[#24211E] shadow-sm transition-transform duration-300 ease-[cubic-bezier(0.25,1,0.5,1)] pointer-events-none ${
                activeTab === 'new'
                  ? 'translate-x-1 sm:translate-x-1.5'
                  : 'translate-x-[calc(100%+4px)] sm:translate-x-[calc(100%+6px)]'
              }`}
              aria-hidden="true"
            />

            <button
              onClick={() => handleTabChange('new')}
              className={`relative z-10 flex items-center justify-center gap-1.5 xs:gap-2 px-4 xs:px-5 sm:px-6 py-2 rounded-full text-[11.5px] sm:text-[12.5px] font-sans font-medium tracking-wide transition-colors duration-200 cursor-pointer whitespace-nowrap ${
                activeTab === 'new'
                  ? 'text-[#FAF8F5]'
                  : 'text-[#6D6764] hover:text-[#24211E]'
              }`}
            >
              <span>Newly Added</span>
            </button>

            <button
              onClick={() => handleTabChange('bestsellers')}
              className={`relative z-10 flex items-center justify-center px-4 xs:px-5 sm:px-6 py-2 rounded-full text-[11.5px] sm:text-[12.5px] font-sans font-medium tracking-wide transition-colors duration-200 cursor-pointer whitespace-nowrap ${
                activeTab === 'bestsellers'
                  ? 'text-[#FAF8F5]'
                  : 'text-[#6D6764] hover:text-[#24211E]'
              }`}
            >
              <span>Bestsellers</span>
            </button>
          </div>
        </div>

      </div>

      {/* Carousel Container */}
      <div
        className="relative group/carousel"
        onMouseEnter={handleUserInteractionStart}
        onMouseLeave={handleUserInteractionEnd}
        onTouchStart={handleUserInteractionStart}
        onTouchEnd={handleUserInteractionEnd}
      >
        {/* Floating Left Carousel Arrow (Desktop Only - Smooth Slide & Reveal on Hover) */}
        {canScrollLeft && (
          <button
            onClick={() => scroll('left')}
            className="hidden md:flex absolute -left-3 lg:-left-5 top-1/2 -translate-y-1/2 z-20 w-11 h-11 rounded-full bg-white/95 hover:bg-[#292624] text-[#292624] hover:text-white border border-[#E7E0DA] shadow-lg backdrop-blur-md items-center justify-center transition-all duration-300 opacity-0 group-hover/carousel:opacity-100 hover:scale-105 active:scale-95 cursor-pointer -translate-x-2 group-hover/carousel:translate-x-0"
            aria-label="Scroll left"
          >
            <ChevronLeft className="w-5 h-5 stroke-[1.75]" />
          </button>
        )}

        {/* Floating Right Carousel Arrow (Desktop Only - Smooth Slide & Reveal on Hover) */}
        {canScrollRight && (
          <button
            onClick={() => scroll('right')}
            className="hidden md:flex absolute -right-3 lg:-right-5 top-1/2 -translate-y-1/2 z-20 w-11 h-11 rounded-full bg-white/95 hover:bg-[#292624] text-[#292624] hover:text-white border border-[#E7E0DA] shadow-lg backdrop-blur-md items-center justify-center transition-all duration-300 opacity-0 group-hover/carousel:opacity-100 hover:scale-105 active:scale-95 cursor-pointer translate-x-2 group-hover/carousel:translate-x-0"
            aria-label="Scroll right"
          >
            <ChevronRight className="w-5 h-5 stroke-[1.75]" />
          </button>
        )}

        {/* Horizontal Track with Drag-to-Scroll (Snap enabled on interaction so initial LCP is never aborted) */}
        <div
          ref={scrollRef}
          key={activeTab}
          onScroll={handleScroll}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUpOrLeave}
          className={`flex gap-4 sm:gap-6 overflow-x-auto no-scrollbar pb-4 px-1 cursor-grab active:cursor-grabbing ${
            isDragging ? 'select-none pointer-events-auto' : ''
          }`}
          style={{ scrollSnapType: hasInteracted && isPaused && !isDragging ? 'x proximity' : 'none' }}
        >
          {visibleProducts.map((product, idx) => (
            <div
              key={product.id}
              className="w-[82vw] sm:w-[calc(50%-12px)] lg:w-[calc(33.333%-16px)] shrink-0"
              style={{ scrollSnapAlign: 'start' }}
            >
              <ProductCard
                product={product}
                isWishlisted={wishlistIds.includes(product.id)}
                isInCart={cartProductIds.includes(product.id)}
                onToggleWishlist={onToggleWishlist}
                onSelectProduct={handleCardClick}
                onAddToCart={onAddToCart}
                priority={idx < 3}
              />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
