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
import { PRODUCTS } from './data/products';
import { Product, CartItem, Order, ActivePage, ProductCategory, InfoSection, AdminUser } from './types';
import { storeService } from './services/storeService';
import { orderService } from './services/orderService';
import { authService } from './services/authService';
import { couponService } from './services/couponService';
import { Package, X } from 'lucide-react';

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
    setProducts(storeService.getProducts());
    storeService.syncWithSupabase().then(() => {
      setProducts(storeService.getProducts());
    }).catch((err) => {
      console.warn('[App] Supabase catalog sync deferred:', err);
    });
    couponService.syncWithSupabase().catch((err) => {
      console.warn('[App] Supabase coupon sync deferred:', err);
    });

    const cleanupRealtime = initRealtimeSync();
    const unsubscribeStore = storeService.subscribe(() => {
      setProducts(storeService.getProducts());
    });

    return () => {
      cleanupRealtime();
      unsubscribeStore();
    };
  }, []);

  // Cart State (Initialized with 1 item for immediate delight)
  const [cart, setCart] = useState<CartItem[]>(() => {
    const saved = localStorage.getItem('rass_cart');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        const validItems = parsed.filter((item: CartItem) => {
          if (!item?.product?.id) return false;
          return PRODUCTS.some(p => p.id === item.product.id) || Boolean(storeService.getProductById(item.product.id));
        });
        if (validItems.length > 0) {
          return validItems.map((item: CartItem) => {
            const canonical = storeService.getProductById(item.product.id) || PRODUCTS.find(p => p.id === item.product.id) || item.product;
            return { ...item, product: canonical };
          });
        }
      } catch (e) { /* fallback */ }
    }
    return [
      { product: PRODUCTS[0], quantity: 1 }
    ];
  });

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
  const [isOrderHistoryOpen, setIsOrderHistoryOpen] = useState(false);
  const [isWelcomeOfferOpen, setIsWelcomeOfferOpen] = useState(false);
  const [infoSection, setInfoSection] = useState<InfoSection>('story');
  const [helpTab, setHelpTab] = useState<HelpTab>('shipping');

  // Automatic Welcome Coupon Offer Popup on Starting/Entry
  useEffect(() => {
    const campaign = couponService.getFestiveCampaign();
    if (!campaign.isEnabled) return;

    const hasSeenOffer = sessionStorage.getItem('rass_welcome_offer_seen');
    if (!hasSeenOffer) {
      // Reveal popup at configured delay right as entry splash completes
      if (typeof navigator !== 'undefined' && navigator.webdriver) return;
      const delayMs = Math.max(4500, (campaign.delaySeconds || 4.5) * 1000);
      const timer = setTimeout(() => {
        setIsWelcomeOfferOpen(true);
      }, delayMs);
      return () => clearTimeout(timer);
    }
  }, []);

  const handleCloseWelcomeOffer = () => {
    setIsWelcomeOfferOpen(false);
    sessionStorage.setItem('rass_welcome_offer_seen', 'true');
  };

  const handleApplyWelcomeOfferAndShop = (code: string) => {
    setIsWelcomeOfferOpen(false);
    sessionStorage.setItem('rass_welcome_offer_seen', 'true');
    localStorage.setItem('rass_applied_coupon', code);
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
  const handleAddToCart = (product: Product, quantity = 1) => {
    setCart((prev) => {
      const existing = prev.find((item) => item.product.id === product.id);
      if (existing) {
        return prev.map((item) =>
          item.product.id === product.id
            ? { ...item, quantity: item.quantity + quantity }
            : item
        );
      }
      return [...prev, { product, quantity }];
    });
    setIsCartOpen(true);
  };

  const handleBuyNow = (product: Product, quantity = 1) => {
    handleAddToCart(product, quantity);
    setIsCartOpen(false);
    setIsCheckoutOpen(true);
  };

  const handleUpdateCartQuantity = (productId: string, quantity: number) => {
    setCart((prev) =>
      prev.map((item) =>
        item.product.id === productId ? { ...item, quantity } : item
      )
    );
  };

  const handleRemoveFromCart = (productId: string) => {
    setCart((prev) => prev.filter((item) => item.product.id !== productId));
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

  const totalCartCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const wishlistedProducts = products.filter((p) => wishlistIds.includes(p.id));

  const isAnyModalOpen = Boolean(selectedProduct || isCartOpen || isWishlistOpen || isSearchOpen || isCheckoutOpen || isAboutOpen || isWelcomeOfferOpen || isOrderHistoryOpen);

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
        onOpenOrderHistory={() => setIsOrderHistoryOpen(true)}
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
      />

      {/* 9. Luxury Entry Welcome Animation (First Visit per Session or Replayed) */}
      <EntrySplash key={splashKey} />

      {/* Interactive Modals and Drawers */}
      <ProductModal
        product={selectedProduct}
        isOpen={Boolean(selectedProduct)}
        onClose={() => setSelectedProduct(null)}
        onAddToCart={handleAddToCart}
        onBuyNow={handleBuyNow}
        isWishlisted={Boolean(selectedProduct && wishlistIds.includes(selectedProduct.id))}
        onToggleWishlist={handleToggleWishlist}
      />

      <CartDrawer
        isOpen={isCartOpen}
        onClose={() => setIsCartOpen(false)}
        items={cart}
        onUpdateQuantity={handleUpdateCartQuantity}
        onRemoveItem={handleRemoveFromCart}
        onCheckout={() => setIsCheckoutOpen(true)}
        onViewCart={() => {
          setIsCartOpen(false);
          setActivePage('cart');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />

      <WishlistDrawer
        isOpen={isWishlistOpen}
        onClose={() => setIsWishlistOpen(false)}
        items={wishlistedProducts}
        onRemove={handleRemoveFromWishlist}
        onMoveToCart={(product) => handleAddToCart(product, 1)}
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

      {/* 11. Separate Order History Drawer */}
      {isOrderHistoryOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-xs animate-fadeIn">
          <div className="w-full max-w-md bg-[#FAF8F5] h-full shadow-2xl border-l border-[#E7E0DA] flex flex-col">
            <div className="px-6 py-4 bg-white border-b border-[#E7E0DA] flex items-center justify-between">
              <div className="flex items-center space-x-2.5">
                <Package className="w-5 h-5 text-[#A783A2]" />
                <h2 className="font-serif text-lg font-medium text-[#292624]">Order History</h2>
              </div>
              <button
                type="button"
                onClick={() => setIsOrderHistoryOpen(false)}
                className="p-2 rounded-full text-[#77716F] hover:text-[#292624] hover:bg-[#FAF8F5] transition-colors cursor-pointer"
                aria-label="Close Order History"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-3.5">
              {(() => {
                const customerOrders = orderService.getOrders();
                if (customerOrders.length === 0) {
                  return (
                    <div className="text-center py-16 space-y-3">
                      <Package className="w-10 h-10 text-[#C2BCB6] mx-auto" />
                      <p className="font-serif text-base text-[#292624]">No orders yet</p>
                      <p className="text-xs text-[#77716F] max-w-xs mx-auto">
                        Your placed orders and shipment tracking details will appear here.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setIsOrderHistoryOpen(false);
                          setActivePage('shop');
                        }}
                        className="mt-2 px-5 py-2.5 rounded-full bg-[#292624] text-white text-xs font-semibold uppercase tracking-wider cursor-pointer hover:bg-[#8E6D87] transition-colors"
                      >
                        Explore Creations
                      </button>
                    </div>
                  );
                }

                return customerOrders.map((ord) => {
                  const summary =
                    ord.itemSnapshots?.map((s) => `${s.productTitle} × ${s.quantity}`).join(', ') ||
                    (ord.items || []).map((i) => `${i?.product?.name || 'Jewellery'} × ${i?.quantity || 1}`).join(', ') ||
                    'Handcrafted Jewellery';
                  return (
                    <div key={ord.id} className="bg-white rounded-2xl border border-[#E7E0DA] p-4 space-y-2.5 shadow-2xs">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="font-mono text-xs font-bold text-[#292624] block">{ord.id}</span>
                          <span className="text-[11px] text-[#77716F]">{ord.date}</span>
                        </div>
                        <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold uppercase ${
                          ord.status === 'Delivered'
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : ord.status === 'Shipped'
                            ? 'bg-[#F5F0F5] text-[#7D5878] border border-[#E5D7E5]'
                            : ord.status === 'Cancelled'
                            ? 'bg-rose-50 text-rose-700 border border-rose-200'
                            : 'bg-amber-50 text-amber-800 border border-amber-200'
                        }`}>
                          {ord.status}
                        </span>
                      </div>

                      <p className="text-xs text-[#4B4642] line-clamp-2">{summary}</p>

                      <div className="pt-2 border-t border-[#F2ECE5] flex items-center justify-between text-xs">
                        <span className="font-mono font-bold text-[#292624]">
                          ₹{ord.total.toLocaleString('en-IN')}
                        </span>
                        {ord.awbNumber ? (
                          <span className="text-[11px] font-mono text-[#8E6D87]">
                            {ord.courierPartner || 'Tracking'}: {ord.awbNumber}
                          </span>
                        ) : (
                          <span className="text-[11px] text-[#77716F]">Preparing dispatch</span>
                        )}
                      </div>
                    </div>
                  );
                });
              })()}
            </div>
          </div>
        </div>
      )}



    </div>
  );
};

export default App;
