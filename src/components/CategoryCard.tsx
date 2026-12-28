import React from 'react';
import { ArrowRight } from 'lucide-react';
import { ProductCategory } from '../types';
import { getOptimizedImageUrl, handleImageError } from '../utils/imageOptimizer';

// Signature Sacred 5-Petal Lotus Crest & Tapered Horizontal Accent Wings
const LotusCrest: React.FC<{ className?: string }> = ({ className = 'w-full h-auto' }) => (
  <svg viewBox="0 0 402 60" fill="currentColor" className={className} xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path fillRule="evenodd" d="M 0 46 L 8 46 L 9 47 L 45 47 L 46 48 L 142 48 L 143 47 L 143 45 L 142 44 L 54 44 L 53 45 L 10 45 L 9 46 Z M 257 46 L 260 48 L 284 48 L 285 47 L 376 47 L 377 46 L 400 46 L 398 45 L 374 45 L 373 44 L 335 44 L 334 43 L 258 43 Z M 250 30 L 240 30 L 239 31 L 237 31 L 233 33 L 231 35 L 231 36 L 234 34 L 237 34 L 238 33 L 242 33 L 243 34 L 239 42 L 232 49 L 224 53 L 221 53 L 220 54 L 212 54 L 211 53 L 207 53 L 206 52 L 207 51 L 215 49 L 219 46 L 220 46 L 227 39 L 231 31 L 231 28 L 232 27 L 232 22 L 233 21 L 233 16 L 229 16 L 228 17 L 226 17 L 217 22 L 215 25 L 213 23 L 213 20 L 209 12 L 200 0 L 191 12 L 188 18 L 187 23 L 186 24 L 185 24 L 182 21 L 179 20 L 177 18 L 175 18 L 171 16 L 168 16 L 168 26 L 169 27 L 169 30 L 171 33 L 171 35 L 173 37 L 175 41 L 182 47 L 188 50 L 191 50 L 194 52 L 193 53 L 190 53 L 189 54 L 181 54 L 180 53 L 174 52 L 167 48 L 161 42 L 160 39 L 157 35 L 158 33 L 162 33 L 163 34 L 166 34 L 169 36 L 169 35 L 167 33 L 163 31 L 161 31 L 160 30 L 151 30 L 151 33 L 155 41 L 158 44 L 158 45 L 162 49 L 163 49 L 168 53 L 172 54 L 173 55 L 177 55 L 178 56 L 188 56 L 189 55 L 191 55 L 192 54 L 194 54 L 195 53 L 197 53 L 201 51 L 203 53 L 205 53 L 209 55 L 212 55 L 213 56 L 222 56 L 223 55 L 230 54 L 237 49 L 238 49 L 243 44 L 243 43 L 247 38 Z M 205 49 L 206 48 L 207 49 L 206 50 Z M 227 21 L 228 22 L 228 29 L 223 39 L 214 47 L 210 48 L 209 49 L 207 49 L 206 48 L 210 44 L 210 43 L 213 39 L 214 33 L 215 32 L 215 28 L 220 23 L 224 22 L 225 21 Z M 173 21 L 176 21 L 180 23 L 185 28 L 186 30 L 186 36 L 187 37 L 187 39 L 189 41 L 191 45 L 195 48 L 194 49 L 191 49 L 185 46 L 177 39 L 172 29 L 172 22 Z M 200 9 L 206 16 L 211 27 L 211 34 L 210 35 L 210 37 L 207 43 L 200 50 L 195 46 L 195 45 L 191 40 L 191 38 L 189 34 L 189 28 L 190 27 L 190 24 L 194 16 Z" />
  </svg>
);

// Tapered Horizontal Accent Divider Bar
const TaperedWingDivider: React.FC<{ className?: string }> = ({ className = 'w-full h-auto' }) => (
  <svg viewBox="0 0 320 8" fill="currentColor" className={className} xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="M 0 4 Q 80 1, 160 1 Q 240 1, 320 4 Q 240 7, 160 7 Q 80 7, 0 4 Z" />
  </svg>
);

interface CategoryCardProps {
  id: ProductCategory | 'all';
  itemId?: string;
  title: string;
  subtitle?: string;
  image: string;
  cleanImage?: string;
  heightClass: string;
  onClick: (category: ProductCategory | 'all') => void;
  priority?: boolean;
  isCustom?: boolean;
}

