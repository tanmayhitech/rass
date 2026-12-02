import React, { useState } from 'react';
import { Heart, Eye, Check, Plus } from 'lucide-react';
import { Product } from '../types';
import { getOptimizedImageUrl, handleImageError } from '../utils/imageOptimizer';

interface ProductCardProps {
  product: Product;
  isWishlisted: boolean;
  isInCart?: boolean;
  onToggleWishlist: (product: Product) => void;
  onSelectProduct: (product: Product) => void;
  onAddToCart: (product: Product, quantity: number) => void;
  isSingleColumnMobile?: boolean;
  priority?: boolean;
}

export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  isWishlisted,
  isInCart = false,
  onToggleWishlist,
  onSelectProduct,
  onAddToCart,
  isSingleColumnMobile = false,
  priority = false,
}) => {
  const [isJustAdded, setIsJustAdded] = useState(false);
  const rawImage = product.cleanImage || product.image;
  const optimizedImage = getOptimizedImageUrl(rawImage);

  const activeVariants = (product.variants || []).filter((v) => v.isActive !== false);
  const hasMultipleVariants = activeVariants.length > 1;
  const isSoldOut = !product.inStock || (product.stockCount !== undefined && product.stockCount <= 0);
  const isAdded = isInCart || isJustAdded;

  const handleAddToCart = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isSoldOut) return;
    if (hasMultipleVariants) {
      onSelectProduct(product);
      return;
    }
    onAddToCart(product, 1);
    setIsJustAdded(true);
    setTimeout(() => setIsJustAdded(false), 1200);
  };

  return (
    <div className={`group relative bg-white rounded-[12px] sm:rounded-[14px] border border-[#E7E0DA]/70 shadow-subtle hover:shadow-lg hover:-translate-y-1 transition-all duration-500 ease-out overflow-hidden flex flex-col justify-between w-full`}>
      
      {/* 1. PHOTOGRAPHY AREA (PORTRAIT ASPECT RATIO 3/4) */}
      <div 
        onClick={() => onSelectProduct(product)}
        className="relative aspect-[3/4] overflow-hidden bg-[#F4F1EC] cursor-pointer select-none hover-sheen"
      >
        <img
          src={optimizedImage}
          alt={product.name}
          className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-700 ease-out"
          loading={priority ? 'eager' : 'lazy'}
          {...({ fetchpriority: priority ? 'high' : 'low' } as any)}
          decoding="async"
          onError={(e) => handleImageError(e, rawImage)}
        />

        {/* Soft vignette overlay on hover */}
        <div 
          className="absolute inset-0 bg-gradient-to-t from-black/20 via-transparent to-black/5 opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none" 
          aria-hidden="true" 
        />

        {/* Sold Out Badge */}
        {isSoldOut && (
          <span className="absolute top-2.5 left-2.5 sm:top-3.5 sm:left-3.5 px-2.5 py-1 rounded-full bg-[#24211E]/90 text-white text-[9.5px] font-semibold tracking-[0.14em] uppercase z-10 shadow-sm">
            Sold Out
          </span>
        )}

        {/* Floating Wishlist Heart */}
        <button
          onClick={(e) => {
            e.stopPropagation();
            onToggleWishlist(product);
          }}
          className={`absolute top-2.5 right-2.5 sm:top-3.5 sm:right-3.5 w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center transition-all duration-200 z-10 border shadow-sm backdrop-blur-sm active:scale-90 cursor-pointer ${
            isWishlisted
              ? 'bg-white border-[#8E6D87]/35 text-[#8E6D87]'
              : 'bg-white/90 hover:bg-white border-[#E7E0DA]/80 text-[#292624]'
          }`}
          aria-label={isWishlisted ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`}
        >
          <Heart className={`w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[1.75] transition-transform duration-200 ${isWishlisted ? 'fill-[#8E6D87] text-[#8E6D87] animate-heart-snap' : 'text-[#292624]'}`} />
        </button>

        {/* Desktop Quick View Overlay on Hover */}
        <button
          onClick={(e) => {
            e.stopPropagation();
            onSelectProduct(product);
          }}
          className="hidden md:flex absolute inset-x-4 bottom-3 opacity-0 group-hover:opacity-100 translate-y-2 group-hover:translate-y-0 transition-all duration-300 py-2.5 bg-white/95 hover:bg-white text-[#292624] text-[10.5px] font-semibold tracking-[0.2em] uppercase rounded-full shadow-md backdrop-blur-md items-center justify-center gap-1.5 border border-[#E7E0DA] z-10 cursor-pointer"
        >
          <Eye className="w-3.5 h-3.5 text-[#A783A2]" />
          <span>Quick View</span>
        </button>

        {/* Mobile Quick View Pill */}
        <button
          onClick={(e) => {
            e.stopPropagation();
            onSelectProduct(product);
          }}
          className="md:hidden absolute bottom-2 right-2 w-8 h-8 rounded-full bg-white/90 text-[#292624] border border-[#E7E0DA]/80 shadow-sm backdrop-blur-sm flex items-center justify-center z-10 active:scale-90 cursor-pointer"
          aria-label={`Quick view ${product.name}`}
        >
          <Eye className="w-3.5 h-3.5 text-[#8E6D87]" />
        </button>
      </div>

      {/* 2. CARD CONTENT & TYPOGRAPHY (WITH CLEAN BG UNDER TEXT) */}
      <div className="bg-white p-2.5 sm:p-4 flex flex-col justify-between flex-1">
        <div>
          {/* Product Title (Clean modern sans-serif with uniform height) */}
          <h3
            onClick={() => onSelectProduct(product)}
            className="font-sans text-[12.5px] sm:text-[14px] font-medium text-[#24211E] tracking-tight leading-snug cursor-pointer hover:text-[#A783A2] transition-colors line-clamp-2 min-h-[34px] sm:min-h-[40px]"
            title={product.name}
          >
            {product.name}
          </h3>

          {/* Metal Subtitle */}
          <p className="text-[10px] sm:text-[11.5px] font-sans text-[#68605A] mt-0.5 truncate font-normal">
            {product.metal || '18K Gold Vermeil'}
          </p>
        </div>

        {/* 3. PRICE & SLEEK + ADD CTA */}
        <div className="pt-2 sm:pt-3 flex items-center justify-between gap-1 sm:gap-2">
          {/* Price Container */}
          <div className="flex items-baseline gap-1 sm:gap-1.5 min-w-0 flex-wrap">
            <span className="font-sans text-[13px] sm:text-[15.5px] font-semibold text-[#24211E] tracking-tight whitespace-nowrap">
              ₹{product.price.toLocaleString('en-IN')}
            </span>
            {product.originalPrice && (
              <span className="font-sans text-[10px] sm:text-[11.5px] text-[#6E6761] line-through whitespace-nowrap">
                ₹{product.originalPrice.toLocaleString('en-IN')}
              </span>
            )}
          </div>

          {/* Sleek + Add / Enquire CTA */}
          <button
            onClick={(e) => {
              if (isSoldOut) {
                e.stopPropagation();
                onSelectProduct(product);
                return;
              }
              handleAddToCart(e);
            }}
            className={`h-7 sm:h-8 rounded-full text-[10.5px] font-sans font-medium tracking-[0.06em] uppercase transition-all duration-200 flex items-center justify-center shrink-0 cursor-pointer ${
              isSingleColumnMobile 
                ? 'px-3 gap-1' 
                : isSoldOut ? 'px-2.5 sm:px-3' : 'w-7 sm:w-auto px-0 sm:px-3 sm:gap-1'
            } ${
              isSoldOut
                ? 'bg-[#F3EBF1] hover:bg-[#8E6D87] text-[#5B3D55] hover:text-white border border-[#8E6D87]/35 shadow-xs active:scale-95'
                : isAdded 
                  ? 'bg-[#8E6D87] text-white shadow-sm ring-1 ring-[#8E6D87]/40 active:scale-90' 
                  : 'bg-[#24211E] hover:bg-[#8E6D87] text-white shadow-sm active:scale-90'
            }`}
            aria-label={isSoldOut ? `Contact Atelier about ${product.name}` : isAdded ? `${product.name} is in your bag` : `Add ${product.name} to bag`}
          >
            {isSoldOut ? (
              <span>Enquire</span>
            ) : hasMultipleVariants ? (
              <span className={isSingleColumnMobile ? 'px-1' : 'px-1.5 sm:px-0'}>Select</span>
            ) : isAdded ? (
              <>
                <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                <span className={isSingleColumnMobile ? 'inline' : 'hidden sm:inline'}>Added</span>
              </>
            ) : (
              <>
                <Plus className="w-3.5 h-3.5 stroke-[2.2]" />
                <span className={isSingleColumnMobile ? 'inline' : 'hidden sm:inline'}>Add</span>
              </>
            )}
          </button>
        </div>
      </div>

    </div>
  );
};
