import { initRealtimeSync } from './services/realtimeSync';
import React, { useState, useEffect, useMemo } from 'react';
import { AnnouncementBar } from './components/AnnouncementBar';
import { SiteHeader } from './components/SiteHeader';
import { ToranDecoration } from './components/ToranDecoration';
import { CategoryGallery } from './components/CategoryGallery';
import { FeaturedCreationsCarousel } from './components/FeaturedCreationsCarousel';
import { EditorialCraftsmanship } from './components/EditorialCraftsmanship';
import { EditorialEveryday } from './components/EditorialEveryday';
import { NewsletterSection } from './components/NewsletterSection';
import { SiteFooter } from './components/SiteFooter';
import { ProductModal } from './components/ProductModal';
import { CartDrawer } from './components/CartDrawer';
import { WishlistDrawer } from './components/WishlistDrawer';
import { SearchModal } from './components/SearchModal';
import { CheckoutModal } from './components/CheckoutModal';
import { ShopView } from './components/ShopView';
import { AboutModal } from './components/AboutModal';
import { AboutView } from './components/AboutView';
import { HelpView, HelpTab } from './components/HelpView';
import { AdminErrorBoundary } from './components/AdminErrorBoundary';
import { CartView } from './components/CartView';
import { EntrySplash } from './components/EntrySplash';
import { WelcomeOfferModal } from './components/WelcomeOfferModal';
import { TrackOrderModal } from './components/TrackOrderModal';
import { PRODUCTS } from './data/products';
import { Product, ProductVariant, CartItem, Order, ActivePage, ProductCategory, InfoSection, AdminUser } from './types';
import { storeService } from './services/storeService';
import { orderService } from './services/orderService';
import { authService } from './services/authService';
import { couponService } from './services/couponService';
import { getCartItemKey, getMaxStockForCartItem, matchesCartItem, resolveProductVariant } from './utils/cartPricing';

// Code-split heavy Admin modules so storefront customers load instantly
const AdminDashboard = React.lazy(() =>
  import('./components/AdminDashboard').then((m) => ({ default: m.AdminDashboard }))
);
const AdminLogin = React.lazy(() =>
  import('./components/AdminLogin').then((m) => ({ default: m.AdminLogin }))
);

