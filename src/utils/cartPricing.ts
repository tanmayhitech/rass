import type { CartItem, Product, ProductVariant } from '../types';

export const FREE_SHIPPING_THRESHOLD = 3999;
export const STANDARD_SHIPPING_FEE = 250;
export const VIP_TIER_THRESHOLD = 30000;
export const VIP_TIER_RATE = 0.1;

/**
 * Resolves an active variant for a product or cart line.
 * When variantId or sku is explicitly provided, returns undefined instead of
 * silently switching to another variant if that option is unavailable.
 */
export function resolveProductVariant(
  product: Product,
  variantId?: string,
  sku?: string
): ProductVariant | undefined {
  const variants = (product.variants || []).filter((v) => v.isActive !== false);
  if (variants.length === 0) return undefined;
  if (variantId) {
    return variants.find((v) => v.id === variantId);
  }
  if (sku && sku.trim()) {
    const cleanSku = sku.trim().toUpperCase();
    return variants.find((v) => (v.sku || '').trim().toUpperCase() === cleanSku);
  }
  return variants[0];
}

/**
 * Stable cart line key combining product ID and optional variant ID.
 */
export function getCartItemKey(productId: string, variantId?: string): string {
  return variantId ? `${productId}::${variantId}` : productId;
}

/**
 * Checks whether a cart item matches either a composite key (`productId::variantId`) or plain product ID.
 */
export function matchesCartItem(item: CartItem, idOrKey: string): boolean {
  if (getCartItemKey(item.product.id, item.variantId) === idOrKey) return true;
  return !idOrKey.includes('::') && item.product.id === idOrKey;
}

/**
 * Authoritative unit price for a cart line (variant priceOverride takes precedence over product base price).
 */
export function getCartItemUnitPrice(item: CartItem): number {
  const variant = resolveProductVariant(item.product, item.variantId);
  if (variant && typeof variant.priceOverride === 'number' && variant.priceOverride >= 0) {
    return variant.priceOverride;
  }
  return Number(item.product.price) || 0;
}

/**
 * Maximum purchasable stock for a cart line.
 */
export function getMaxStockForCartItem(item: CartItem): number {
  if (!item.product.inStock) return 0;
  const activeVariants = (item.product.variants || []).filter((v) => v.isActive !== false);
  const hasVariantCatalog = (item.product.variants || []).length > 0;
  const variant = resolveProductVariant(item.product, item.variantId);
  if (item.variantId || hasVariantCatalog) {
    if (!variant || activeVariants.length === 0) return 0;
    return Math.max(0, variant.stockQuantity);
  }
  if (typeof item.product.stockCount === 'number') {
    return Math.max(0, item.product.stockCount);
  }
  return 25;
}

/**
 * Single shared subtotal/discount/shipping/total calculation across CartDrawer, CartView, CheckoutModal, and OrderService.
 */
export function computeCartSummary(params: {
  items: CartItem[];
  activeCoupon?: string | null;
  couponDiscount?: number;
  shippingOverride?: number;
}): {
  subtotal: number;
  tierDiscount: number;
  discount: number;
  shippingFee: number;
  total: number;
  totalQuantity: number;
} {
  const subtotal = params.items.reduce(
    (acc, item) => acc + getCartItemUnitPrice(item) * item.quantity,
    0
  );
  const cleanCoupon = params.activeCoupon?.trim().toUpperCase() || null;
  const tierDiscount = !cleanCoupon && subtotal > VIP_TIER_THRESHOLD
    ? Math.round(subtotal * VIP_TIER_RATE)
    : 0;
  const rawDiscount = cleanCoupon ? Number(params.couponDiscount) || 0 : tierDiscount;
  const discount = Math.max(0, Math.min(rawDiscount, subtotal));
  const shippingFee =
    cleanCoupon === 'TESTPAY' || subtotal >= FREE_SHIPPING_THRESHOLD
      ? 0
      : (typeof params.shippingOverride === 'number' && params.shippingOverride >= 0
          ? params.shippingOverride
          : STANDARD_SHIPPING_FEE);
  const total = Math.max(0, subtotal - discount + shippingFee);
  const totalQuantity = params.items.reduce((sum, item) => sum + item.quantity, 0);

  return { subtotal, tierDiscount, discount, shippingFee, total, totalQuantity };
}