const MOBILE_COMPACT_HEIGHT_MAP: Record<string, string> = {
  'aspect-[1/1]': 'aspect-[1/0.86] sm:aspect-[1/1]',
  'aspect-[1/1.14]': 'aspect-[1/0.96] sm:aspect-[1/1.14]',
  'aspect-[1/1.10]': 'aspect-[1/0.92] sm:aspect-[1/1.10]',
  'aspect-[1/1.30]': 'aspect-[1/1.08] sm:aspect-[1/1.30]',
  'aspect-[1/1.24]': 'aspect-[1/1.02] sm:aspect-[1/1.24]',
  'aspect-[1/0.82]': 'aspect-[1/0.72] sm:aspect-[1/0.82]',
  'aspect-[1/1.40]': 'aspect-[1/1.12] sm:aspect-[1/1.40]',
  'aspect-[1/1.08]': 'aspect-[1/0.90] sm:aspect-[1/1.08]',
  'aspect-[1/0.76]': 'aspect-[1/0.70] sm:aspect-[1/0.76]',
};

export const CategoryCard: React.FC<CategoryCardProps> = ({
  id,
  itemId,
  title,
  subtitle,
  image,
  cleanImage,
  heightClass,
  onClick,
  priority = false,
  isCustom = false,
}) => {
  // Check if this card is one of the requested minimalist text cards (exact moodboard inspiration)
  const isJhumka = !isCustom && (itemId === 'cat-jhumka' || id === 'jhumka' || title.toUpperCase() === 'JHUMKA');
  const isKadas = !isCustom && (itemId === 'cat-kadas' || id === 'kadas' || title.toUpperCase() === 'KADAS');
  const isJoyBundle =
    !isCustom &&
    (itemId === 'cat-promo-4for999' ||
      itemId === 'cat-promo-joy-bundle' ||
      title.toUpperCase().includes('JOY BUNDLE') ||
      title.toUpperCase().includes('BUY 4'));
  const responsiveHeightClass = MOBILE_COMPACT_HEIGHT_MAP[heightClass] || heightClass;

  // Prioritize active live image (including custom replaced photos) with cleanImage fallback
  const displayImage = image || cleanImage;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onClick(id);
    }
  };

  // --- 1. JHUMKA TEXT CARD (Theme Pink #A783A2 with Bespoke Lotus Calligraphy in Luminous Sage) ---
  if (isJhumka) {
    return (
      <div
        onClick={() => onClick(id)}
        role="button"
        tabIndex={0}
        onKeyDown={handleKeyDown}
        className={`group relative w-full overflow-hidden rounded-[8px] sm:rounded-[14px] cursor-pointer hover:-translate-y-1.5 active:scale-[0.98] transition-all duration-500 ease-out ${responsiveHeightClass} focus:outline-none focus:ring-2 focus:ring-[#A783A2] focus:ring-offset-2 flex items-center justify-center select-none bg-[#A783A2] p-1 xs:p-1.5 sm:p-4 lg:p-5 ring-1 ring-inset ring-white/25 shadow-[inset_0_1px_1px_rgba(255,255,255,0.25)] hover:shadow-[0_18px_38px_-8px_rgba(167,131,162,0.48)] hover-sheen`}
        aria-label="View Jhumka collection"
      >
        {/* Luxury Stationery Tactile Background with Soft Center Radiance */}
        <img
          src={getOptimizedImageUrl('/images/card_bg_jhumka.png')}
          alt=""
          className="absolute inset-0 w-full h-full object-cover object-center transform group-hover:scale-[1.03] transition-transform duration-700 ease-out pointer-events-none"
          loading={priority ? 'eager' : 'lazy'}
          {...({ fetchpriority: priority ? 'high' : 'low' } as any)}
          decoding="async"
          onError={(e) => handleImageError(e, '/images/card_bg_jhumka.png')}
        />

        {/* Bespoke Royal Passe-Partout Inset Hairline Frame */}
        <div className="absolute inset-1 xs:inset-1.5 sm:inset-3.5 border border-white/20 sm:border-white/25 rounded-[5px] sm:rounded-[8px] pointer-events-none z-10 flex flex-col justify-between p-0.5 sm:p-1 transition-all duration-500 group-hover:border-white/40">
          <div className="hidden sm:flex justify-between items-start text-white/35 text-[6px] sm:text-[7px] leading-none select-none">
            <span>✦</span>
            <span>✦</span>
          </div>
          <div className="hidden sm:flex justify-between items-end text-white/35 text-[6px] sm:text-[7px] leading-none select-none">
            <span>✦</span>
            <span>✦</span>
          </div>
        </div>

        {/* Center Dramatic Artwork: User's Exact Sacred Lotus & Winged Calligraphy for JHUMKA in Crisp Luminous Sage */}
        <div className="relative z-10 w-[92%] xs:w-[90%] sm:w-[86%] max-w-[380px] flex items-center justify-center transition-transform duration-500 group-hover:scale-105">
          <img
            src={getOptimizedImageUrl('/images/jhumka_motif_sage_3x.png')}
            alt="Jhumka"
            width={560}
            height={228}
            className="w-full h-auto object-contain select-none pointer-events-none drop-shadow-[0_1px_1.5px_rgba(0,0,0,0.12)]"
            loading={priority ? 'eager' : 'lazy'}
            {...({ fetchpriority: priority ? 'high' : 'low' } as any)}
            decoding="async"
            onError={(e) => handleImageError(e, '/images/jhumka_motif_sage_3x.png')}
          />
        </div>
      </div>
    );
  }

  // --- 2. KADAS TEXT CARD (Theme Sage Green #C8D4C1 with Sacred Lotus & Calligraphy for कड़ा in Pink) ---
  if (isKadas) {
    return (
      <div
        onClick={() => onClick(id)}
        role="button"
        tabIndex={0}
        onKeyDown={handleKeyDown}
        className={`group relative w-full overflow-hidden rounded-[8px] sm:rounded-[14px] cursor-pointer hover:-translate-y-1.5 active:scale-[0.98] transition-all duration-500 ease-out ${responsiveHeightClass} focus:outline-none focus:ring-2 focus:ring-[#C8D4C1] focus:ring-offset-2 flex items-center justify-center select-none bg-[#C8D4C1] p-1 xs:p-1.5 sm:p-4 lg:p-5 ring-1 ring-inset ring-black/10 shadow-[inset_0_1px_2px_rgba(255,255,255,0.4)] hover:shadow-[0_12px_28px_-8px_rgba(180,195,173,0.35)] hover-sheen`}
        aria-label="View Kadas collection"
      >
        {/* Luxury Stationery Tactile Background with Soft Center Radiance */}
        <img
          src={getOptimizedImageUrl('/images/card_bg_kadas.png')}
          alt=""
          className="absolute inset-0 w-full h-full object-cover object-center transform group-hover:scale-[1.03] transition-transform duration-700 ease-out pointer-events-none"
          loading={priority ? 'eager' : 'lazy'}
          {...({ fetchpriority: priority ? 'high' : 'low' } as any)}
          decoding="async"
          onError={(e) => handleImageError(e, '/images/card_bg_kadas.png')}
        />

        {/* Bespoke Royal Passe-Partout Inset Hairline Frame in Theme Plum */}
        <div className="absolute inset-1 xs:inset-1.5 sm:inset-3.5 border border-[#844C7F]/20 sm:border-[#844C7F]/25 rounded-[5px] sm:rounded-[8px] pointer-events-none z-10 flex flex-col justify-between p-0.5 sm:p-1 transition-all duration-500 group-hover:border-[#844C7F]/40">
          <div className="hidden sm:flex justify-between items-start text-[#844C7F]/35 text-[6px] sm:text-[7px] leading-none select-none">
            <span>✦</span>
            <span>✦</span>
          </div>
          <div className="hidden sm:flex justify-between items-end text-[#844C7F]/35 text-[6px] sm:text-[7px] leading-none select-none">
            <span>✦</span>
            <span>✦</span>
          </div>
        </div>

        {/* Center Dramatic Artwork: Sacred Lotus Flower & Winged Calligraphy for कड़ा in Rich Theme Pink - Perfectly Centered */}
        <div className="relative z-10 w-[92%] xs:w-[90%] sm:w-[86%] max-w-[380px] flex items-center justify-center transition-transform duration-500 group-hover:scale-105">
          <img
            src={getOptimizedImageUrl('/images/kada_motif_pink_3x.png')}
            alt="कड़ा"
            width={560}
            height={212}
            className="w-full h-auto object-contain select-none pointer-events-none drop-shadow-[0_1px_1.5px_rgba(0,0,0,0.08)]"
            loading={priority ? 'eager' : 'lazy'}
            {...({ fetchpriority: priority ? 'high' : 'low' } as any)}
            decoding="async"
            onError={(e) => handleImageError(e, '/images/kada_motif_pink_3x.png')}
          />
        </div>
      </div>
    );
  }

  // --- 3. JOY BUNDLE PROMO CARD (Theme Mauve #A783A2 with Crisp Vector Lotus & Live Editorial Typography) ---
  if (isJoyBundle) {
    return (
      <div
        onClick={() => onClick('all')}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onClick('all');
          }
        }}
        className={`group relative w-full overflow-hidden rounded-[8px] sm:rounded-[14px] cursor-pointer hover:-translate-y-1.5 active:scale-[0.98] transition-all duration-500 ease-out ${responsiveHeightClass} focus:outline-none focus:ring-2 focus:ring-[#A783A2] focus:ring-offset-2 flex items-center justify-center select-none bg-[#A783A2] p-1 sm:p-3 ring-1 ring-inset ring-white/25 shadow-[inset_0_1px_1px_rgba(255,255,255,0.25)] hover:shadow-[0_12px_28px_-8px_rgba(167,131,162,0.42)] hover-sheen`}
        aria-label="Joy Bundle — Choose any 3 products excluding Toran for ₹2,200"
      >
        {/* Luxury Stationery Tactile Background with Soft Center Radiance */}
        <img
          src={getOptimizedImageUrl('/images/card_bg_buy4.png')}
          alt=""
          className="absolute inset-0 w-full h-full object-cover object-center transform group-hover:scale-[1.03] transition-transform duration-700 ease-out pointer-events-none"
          loading={priority ? 'eager' : 'lazy'}
          {...({ fetchpriority: priority ? 'high' : 'low' } as any)}
          decoding="async"
          onError={(e) => handleImageError(e, '/images/card_bg_buy4.png')}
        />

        {/* Bespoke Royal Passe-Partout Inset Hairline Frame */}
        <div className="absolute inset-1 sm:inset-3 border border-white/20 sm:border-white/25 rounded-[5px] sm:rounded-[8px] pointer-events-none z-10 flex flex-col justify-between p-0.5 sm:p-1 transition-all duration-500 group-hover:border-white/40">
          <div className="hidden sm:flex justify-between items-start text-white/35 text-[7px] leading-none select-none">
            <span>✦</span>
            <span>✦</span>
          </div>
          <div className="hidden sm:flex justify-between items-end text-white/35 text-[7px] leading-none select-none">
            <span>✦</span>
            <span>✦</span>
          </div>
        </div>

        {/* Center Editorial Artwork: Crisp vector lotus + live typography (zero cropping on mobile or desktop) */}
        <div className="relative z-10 w-full h-full flex flex-col items-center justify-center text-center px-1.5 sm:px-5 lg:px-6 text-[#F2F6EE] transition-transform duration-500 group-hover:scale-[1.04]">
          {/* Top Lotus Crest with Tapered Hairline Wings */}
          <div className="w-[74%] sm:w-[70%] max-w-[220px] flex items-center justify-center gap-1 sm:gap-2 mb-0.5 sm:mb-2 opacity-95">
            <span className="h-[0.75px] sm:h-[1px] flex-1 bg-gradient-to-l from-[#F2F6EE]/85 to-transparent" aria-hidden="true" />
            <svg
              viewBox="0 0 64 28"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="w-5 h-2.5 sm:w-11 sm:h-5 lg:w-12 lg:h-6 shrink-0 drop-shadow-[0_1px_1px_rgba(0,0,0,0.12)]"
              aria-hidden="true"
            >
              <path d="M32 3 C27 10, 27 19, 32 25 C37 19, 37 10, 32 3 Z" />
              <path d="M32 25 C23 22, 18 15, 20 8 C26 11, 29 17, 32 25 Z" />
              <path d="M32 25 C41 22, 46 15, 44 8 C38 11, 35 17, 32 25 Z" />
              <path d="M32 25 C19 25, 11 21, 9 14 C16 14, 24 18, 32 25 Z" />
              <path d="M32 25 C45 25, 53 21, 55 14 C48 14, 40 18, 32 25 Z" />
            </svg>
            <span className="h-[0.75px] sm:h-[1px] flex-1 bg-gradient-to-r from-[#F2F6EE]/85 to-transparent" aria-hidden="true" />
          </div>

          {/* Bundle Name */}
          <span className="font-cinzel font-semibold text-[8.5px] sm:text-[15px] lg:text-[19px] leading-none tracking-[0.1em] sm:tracking-[0.18em] uppercase drop-shadow-[0_1px_2px_rgba(0,0,0,0.14)]">
            Joy Bundle
          </span>

          {/* Criteria Eyebrow */}
          <span className="font-sans font-medium text-[5.5px] sm:text-[9px] lg:text-[10.5px] leading-tight tracking-[0.1em] sm:tracking-[0.2em] uppercase text-[#F2F6EE]/90 mt-0.5 sm:mt-1.5">
            Any 3 Products For
          </span>

          {/* Hero Bundle Price */}
          <span className="font-cormorant font-semibold text-[16px] sm:text-[34px] lg:text-[42px] leading-[0.95] tracking-[0.01em] mt-0.5 sm:mt-1 drop-shadow-[0_1px_2px_rgba(0,0,0,0.14)] tabular-nums">
            ₹2,200
          </span>

          {/* Exclusion Note */}
          <span className="font-cormorant italic text-[6px] sm:text-[10px] lg:text-[11.5px] leading-none tracking-[0.06em] text-[#F2F6EE]/85 mt-0.5 sm:mt-1.5">
            Excl. Toran
          </span>

          {/* Bottom Diamond Hairline Divider (Desktop/Tablet for airy mobile framing) */}
          <div className="hidden sm:flex w-[64%] max-w-[190px] items-center justify-center gap-2 mt-2 lg:mt-2.5 opacity-90" aria-hidden="true">
            <span className="h-[1px] flex-1 bg-gradient-to-l from-[#F2F6EE]/80 to-transparent" />
            <span className="text-[9px] lg:text-[10px] leading-none">✦</span>
            <span className="h-[1px] flex-1 bg-gradient-to-r from-[#F2F6EE]/80 to-transparent" />
          </div>
        </div>
      </div>
    );
  }

  // --- 4. STANDARD PHOTOGRAPHY CARDS (Soft, Light & Natural Vignette, Elegant Typography) ---
  return (
    <div
      onClick={() => onClick(id)}
      role="button"
      tabIndex={0}
      onKeyDown={handleKeyDown}
      className={`group relative w-full overflow-hidden rounded-[8px] sm:rounded-[14px] cursor-pointer hover:-translate-y-1.5 active:scale-[0.98] transition-all duration-500 ease-out ${responsiveHeightClass} focus:outline-none focus:ring-2 focus:ring-[#A783A2] focus:ring-offset-2 ring-1 ring-black/[0.05] hover:shadow-[0_12px_28px_-8px_rgba(0,0,0,0.14)] hover-sheen`}
      aria-label={`View ${title} collection`}
    >
      {/* Background Photography with subtle hover zoom */}
      <img
        src={getOptimizedImageUrl(displayImage)}
        alt={`${title} jewellery collection`}
        className={`w-full h-full object-cover ${id === 'earrings' ? 'object-[56%_48%]' : 'object-center'} transform group-hover:scale-[1.05] transition-transform duration-700 ease-out`}
        loading={priority ? 'eager' : 'lazy'}
        {...({ fetchpriority: priority ? 'high' : 'low' } as any)}
        decoding="async"
        onError={(e) => handleImageError(e, displayImage)}
      />

      {/* Light, soft & natural photographic bottom vignette */}
      <div 
        className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/20 via-32% to-transparent pointer-events-none opacity-80 group-hover:opacity-90 transition-opacity duration-300"
        aria-hidden="true"
      />

      {/* Content Bar at Bottom: Aligned at bottom with wrap protection */}
      <div className="absolute inset-x-0 bottom-0 p-1.5 xs:p-2 sm:p-4 lg:p-5 flex items-end justify-between pointer-events-none">
        {/* Category Label: Crisp Roman serif with soft, light text shadow */}
        <span className="font-cinzel font-bold sm:font-semibold text-[8px] xs:text-[9px] sm:text-[13px] lg:text-[15px] leading-[1.12] sm:leading-tight tracking-[0.04em] xs:tracking-[0.06em] sm:tracking-[0.16em] text-white uppercase select-none line-clamp-2 pr-1 drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]">
          {title}
        </span>

        {/* Circular Action Arrow */}
        <div 
          className="w-3.5 h-3.5 xs:w-4 xs:h-4 sm:w-6.5 sm:h-6.5 lg:w-7.5 lg:h-7.5 rounded-full bg-white/95 text-[#292624] flex items-center justify-center shadow-sm group-hover:bg-[#A783A2] group-hover:text-white group-hover:scale-110 active:scale-95 transition-all duration-300 shrink-0 ml-1 mb-0.5"
          aria-hidden="true"
        >
          <ArrowRight className="w-2 h-2 xs:w-2.5 xs:h-2.5 sm:w-3 sm:h-3 stroke-[2.5]" />
        </div>
      </div>
    </div>
  );
};