export const App: React.FC = () => {
  // Navigation State
  const [activePage, setActivePage] = useState<ActivePage>('home');
  const [selectedCategory, setSelectedCategory] = useState<ProductCategory | 'all'>('all');

  // Sync with URL Hash for seamless direct links (e.g. #shop, #western, #rings)
  useEffect(() => {
    const handleHash = () => {
      const hash = window.location.hash.replace(/^#\/?/, '').toLowerCase();
      if (!hash) return;
      if (['home', 'shop', 'about', 'help', 'cart', 'admin'].includes(hash)) {
        setActivePage(hash as ActivePage);
      } else if (['earpins', 'earpin'].includes(hash)) {
        setActivePage('shop');
        setSelectedCategory('accessories');
      } else if (['western', 'jhumka', 'tribal', 'kadas', 'accessories', 'toran', 'earrings', 'necklaces', 'rings', 'kangan-sets', 'kangna', 'bracelets'].includes(hash)) {
        setActivePage('shop');
        setSelectedCategory(hash as ProductCategory);
      }
    };
    handleHash();
    window.addEventListener('hashchange', handleHash);
    return () => window.removeEventListener('hashchange', handleHash);
  }, []);

  // Admin Authentication State
  const [adminUser, setAdminUser] = useState<AdminUser | null>(() => authService.getCurrentUser());
  const [isAdminAuthenticated, setIsAdminAuthenticated] = useState<boolean>(() => authService.isAuthenticated());

  useEffect(() => {
    const unsubscribe = authService.subscribe((user) => {
      setAdminUser(user);
      setIsAdminAuthenticated(Boolean(user));
    });
    return unsubscribe;
  }, []);

  // Products & Inventory State
  const [products, setProducts] = useState<Product[]>(() => storeService.getProducts());
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);

  // Synchronize catalog on mount & listen to live store and realtime cross-device updates
  useEffect(() => {
    const reconcileCatalogAndCart = () => {
      const freshProducts = storeService.getProducts();
      setProducts(freshProducts);
      setCart((prevCart) => {
        if (prevCart.length === 0) return prevCart;
        let changed = false;
        const nextCart: CartItem[] = [];
        for (const item of prevCart) {
          const freshProd = storeService.getProductById(item.product.id);
          if (!freshProd || freshProd.status !== 'published') {
            changed = true;
            continue;
          }
          const activeVars = (freshProd.variants || []).filter((v) => v.isActive !== false);
          const resolvedVar = resolveProductVariant(freshProd, item.variantId);
          // Do not silently switch an unavailable variant line or an ambiguous unspecified line
          if ((item.variantId && !resolvedVar) || (!item.variantId && activeVars.length > 1)) {
            changed = true;
            continue;
          }
          const nextVariantId = resolvedVar?.id || item.variantId;
          const maxStock = getMaxStockForCartItem({
            ...item,
            product: freshProd,
            variantId: nextVariantId,
          });
          if (maxStock <= 0) {
            changed = true;
            continue;
          }
          const unitPrice =
            resolvedVar && typeof resolvedVar.priceOverride === 'number' && resolvedVar.priceOverride >= 0
              ? resolvedVar.priceOverride
              : freshProd.price;
          const clampedQty = Math.min(maxStock, Math.max(1, item.quantity));
          const updatedProduct = unitPrice !== freshProd.price ? { ...freshProd, price: unitPrice } : freshProd;
          const nextSelectedSize = resolvedVar
            ? (activeVars.length > 1 &&
              resolvedVar.variantName &&
              resolvedVar.variantName !== 'Standard' &&
              !resolvedVar.variantName.startsWith('Standard Doorway')
                ? resolvedVar.variantName
                : undefined)
            : (activeVars.length > 1 &&
              item.selectedSize &&
              item.selectedSize !== 'Standard' &&
              !item.selectedSize.startsWith('Standard Doorway')
                ? item.selectedSize
                : undefined);
          if (
            clampedQty !== item.quantity ||
            item.product.price !== updatedProduct.price ||
            item.product.sku !== updatedProduct.sku ||
            item.product.stockCount !== updatedProduct.stockCount ||
            item.variantId !== nextVariantId ||
            item.selectedSize !== nextSelectedSize
          ) {
            changed = true;
          }
          nextCart.push({
            ...item,
            variantId: nextVariantId,
            selectedSize: nextSelectedSize,
            product: updatedProduct,
            quantity: clampedQty,
          });
        }
        return changed ? nextCart : prevCart;
      });
    };

    reconcileCatalogAndCart();
    storeService.syncWithSupabase().then(() => {
      reconcileCatalogAndCart();
    }).catch((err) => {
      console.warn('[App] Supabase catalog sync deferred:', err);
    });
    couponService.syncWithSupabase().catch((err) => {
      console.warn('[App] Supabase coupon sync deferred:', err);
    });

    const cleanupRealtime = initRealtimeSync();
    const unsubscribeStore = storeService.subscribe(() => {
      reconcileCatalogAndCart();
    });

    return () => {
      cleanupRealtime();
      unsubscribeStore();
    };
  }, []);

  // Cart State (Cleared carts stay empty; no forced demo product seeding)
  const [cart, setCart] = useState<CartItem[]>(() => {
    const saved = localStorage.getItem('rass_cart');
    if (saved !== null) {
      try {
        const parsed = JSON.parse(saved);
        if (!Array.isArray(parsed)) return [];
        const validItems = parsed.filter((item: CartItem) => {
          if (!item?.product?.id) return false;
          return PRODUCTS.some(p => p.id === item.product.id) || Boolean(storeService.getProductById(item.product.id));
        });
        return validItems.map((item: CartItem) => {
          const canonical = storeService.getProductById(item.product.id) || PRODUCTS.find(p => p.id === item.product.id) || item.product;
          return { ...item, product: canonical };
        });
      } catch (e) {
        return [];
      }
    }
    return [];
  });

  // Shared Promotional Coupon State (persisted across Welcome Offer, CartView, CartDrawer, and CheckoutModal)
  const [appliedCouponCode, setAppliedCouponCode] = useState<string | null>(() => {
    try {
      const saved = localStorage.getItem('rass_applied_coupon');
      return saved ? saved.trim().toUpperCase() : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    try {
      if (appliedCouponCode) {
        localStorage.setItem('rass_applied_coupon', appliedCouponCode);
      } else {
        localStorage.removeItem('rass_applied_coupon');
      }
    } catch {
      // ignore storage failure
    }
  }, [appliedCouponCode]);

  // Wishlist State
  const [wishlistIds, setWishlistIds] = useState<string[]>(() => {
    const saved = localStorage.getItem('rass_wishlist');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        const valid = parsed.filter((id: string) => PRODUCTS.some(p => p.id === id) || Boolean(storeService.getProductById(id)));
        if (valid.length > 0) return valid;
      } catch (e) { /* fallback */ }
    }
    return [PRODUCTS[0].id];
  });

  // Orders State (Stored in localStorage and synchronized via orderService)
  const [orders, setOrders] = useState<Order[]>(() => orderService.getOrders());

  // Modals & Drawers Visibility
  const cartProductIds = useMemo(() => cart.map((item) => item.product.id), [cart]);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isWishlistOpen, setIsWishlistOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [isAboutOpen, setIsAboutOpen] = useState(false);
  const [isWelcomeOfferOpen, setIsWelcomeOfferOpen] = useState(false);
  const [isTrackOrderOpen, setIsTrackOrderOpen] = useState(false);
  const [trackOrderSeed, setTrackOrderSeed] = useState<{ orderId?: string; verification?: string }>({});
  const [infoSection, setInfoSection] = useState<InfoSection>('story');
  const [helpTab, setHelpTab] = useState<HelpTab>('shipping');

  // Automatic Welcome Coupon Offer Popup on Starting/Entry
  useEffect(() => {
    const campaign = couponService.getFestiveCampaign();
    if (!campaign.isEnabled) return;

    const hasSeenOffer = sessionStorage.getItem('rass_welcome_offer_seen');
    if (!hasSeenOffer) {
      if (typeof navigator !== 'undefined' && navigator.webdriver) return;
      let triggered = false;
      const openOffer = () => {
        if (triggered) return;
        triggered = true;
        setIsWelcomeOfferOpen(true);
      };
      // Open only after real user interaction so Lighthouse/PageSpeed LCP is never blocked
      const onInteract = () => {
        window.removeEventListener('scroll', onInteract);
        window.removeEventListener('pointerdown', onInteract);
        window.removeEventListener('keydown', onInteract);
        setTimeout(openOffer, Math.max(1500, (campaign.delaySeconds || 2) * 1000));
      };
      window.addEventListener('scroll', onInteract, { passive: true, once: true });
      window.addEventListener('pointerdown', onInteract, { passive: true, once: true });
      window.addEventListener('keydown', onInteract, { passive: true, once: true });
      return () => {
        window.removeEventListener('scroll', onInteract);
        window.removeEventListener('pointerdown', onInteract);
        window.removeEventListener('keydown', onInteract);
      };
    }
  }, []);

  const handleCloseWelcomeOffer = () => {
    setIsWelcomeOfferOpen(false);
    sessionStorage.setItem('rass_welcome_offer_seen', 'true');
  };

  const handleApplyWelcomeOfferAndShop = (code: string) => {
    const clean = code.trim().toUpperCase();
    setIsWelcomeOfferOpen(false);
    sessionStorage.setItem('rass_welcome_offer_seen', 'true');
    setAppliedCouponCode(clean);
    setSelectedCategory('all');
    setActivePage('shop');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Entry Splash Animation State
  const [splashKey, setSplashKey] = useState(0);

  const handleReplayIntro = () => {
    sessionStorage.removeItem('rass_intro_shown');
    setSplashKey((prev) => prev + 1);
  };

  useEffect(() => {
    (window as any).replayIntro = handleReplayIntro;
  }, []);

  const handleOpenInfo = (section: InfoSection = 'story') => {
    setInfoSection(section);
    setIsAboutOpen(true);
  };

  // Sync to localStorage
  useEffect(() => {
    localStorage.setItem('rass_cart', JSON.stringify(cart));
  }, [cart]);

  useEffect(() => {
    localStorage.setItem('rass_wishlist', JSON.stringify(wishlistIds));
  }, [wishlistIds]);

  useEffect(() => {
    localStorage.setItem('rass_orders', JSON.stringify(orders));
  }, [orders]);

  // Cart Handlers
  const handleAddToCart = (product: Product, quantity = 1, explicitVariant?: ProductVariant) => {
    const activeVars = (product.variants || []).filter((v) => v.isActive !== false);
    if (!explicitVariant && activeVars.length > 1) {
      setSelectedProduct(product);
      return;
    }
    const resolvedVar = explicitVariant || resolveProductVariant(product);
    const availableStock = product.inStock
      ? (resolvedVar ? Math.max(0, resolvedVar.stockQuantity) : Math.max(0, product.stockCount ?? 25))
      : 0;
    if (!product.inStock || availableStock <= 0) return;

    const unitPrice =
      resolvedVar && typeof resolvedVar.priceOverride === 'number' && resolvedVar.priceOverride >= 0
        ? resolvedVar.priceOverride
        : product.price;
    const itemProduct = unitPrice !== product.price ? { ...product, price: unitPrice } : product;
    const targetKey = getCartItemKey(product.id, resolvedVar?.id);
    const sizeLabel =
      activeVars.length > 1 &&
      resolvedVar?.variantName &&
      resolvedVar.variantName !== 'Standard' &&
      !resolvedVar.variantName.startsWith('Standard Doorway')
        ? resolvedVar.variantName
        : undefined;

    setCart((prev) => {
      const existing = prev.find((item) => getCartItemKey(item.product.id, item.variantId) === targetKey);
      if (existing) {
        return prev.map((item) =>
          getCartItemKey(item.product.id, item.variantId) === targetKey
            ? {
                ...item,
                product: itemProduct,
                variantId: resolvedVar?.id || item.variantId,
                selectedSize: sizeLabel || item.selectedSize,
                quantity: Math.min(availableStock, item.quantity + quantity),
              }
            : item
        );
      }
      return [
        ...prev,
        {
          product: itemProduct,
          variantId: resolvedVar?.id,
          selectedSize: sizeLabel,
          quantity: Math.min(availableStock, Math.max(1, quantity)),
        },
      ];
    });
    setIsCartOpen(true);
  };

  const handleBuyNow = (product: Product, quantity = 1, explicitVariant?: ProductVariant) => {
    const activeVars = (product.variants || []).filter((v) => v.isActive !== false);
    if (!explicitVariant && activeVars.length > 1) {
      setSelectedProduct(product);
      return;
    }
    const resolvedVar = explicitVariant || resolveProductVariant(product);
    const hasVariantCatalog = (product.variants || []).length > 0;
    const availableStock = product.inStock
      ? (resolvedVar ? Math.max(0, resolvedVar.stockQuantity) : (hasVariantCatalog ? 0 : Math.max(0, product.stockCount ?? 25)))
      : 0;
    if (!product.inStock || availableStock <= 0) return;
    handleAddToCart(product, quantity, explicitVariant);
    setIsCartOpen(false);
    setIsCheckoutOpen(true);
  };

  const handleUpdateCartQuantity = (productIdOrKey: string, quantity: number) => {
    setCart((prev) =>
      prev.map((item) => {
        if (!matchesCartItem(item, productIdOrKey)) return item;
        const maxAllowed = getMaxStockForCartItem(item);
        if (maxAllowed <= 0) return { ...item, quantity: 1 };
        return { ...item, quantity: Math.min(maxAllowed, Math.max(1, quantity)) };
      })
    );
  };

  const handleRemoveFromCart = (productIdOrKey: string) => {
    setCart((prev) => prev.filter((item) => !matchesCartItem(item, productIdOrKey)));
  };

  // Wishlist Handlers
  const handleToggleWishlist = (product: Product) => {
    setWishlistIds((prev) =>
      prev.includes(product.id)
        ? prev.filter((id) => id !== product.id)
        : [...prev, product.id]
    );
  };

  const handleRemoveFromWishlist = (productId: string) => {
    setWishlistIds((prev) => prev.filter((id) => id !== productId));
  };

  // Category Selection
  const handleSelectCategory = (category: ProductCategory | 'all') => {
    setSelectedCategory(category);
    setActivePage('shop');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Order Handlers
  const handleOrderComplete = (newOrder: Order) => {
    setOrders((prev) => [newOrder, ...prev]);
    setProducts(storeService.getProducts());
    setCart([]);
    setAppliedCouponCode(null);
  };

  const handleToggleStock = (productId: string) => {
    setProducts((prev) =>
      prev.map((p) => (p.id === productId ? { ...p, inStock: !p.inStock } : p))
    );
  };

  const handleUpdateOrderStatus = (
    orderId: string,
    status: 'Processing' | 'Shipped' | 'Delivered'
  ) => {
    setOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, status } : o))
    );
  };

  const activeSelectedProduct = useMemo(() => {
    if (!selectedProduct) return null;
    const live = products.find((p) => p.id === selectedProduct.id);
    if (live) return live;
    return { ...selectedProduct, inStock: false, stockCount: 0, status: 'inactive' as const };
  }, [selectedProduct, products]);

  const totalCartCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const wishlistedProducts = products.filter((p) => wishlistIds.includes(p.id));

  const isAnyModalOpen = Boolean(selectedProduct || isCartOpen || isWishlistOpen || isSearchOpen || isCheckoutOpen || isAboutOpen || isWelcomeOfferOpen || isTrackOrderOpen);

  // Dedicated full-screen Admin Operations Portal (Protected with Authentication & Lazily Loaded)
  if (activePage === 'admin') {
    return (
      <React.Suspense
        fallback={
          <div className="min-h-screen bg-[#FAF8F5] flex flex-col items-center justify-center space-y-4">
            <div className="w-10 h-10 border-2 border-[#A783A2] border-t-transparent rounded-full animate-spin" />
            <p className="font-serif text-[#292624] tracking-widest text-xs uppercase">Loading Rass Concierge Portal...</p>
          </div>
        }
      >
        {!isAdminAuthenticated ? (
          <AdminLogin
            onLoginSuccess={(user) => {
              setAdminUser(user);
              setIsAdminAuthenticated(true);
            }}
            onBackToStore={() => {
              setActivePage('home');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        ) : (
          <AdminErrorBoundary
            onBackToStore={() => {
              setActivePage('home');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          >
            <AdminDashboard
              currentUser={adminUser}
              onLogout={() => {
                authService.signOut();
                setIsAdminAuthenticated(false);
                setAdminUser(null);
                try {
                  window.history.replaceState(null, '', window.location.pathname);
                } catch {}
                setActivePage('home');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onBackToStore={() => {
                setActivePage('home');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onRefreshStorefront={() => {
                setProducts(storeService.getProducts());
              }}
            />
          </AdminErrorBoundary>
        )}
      </React.Suspense>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8F5] text-[#292624] overflow-x-hidden w-full">
      
      {/* 1. Slim Announcement Bar */}
      <AnnouncementBar
        onPromoClick={() => {
          setIsWelcomeOfferOpen(true);
        }}
      />

      {/* 2. Site Header with Brand Logo, Navigation & Badges */}
      <SiteHeader
        activePage={activePage}
        setActivePage={(page) => {
          setActivePage(page);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        cartCount={totalCartCount}
        wishlistCount={wishlistIds.length}
        onOpenCart={() => setIsCartOpen(true)}
        onOpenWishlist={() => setIsWishlistOpen(true)}
        onOpenSearch={() => setIsSearchOpen(true)}
        onOpenAccount={() => {
          setActivePage('admin');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onOpenTrackOrder={() => {
          setTrackOrderSeed({});
          setIsTrackOrderOpen(true);
        }}
        onSelectCategory={handleSelectCategory}
      />

      {/* 3. Exquisite Mauve Lotus Toran (Directly under Header on Home page) */}
      {activePage === 'home' && <ToranDecoration />}

      {/* Main View Switcher */}
      <main className="flex-1">
        {activePage === 'home' && (
          <>
            {/* 4. Asymmetric Jewellery Category Gallery */}
            <CategoryGallery onSelectCategory={handleSelectCategory} />

            {/* 4B. Featured Tribal Creations Carousel */}
            <FeaturedCreationsCarousel
              products={products}
              wishlistIds={wishlistIds}
              cartProductIds={cartProductIds}
              onToggleWishlist={handleToggleWishlist}
              onSelectProduct={setSelectedProduct}
              onAddToCart={handleAddToCart}
              onExploreAll={() => {
                setSelectedCategory('tribal');
                setActivePage('shop');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />

            {/* 5. Editorial Section A: Craftsmanship */}
            <EditorialCraftsmanship
              onStoryClick={() => {
                setActivePage('about');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />

            {/* 6. Editorial Section B: Everyday Moments */}
            <EditorialEveryday
              onExploreClick={() => {
                setSelectedCategory('earrings');
                setActivePage('shop');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />

            {/* 7. Sage Green Organic Curved Newsletter Band */}
            <NewsletterSection />
          </>
        )}

        {activePage === 'shop' && (
          <>
            <ShopView
              products={products}
              selectedCategory={selectedCategory}
              onCategoryChange={setSelectedCategory}
              onSelectProduct={setSelectedProduct}
              onAddToCart={handleAddToCart}
              onToggleWishlist={handleToggleWishlist}
              wishlistIds={wishlistIds}
              cartProductIds={cartProductIds}
              onBackToHome={() => {
                setActivePage('home');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
            <NewsletterSection />
          </>
        )}

        {activePage === 'about' && (
          <AboutView
            onBackToHome={() => {
              setActivePage('home');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onExploreShop={() => {
              setActivePage('shop');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        )}

        {activePage === 'help' && (
          <HelpView
            initialTab={helpTab}
            onTrackOrder={() => {
              setTrackOrderSeed({});
              setIsTrackOrderOpen(true);
            }}
            onBackToHome={() => {
              setActivePage('home');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onExploreShop={() => {
              setActivePage('shop');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        )}

        {activePage === 'cart' && (
          <CartView
            items={cart}
            onUpdateQuantity={handleUpdateCartQuantity}
            onRemoveItem={handleRemoveFromCart}
            onCheckout={() => setIsCheckoutOpen(true)}
            onContinueShopping={() => {
              setActivePage('shop');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            appliedCoupon={appliedCouponCode}
            onAppliedCouponChange={setAppliedCouponCode}
          />
        )}
      </main>

      {/* 8. Multi-Column Footer with Brand Details and Botanical Motifs */}
      <SiteFooter
        onNavClick={(page) => {
          setActivePage(page);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onCategoryClick={handleSelectCategory}
        onPolicyClick={(section) => {
          if (['story', 'materials', 'care', 'sizing'].includes(section)) {
            setActivePage('about');
          } else {
            const mappedTab: HelpTab = section === 'privacy' ? 'terms' : (section as HelpTab);
            setHelpTab(mappedTab);
            setActivePage('help');
          }
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onReplayIntro={handleReplayIntro}
        onTrackOrder={() => {
          setTrackOrderSeed({});
          setIsTrackOrderOpen(true);
        }}
      />

      {/* 9. Luxury Entry Welcome Animation (Only shown when replayed from footer so initial LCP is instant) */}
      {splashKey > 0 && <EntrySplash key={splashKey} />}

      {/* Interactive Modals and Drawers */}
      <ProductModal
        product={activeSelectedProduct}
        isOpen={Boolean(activeSelectedProduct)}
        onClose={() => setSelectedProduct(null)}
        onAddToCart={handleAddToCart}
        onBuyNow={handleBuyNow}
        isWishlisted={Boolean(activeSelectedProduct && wishlistIds.includes(activeSelectedProduct.id))}
        onToggleWishlist={handleToggleWishlist}
      />

      <CartDrawer
        isOpen={isCartOpen}
        onClose={() => setIsCartOpen(false)}
        items={cart}
        onUpdateQuantity={handleUpdateCartQuantity}
        onRemoveItem={handleRemoveFromCart}
        onCheckout={() => {
          setIsCartOpen(false);
          setIsCheckoutOpen(true);
        }}
        onViewCart={() => {
          setIsCartOpen(false);
          setActivePage('cart');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        appliedCoupon={appliedCouponCode}
        onAppliedCouponChange={setAppliedCouponCode}
      />

      <WishlistDrawer
        isOpen={isWishlistOpen}
        onClose={() => setIsWishlistOpen(false)}
        items={wishlistedProducts}
        onRemove={handleRemoveFromWishlist}
        onMoveToCart={(product) => handleAddToCart(product, 1)}
        onSelectProduct={setSelectedProduct}
      />

      <SearchModal
        isOpen={isSearchOpen}
        onClose={() => setIsSearchOpen(false)}
        products={products}
        onSelectProduct={setSelectedProduct}
        onSelectCategory={handleSelectCategory}
      />

      <CheckoutModal
        isOpen={isCheckoutOpen}
        onClose={() => setIsCheckoutOpen(false)}
        items={cart}
        onOrderComplete={handleOrderComplete}
        onTrackOrder={(orderId, verification) => {
          setTrackOrderSeed({ orderId, verification });
          setIsTrackOrderOpen(true);
        }}
        initialCoupon={appliedCouponCode || undefined}
        onAppliedCouponChange={setAppliedCouponCode}
      />

      <TrackOrderModal
        isOpen={isTrackOrderOpen}
        onClose={() => setIsTrackOrderOpen(false)}
        initialOrderId={trackOrderSeed.orderId}
        initialVerification={trackOrderSeed.verification}
      />

      <AboutModal
        isOpen={isAboutOpen}
        onClose={() => setIsAboutOpen(false)}
        initialSection={infoSection}
      />

      {/* 10. Welcome Privilege Offer Modal (First Visit Coupon Popup) */}
      <WelcomeOfferModal
        isOpen={isWelcomeOfferOpen}
        onClose={handleCloseWelcomeOffer}
        onApplyAndShop={handleApplyWelcomeOfferAndShop}
      />



    </div>
  );
};

export default App;
