import React, { useState, useEffect, useMemo } from 'react';
import { getOptimizedImageUrl, handleImageError } from '../utils/imageOptimizer';
import { 
  ArrowLeft, 
  Package, 
  DollarSign, 
  ShoppingCart, 
  CheckCircle, 
  Clock, 
  Truck, 
  AlertTriangle, 
  TrendingUp, 
  FileSpreadsheet, 
  Tag, 
  Download, 
  Plus, 
  Search, 
  Filter, 
  Archive, 
  Trash2, 
  Printer, 
  Boxes, 
  RefreshCw,
  X,
  ExternalLink,
  ShieldCheck,
  ChevronRight,
  Minus,
  Check,
  FileText,
  Barcode,
  Navigation,
  Eye,
  LogOut,
  Sliders,
  Layers,
  MapPin,
  Calendar,
  Phone,
  Mail,
  Flame,
  Zap,
  Sparkles,
  Activity,
  BarChart3,
  PieChart,
  ArrowUpRight,
  ArrowRight,
  CheckCircle2,
  Upload,
  Image as ImageIcon,
  Menu,
  Database,
  Loader2,
  Copy,
  Smartphone,
  Monitor,
  Sun,
  Moon,
  LayoutDashboard,
  ShoppingBag,
  Pencil
} from 'lucide-react';
import { 
  Product, 
  ProductGalleryImage,
  Order, 
  ProductVariant, 
  InventoryMovement, 
  Coupon, 
  ProductCategory, 
  ProductStatus,
  ProductPerformance,
  AnalyticsSummary,
  AdminUser,
  FestiveCampaignConfig
} from '../types';
import { storeService } from '../services/storeService';
import { orderService } from '../services/orderService';
import { couponService } from '../services/couponService';
import { inquiryService } from '../services/inquiryService';
import { AnalyticsService } from '../services/analyticsService';
import { PDFService } from '../services/pdfService';
import { DatabaseDiagnosticsModal } from './DatabaseDiagnosticsModal';
import { AdminHomeMediaManager } from './AdminHomeMediaManager';
import { emailService } from '../services/emailService';
import { subscribeRealtimeStatus, reconnectRealtime, RealtimeConnectionStatus } from '../services/realtimeSync';
import { ImageService, ImageOptimizationResult } from '../services/imageService';
import { WelcomeOfferModal } from './WelcomeOfferModal';
import { uploadImageToCloud, deleteUploadedImagesFromCloud } from '../services/imageUploadService';
import confetti from 'canvas-confetti';

type AdminNavTab = 
  | 'overview' 
  | 'inventory' 
  | 'products' 
  | 'orders' 
  | 'coupons' 
  | 'performance' 
  | 'ledger'
  | 'home_media';

interface AdminDashboardProps {
  onBackToStore: () => void;
  onRefreshStorefront?: () => void;
  currentUser?: AdminUser | null;
  onLogout?: () => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  onBackToStore,
  onRefreshStorefront,
  currentUser,
  onLogout,
}) => {
  // Navigation State
  const [activeTab, setActiveTab] = useState<AdminNavTab>('overview');
  const [adminTheme, setAdminTheme] = useState<'dark' | 'light'>(() => {
    try {
      const saved = localStorage.getItem('rass_admin_theme');
      return saved === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });
  const isDark = adminTheme === 'dark';

  const toggleAdminTheme = () => {
    const next = adminTheme === 'dark' ? 'light' : 'dark';
    setAdminTheme(next);
    try {
      localStorage.setItem('rass_admin_theme', next);
    } catch (e) {
      console.warn('Failed to persist admin theme:', e);
    }
  };
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isDiagnosticsOpen, setIsDiagnosticsOpen] = useState(false);
  const [isSendingTestMail, setIsSendingTestMail] = useState(false);

  // Core Data safely initialized on first mount
  const [products, setProducts] = useState<Product[]>(() => storeService.getProducts(true));
  const [variants, setVariants] = useState<ProductVariant[]>(() => storeService.getVariants());
  const [orders, setOrders] = useState<Order[]>(() => orderService.getOrders());
  const [coupons, setCoupons] = useState<Coupon[]>(() => couponService.getCoupons(true));
  const [movements, setMovements] = useState<InventoryMovement[]>(() => storeService.getInventoryMovements());
  const [metrics, setMetrics] = useState<AnalyticsSummary | null>(() => {
    try {
      return AnalyticsService.getDashboardMetrics();
    } catch (e) {
      console.error('Failed to initialize dashboard metrics:', e);
      return null;
    }
  });
  const [performance, setPerformance] = useState<ProductPerformance[]>(() => {
    try {
      return AnalyticsService.getProductPerformance('units');
    } catch (e) {
      console.error('Failed to initialize performance metrics:', e);
      return [];
    }
  });
  const [categoryPerf, setCategoryPerf] = useState<any[]>(() => {
    try {
      return AnalyticsService.getCategoryPerformance();
    } catch (e) {
      console.error('Failed to initialize category performance:', e);
      return [];
    }
  });

  // Search & Filter
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState('all');
  const [overviewOrderFilter, setOverviewOrderFilter] = useState<'all' | 'Processing' | 'Shipped' | 'Delivered'>('all');
  const [productCategoryFilter, setProductCategoryFilter] = useState('all');
  const [productStatusFilter, setProductStatusFilter] = useState('all');
  const [productSearch, setProductSearch] = useState('');
  const [productSortBy, setProductSortBy] = useState<'default' | 'stock_asc' | 'stock_desc' | 'price_asc' | 'price_desc'>('default');
  const [inventorySearch, setInventorySearch] = useState('');
  const [perfSortBy, setPerfSortBy] = useState<'netRevenue' | 'units'>('units');
  const [perfCategoryFilter, setPerfCategoryFilter] = useState('all');
  const [perfSearch, setPerfSearch] = useState('');

  // Modals & Slips
  // Manual Order Creation State (Private Concierge / WhatsApp Client Orders)
  const [isManualOrderModalOpen, setIsManualOrderModalOpen] = useState(false);
  const [manualOrderForm, setManualOrderForm] = useState({
    customerName: '',
    phone: '',
    email: '',
    shippingAddress: '',
    city: '',
    state: 'Telangana',
    pincode: '',
    productId: '',
    quantity: 1,
    discountAmount: 0,
    paymentMethod: 'Prepaid UPI / Bank Transfer',
    paymentStatus: 'captured' as 'captured' | 'pending',
  });

  const [isNewProductModalOpen, setIsNewProductModalOpen] = useState(false);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [isNewCouponModalOpen, setIsNewCouponModalOpen] = useState(false);
  const [previewInvoiceOrder, setPreviewInvoiceOrder] = useState<Order | null>(null);
  const [previewCourierSlipOrder, setPreviewCourierSlipOrder] = useState<Order | null>(null);
  const [festiveCampaign, setFestiveCampaign] = useState<FestiveCampaignConfig>(() => couponService.getFestiveCampaign());
  const [isPreviewFestiveOpen, setIsPreviewFestiveOpen] = useState(false);
  const [festivePreviewDevice, setFestivePreviewDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [bestsellerChartMode, setBestsellerChartMode] = useState<'revenue' | 'units'>('revenue');

  // Direct Inventory Editing State
  const [quickAdjustVariant, setQuickAdjustVariant] = useState<ProductVariant | null>(null);
  const [quickAdjustUnits, setQuickAdjustUnits] = useState(5);
  const [quickAdjustReason, setQuickAdjustReason] = useState('Artisan Restock');

  // Tracking Assign Modal State
  const [trackingOrder, setTrackingOrder] = useState<Order | null>(null);
  const [courierPartner, setCourierPartner] = useState('Shiprocket Express');
  const [awbNumber, setAwbNumber] = useState('');

  // Toast feedback
  const [notification, setNotification] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const showNotification = (message: string, type: 'success' | 'error' = 'success') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 3500);
  };

  const [isSyncingCloud, setIsSyncingCloud] = useState(false);
  const [realtimeStatus, setRealtimeStatus] = useState<RealtimeConnectionStatus>('idle');

  const loadLocalData = () => {
    setProducts(storeService.getProducts(true));
    setVariants(storeService.getVariants());
    setOrders(orderService.getOrders());
    setCoupons(couponService.getCoupons(true));
    setFestiveCampaign(couponService.getFestiveCampaign());
    setMovements(storeService.getInventoryMovements());
    setMetrics(AnalyticsService.getDashboardMetrics());
    setPerformance(AnalyticsService.getProductPerformance(perfSortBy));
    setCategoryPerf(AnalyticsService.getCategoryPerformance());
  };

  const refreshAllData = async (forceCloud = true, notifyResult = false) => {
    loadLocalData();
    if (forceCloud) {
      setIsSyncingCloud(true);
      try {
        const labels = ['Products', 'Orders', 'Coupons'];
        const results = await Promise.allSettled([
          storeService.syncWithSupabase(),
          orderService.syncWithSupabase(),
          couponService.syncWithSupabase(),
          inquiryService.syncWithCloud(),
        ]);
        loadLocalData();
        const failed = results
          .map((r, i) => (r.status === 'rejected' ? labels[i] : null))
          .filter(Boolean) as string[];
        if (notifyResult) {
          if (failed.length === 0) {
            showNotification('Live store & cloud data refreshed');
          } else {
            showNotification(`Sync failed for: ${failed.join(', ')}`, 'error');
          }
        }
      } catch (e: any) {
        console.error('Error syncing cloud data:', e);
        if (notifyResult) {
          showNotification(e?.message || 'Cloud sync failed', 'error');
        }
      } finally {
        setIsSyncingCloud(false);
      }
    }
  };

  // Initial Mount & Live Subscription: Instant memory render + realtime reactive cross-device updates
  useEffect(() => {
    loadLocalData();
    refreshAllData(true);

    const unsubStore = storeService.subscribe(() => {
      loadLocalData();
    });
    const unsubOrder = orderService.subscribe(() => {
      loadLocalData();
    });
    const unsubCoupon = couponService.subscribe(() => {
      loadLocalData();
    });
    const unsubRealtime = subscribeRealtimeStatus((status) => {
      setRealtimeStatus(status);
    });

    return () => {
      unsubStore();
      unsubOrder();
      unsubCoupon();
      unsubRealtime();
    };
  }, []);

  // Update rankings instantly in-memory without firing network requests
  useEffect(() => {
    setPerformance(AnalyticsService.getProductPerformance(perfSortBy));
  }, [perfSortBy]);

  // Category default studio photography mappings
  const categoryDefaultImages: Record<ProductCategory, { image: string; cleanImage: string }> = {
    rings: { image: '/images/cat_rings.png', cleanImage: '/images/clean_cat_rings.png' },
    earrings: { image: '/images/Pastel Tribal Silver Jhumka Earrings.png', cleanImage: '/images/Pastel Tribal Silver Jhumka Earrings.png' },
    jhumka: { image: '/images/cat_jhumka.png', cleanImage: '/images/clean_cat_jhumka.png' },
    'kangan-sets': { image: '/images/cat_kangan_sets.png', cleanImage: '/images/clean_cat_kangan_sets.png' },
    kangna: { image: '/images/cat_kangna_1.png', cleanImage: '/images/clean_cat_kangna_1.png' },
    necklaces: { image: '/images/cat_necklaces.png', cleanImage: '/images/clean_cat_necklaces.png' },
    bracelets: { image: '/images/cat_bracelets.png', cleanImage: '/images/clean_cat_bracelets.png' },
    tribal: { image: '/images/cat_silver_choker.png', cleanImage: '/images/cat_silver_choker.png' },
    western: { image: '/images/cat_western.png', cleanImage: '/images/cat_western.png' },
    kadas: { image: '/images/card_bg_kadas.png', cleanImage: '/images/card_bg_kadas.png' },
    accessories: { image: '/images/cat_earpins_bugadi.png', cleanImage: '/images/cat_earpins_bugadi.png' },
    toran: { image: '/images/cat_toran.png', cleanImage: '/images/clean_cat_toran.png' },
  };

  const categoryCodes: Record<ProductCategory, string> = {
    rings: 'RNG',
    earrings: 'EAR',
    jhumka: 'JHM',
    'kangan-sets': 'KNG',
    kangna: 'KGA',
    necklaces: 'NCK',
    bracelets: 'BRC',
    tribal: 'TRB',
    western: 'WST',
    kadas: 'KAD',
    accessories: 'ACC',
    toran: 'TRN',
  };

  const categoryDisplayNames: Record<ProductCategory, string> = {
    rings: 'Rings',
    earrings: 'Earrings',
    jhumka: 'Dome Jhumka',
    'kangan-sets': 'Kangan Sets',
    kangna: 'Kangna',
    necklaces: 'Necklaces',
    bracelets: 'Bracelets',
    tribal: 'Tribal Jewellery',
    western: 'Western Jewellery',
    kadas: 'Kadas & Bangles',
    accessories: 'Earpins & Bugadi',
    toran: 'Home Decor & Toran',
  };

  const generateCategorySku = (cat: ProductCategory) => {
    const code = categoryCodes[cat] || 'JEW';
    const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
    return `RASS-${code}-${rand}`;
  };

  const getInitialProductForm = () => ({
    name: '',
    category: 'western' as ProductCategory,
    categoryDisplay: 'Western Jewellery',
    price: 1450,
    originalPrice: 1950,
    costPrice: 650,
    sku: generateCategorySku('western'),
    description: 'Handcrafted contemporary jewellery sculpted with artisan precision, anti-tarnish protective coating and skin-safe finish.',
    metal: 'Solid Brass with 18k Micro Gold Polish',
    gemstones: 'Cubic Zirconia & Crystal',
    dimensions: '42cm length + 5cm extender',
    weight: '7.5g',
    details: [
      '100% Hypoallergenic & Skin-safe (Lead & Nickel Free)',
      'Triple micro-plated for enduring high-luster shine',
      'Artisan crafted with protective anti-tarnish seal'
    ],
    initialStock: 5,
    lowStockThreshold: 1,
    status: 'published' as ProductStatus,
    image: '/images/cat_western.png',
    cleanImage: '/images/cat_western.png',
    galleryImages: [
      {
        url: '/images/cat_western.png',
        cleanUrl: '/images/cat_western.png',
        altText: '',
        displayOrder: 0,
        isPrimary: true,
      },
    ] as ProductGalleryImage[],
    imageUploadMode: 'upload' as 'upload' | 'gallery' | 'url',
    urlDraft: '',
    seoTitle: '',
    seoDescription: '',
  });

  const isCategoryPlaceholderUrl = (url: string) =>
    Object.values(categoryDefaultImages).some((d) => d.image === url || d.cleanImage === url);

  const normalizeGalleryList = (
    items: ProductGalleryImage[],
    fallbackImage = '/images/cat_western.png',
    allowEmpty = false
  ): ProductGalleryImage[] => {
    const cleaned: ProductGalleryImage[] = [];
    const seen = new Set<string>();
    for (const item of items) {
      const u = String(item?.url || '').trim();
      if (!u || seen.has(u)) continue;
      seen.add(u);
      cleaned.push({
        url: u,
        cleanUrl: String(item.cleanUrl || u).trim() || u,
        altText: String(item.altText || ''),
        displayOrder: cleaned.length,
        isPrimary: Boolean(item.isPrimary),
      });
    }
    if (cleaned.length === 0) {
      if (allowEmpty) return [];
      cleaned.push({
        url: fallbackImage,
        cleanUrl: fallbackImage,
        altText: '',
        displayOrder: 0,
        isPrimary: true,
      });
    }
    let primaryFound = false;
    const finalItems = cleaned.map((item, idx) => {
      const isPrim = !primaryFound && item.isPrimary;
      if (isPrim) primaryFound = true;
      return { ...item, displayOrder: idx, isPrimary: isPrim };
    });
    if (!primaryFound && finalItems.length > 0) {
      finalItems[0].isPrimary = true;
    }
    return finalItems;
  };

  // Form State for NEW / EDIT Product
  const [newProductForm, setNewProductForm] = useState(getInitialProductForm);
  const [isOptimizingImage, setIsOptimizingImage] = useState(false);
  const [imageOptimizationInfo, setImageOptimizationInfo] = useState<ImageOptimizationResult | null>(null);
  const [sessionUploadedUrls, setSessionUploadedUrls] = useState<string[]>([]);
  const [addProductMobileTab, setAddProductMobileTab] = useState<'form' | 'preview'>('form');
  const [showArtisanSpecs, setShowArtisanSpecs] = useState(false);
  const [isPublishingProduct, setIsPublishingProduct] = useState(false);

  // Admin Variant Management Modal State
  type VariantDraft = {
    id?: string;
    sku: string;
    variantName: string;
    optionType: string;
    optionValue: string;
    priceOverride: string;
    stockQuantity: number;
    lowStockThreshold: number;
    isActive: boolean;
  };
  const [managingVariantsProduct, setManagingVariantsProduct] = useState<Product | null>(null);
  const [variantDrafts, setVariantDrafts] = useState<VariantDraft[]>([]);
  const [isSavingVariants, setIsSavingVariants] = useState(false);

  const handleOpenManageVariants = (prod: Product) => {
    const prodVars = variants.filter((v) => v.productId === prod.id);
    const list: VariantDraft[] =
      prodVars.length > 0
        ? prodVars.map((v) => ({
            id: v.id,
            sku: v.sku || '',
            variantName: v.variantName || 'Standard',
            optionType: v.optionType || 'Size',
            optionValue: v.optionValue || v.variantName || 'Standard',
            priceOverride: v.priceOverride != null ? String(v.priceOverride) : '',
            stockQuantity: Math.max(0, Number(v.stockQuantity) || 0),
            lowStockThreshold: Math.max(0, Number(v.lowStockThreshold ?? 3) || 0),
            isActive: v.isActive !== false,
          }))
        : [
            {
              sku: prod.sku || `RASS-${prod.id.slice(-6).toUpperCase()}`,
              variantName: 'Standard',
              optionType: 'Standard',
              optionValue: 'Standard',
              priceOverride: '',
              stockQuantity: Math.max(0, Number(prod.stockCount ?? 0)),
              lowStockThreshold: prod.lowStockThreshold ?? 3,
              isActive: true,
            },
          ];
    setVariantDrafts(list);
    setManagingVariantsProduct(prod);
  };

  const handleSaveVariants = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!managingVariantsProduct) return;
    setIsSavingVariants(true);
    try {
      await storeService.saveProductVariantsAsync(
        managingVariantsProduct.id,
        variantDrafts.map((d) => ({
          ...(d.id ? { id: d.id } : {}),
          sku: d.sku.trim().toUpperCase(),
          variantName: (d.variantName || d.optionValue || 'Standard').trim(),
          optionType: (d.optionType || 'Size').trim(),
          optionValue: (d.optionValue || d.variantName || 'Standard').trim(),
          priceOverride: d.priceOverride.trim() !== '' ? Number(d.priceOverride) : null,
          stockQuantity: Math.max(0, Math.floor(Number(d.stockQuantity) || 0)),
          lowStockThreshold: Math.max(0, Math.floor(Number(d.lowStockThreshold) || 0)),
          isActive: Boolean(d.isActive),
        }))
      );
      showNotification(`Updated variants for "${managingVariantsProduct.name}"`);
      setManagingVariantsProduct(null);
      refreshAllData();
      if (onRefreshStorefront) onRefreshStorefront();
    } catch (err: any) {
      showNotification(err.message || 'Failed to save variants', 'error');
    } finally {
      setIsSavingVariants(false);
    }
  };

  const handleCloseProductModal = () => {
    if (sessionUploadedUrls.length > 0) {
      deleteUploadedImagesFromCloud(sessionUploadedUrls).catch(() => {});
      setSessionUploadedUrls([]);
    }
    setEditingProductId(null);
    setIsNewProductModalOpen(false);
  };

  const handleOpenEditProduct = (prod: Product) => {
    const primaryUrl = prod.image || '/images/cat_western.png';
    const initialGallery: ProductGalleryImage[] =
      Array.isArray(prod.galleryImages) && prod.galleryImages.length > 0
        ? normalizeGalleryList(prod.galleryImages, primaryUrl)
        : normalizeGalleryList(
            [
              {
                url: primaryUrl,
                cleanUrl: prod.cleanImage || primaryUrl,
                altText: prod.name || '',
                displayOrder: 0,
                isPrimary: true,
              },
              ...(prod.additionalImages || []).map((url, idx) => ({
                url,
                cleanUrl: url,
                altText: '',
                displayOrder: idx + 1,
                isPrimary: false,
              })),
            ],
            primaryUrl
          );

    setEditingProductId(prod.id);
    setSessionUploadedUrls([]);
    setNewProductForm({
      name: prod.name || prod.title || '',
      category: prod.category || 'western',
      categoryDisplay: prod.categoryDisplay || categoryDisplayNames[prod.category] || 'Jewellery',
      price: Number(prod.price) || 0,
      originalPrice: prod.originalPrice ? Number(prod.originalPrice) : 0,
      costPrice: prod.costPrice ? Number(prod.costPrice) : Math.round((Number(prod.price) || 0) * 0.45),
      sku: prod.sku || `RASS-SKU-${prod.id}`,
      description: prod.description || '',
      metal: prod.metal || 'Solid Brass with 18k Micro Gold Polish',
      gemstones: prod.gemstones || 'Cubic Zirconia & Crystal',
      dimensions: prod.dimensions || '',
      weight: prod.weight || '7.5g',
      details: Array.isArray(prod.details) && prod.details.length > 0 ? prod.details : getInitialProductForm().details,
      initialStock: prod.stockCount ?? 0,
      lowStockThreshold: prod.lowStockThreshold ?? 1,
      status: (prod.status || 'published') as ProductStatus,
      image: primaryUrl,
      cleanImage: prod.cleanImage || primaryUrl,
      galleryImages: initialGallery,
      imageUploadMode: 'upload',
      urlDraft: '',
      seoTitle: prod.seoTitle || '',
      seoDescription: prod.seoDescription || '',
    });
    setImageOptimizationInfo(null);
    setAddProductMobileTab('form');
    setShowArtisanSpecs(false);
    setIsNewProductModalOpen(true);
  };

  const handleSelectNewProductCategory = (cat: ProductCategory) => {
    const defaults = categoryDefaultImages[cat];
    const isCustomUploaded =
      newProductForm.galleryImages.some((g) => !isCategoryPlaceholderUrl(g.url)) ||
      newProductForm.image.startsWith('data:') ||
      (newProductForm.image.startsWith('http') && newProductForm.image.includes('storage/v1/object/public'));
    const nextImg = defaults?.image || newProductForm.image;
    const nextClean = defaults?.cleanImage || newProductForm.cleanImage;
    setNewProductForm(prev => ({
      ...prev,
      category: cat,
      categoryDisplay: categoryDisplayNames[cat] || cat,
      sku: editingProductId ? prev.sku : generateCategorySku(cat),
      image: isCustomUploaded ? prev.image : nextImg,
      cleanImage: isCustomUploaded ? prev.cleanImage : nextClean,
      galleryImages: isCustomUploaded
        ? prev.galleryImages
        : [{ url: nextImg, cleanUrl: nextClean, altText: prev.name, displayOrder: 0, isPrimary: true }],
    }));
  };

  const applyGalleryUpdate = (updater: (curr: ProductGalleryImage[]) => ProductGalleryImage[], allowEmpty = false) => {
    setNewProductForm((prev) => {
      const defaults = categoryDefaultImages[prev.category]?.image || '/images/cat_western.png';
      const nextGallery = normalizeGalleryList(updater(prev.galleryImages), defaults, allowEmpty);
      const primary = nextGallery.find((g) => g.isPrimary) || nextGallery[0];
      return {
        ...prev,
        galleryImages: nextGallery,
        image: primary?.url || (allowEmpty ? '' : defaults),
        cleanImage: primary?.cleanUrl || primary?.url || (allowEmpty ? '' : defaults),
      };
    });
  };

  const handleProductImageUpload = async (input: File | FileList | File[]) => {
    const fileList = input instanceof File ? [input] : Array.from(input || []);
    if (fileList.length === 0) return;

    const validFiles = fileList.filter((f) => {
      if (!f.type.startsWith('image/')) {
        showNotification(`Skipped "${f.name}": not a supported image file.`, 'error');
        return false;
      }
      if (f.size > 15 * 1024 * 1024) {
        showNotification(`Skipped "${f.name}": exceeds 15MB size limit.`, 'error');
        return false;
      }
      return true;
    });
    if (validFiles.length === 0) return;

    const remainingSlots = Math.max(
      1,
      6 - newProductForm.galleryImages.filter((g) => !isCategoryPlaceholderUrl(g.url)).length
    );
    const filesToProcess = validFiles.slice(0, remainingSlots);

    setIsOptimizingImage(true);
    try {
      const uploadedItems: ProductGalleryImage[] = [];
      const newCloudUrls: string[] = [];
      let lastRes: ImageOptimizationResult | null = null;

      for (const file of filesToProcess) {
        const res = await ImageService.optimizeAndUploadProductImage(file, {
          maxDimension: 1000,
          quality: 0.82,
          folder: 'products',
        });
        lastRes = res;
        if (res.isCloudUrl) newCloudUrls.push(res.url);
        const suggestedAlt = file.name
          .replace(/\.[^/.]+$/, '')
          .replace(/[-_]+/g, ' ')
          .trim();
        uploadedItems.push({
          url: res.url,
          cleanUrl: res.url,
          altText: newProductForm.name.trim() ? `${newProductForm.name.trim()}${uploadedItems.length > 0 ? ` — Angle ${uploadedItems.length + 1}` : ''}` : suggestedAlt,
          displayOrder: uploadedItems.length,
          isPrimary: false,
        });
      }

      if (newCloudUrls.length > 0) {
        setSessionUploadedUrls((prev) => [...prev, ...newCloudUrls]);
      }

      applyGalleryUpdate((curr) => {
        const kept = curr.filter((g) => !isCategoryPlaceholderUrl(g.url));
        const merged = [...kept, ...uploadedItems].slice(0, 6);
        if (!merged.some((g) => g.isPrimary) && merged.length > 0) {
          merged[0] = { ...merged[0], isPrimary: true };
        }
        return merged;
      });

      if (lastRes) {
        setImageOptimizationInfo(lastRes);
        showNotification(
          lastRes.isCloudUrl
            ? `${uploadedItems.length} photo${uploadedItems.length > 1 ? 's' : ''} optimized & uploaded to Cloud CDN`
            : `${uploadedItems.length} photo${uploadedItems.length > 1 ? 's' : ''} optimized locally`
        );
      }
    } catch (err: any) {
      showNotification(err.message || 'Image processing failed', 'error');
    } finally {
      setIsOptimizingImage(false);
    }
  };

  const handleAddGalleryUrl = () => {
    const raw = newProductForm.urlDraft.trim();
    if (!raw) return;
    if (!/^https?:\/\//i.test(raw) && !raw.startsWith('/images/')) {
      showNotification('Please enter a valid http(s) image URL.', 'error');
      return;
    }
    applyGalleryUpdate((curr) => {
      const kept = curr.filter((g) => !isCategoryPlaceholderUrl(g.url));
      if (kept.length >= 6) {
        showNotification('Maximum 6 gallery angles per piece.', 'error');
        return curr;
      }
      return [
        ...kept,
        {
          url: raw,
          cleanUrl: raw,
          altText: newProductForm.name.trim()
            ? `${newProductForm.name.trim()}${kept.length > 0 ? ` — Angle ${kept.length + 1}` : ''}`
            : '',
          displayOrder: kept.length,
          isPrimary: kept.length === 0,
        },
      ];
    });
    setNewProductForm((prev) => ({ ...prev, urlDraft: '' }));
  };

  const handleSaveNewProduct = async (e?: React.FormEvent, keepOpenAfterSave = false) => {
    if (e) e.preventDefault();
    if (!newProductForm.name.trim()) {
      showNotification('Please enter a jewellery title before publishing.', 'error');
      return;
    }
    if (!newProductForm.price || Number(newProductForm.price) <= 0) {
      showNotification('Please enter a valid selling price.', 'error');
      return;
    }

    setIsPublishingProduct(true);
    const uploadedInSave: string[] = [];
    try {
      const defaultImg = categoryDefaultImages[newProductForm.category]?.image || '/images/cat_western.png';
      const defaultClean = categoryDefaultImages[newProductForm.category]?.cleanImage || '/images/clean_cat_western.png';

      const baseGallery = normalizeGalleryList(newProductForm.galleryImages, newProductForm.image || defaultImg, true);
      const uploadedGallery: ProductGalleryImage[] = [];

      for (let i = 0; i < baseGallery.length; i++) {
        const g = baseGallery[i];
        let finalUrl = g.url;
        let finalClean = g.cleanUrl || g.url;
        if (finalUrl.startsWith('data:')) {
          showNotification(`Uploading photo ${i + 1} of ${baseGallery.length} to Cloud Storage...`, 'success');
          const uploadRes = await uploadImageToCloud(finalUrl, `${newProductForm.sku || 'product'}-${i + 1}`, 'products');
          if (uploadRes.success && uploadRes.publicUrl) {
            finalUrl = uploadRes.publicUrl;
            finalClean = uploadRes.publicUrl;
            uploadedInSave.push(uploadRes.publicUrl);
          }
        }
        uploadedGallery.push({
          ...g,
          url: finalUrl,
          cleanUrl: finalClean,
          altText: g.altText.trim() || (g.isPrimary ? newProductForm.name.trim() : `${newProductForm.name.trim()} — Angle ${i + 1}`),
          displayOrder: i,
        });
      }

      const primaryEntry = uploadedGallery.find((g) => g.isPrimary) || uploadedGallery[0];
      const finalImg = editingProductId
        ? (primaryEntry?.url || '')
        : (primaryEntry?.url || newProductForm.image || defaultImg);
      const finalClean = editingProductId
        ? (primaryEntry?.cleanUrl || finalImg)
        : (primaryEntry?.cleanUrl || newProductForm.cleanImage || finalImg || defaultClean);
      const extraUrls = uploadedGallery.map((g) => g.url).filter((u) => u && u !== finalImg);
      const usedUrlSet = new Set(uploadedGallery.map((g) => g.url));
      const allSessionUrls = Array.from(new Set([...sessionUploadedUrls, ...uploadedInSave]));
      const activeNewUrlsForRollback = allSessionUrls.filter((u) => usedUrlSet.has(u));
      const unusedSessionUrls = allSessionUrls.filter((u) => !usedUrlSet.has(u));

      const sellingPrice = Number(newProductForm.price);
      const originalPriceVal =
        newProductForm.originalPrice && Number(newProductForm.originalPrice) > sellingPrice
          ? Number(newProductForm.originalPrice)
          : undefined;

      if (editingProductId) {
        const existingProd = storeService.getProductById(editingProductId);
        await storeService.updateProductAsync(editingProductId, {
          name: newProductForm.name.trim(),
          title: newProductForm.name.trim(),
          category: newProductForm.category,
          categoryDisplay: newProductForm.categoryDisplay,
          price: sellingPrice,
          originalPrice: originalPriceVal,
          costPrice: Number(newProductForm.costPrice) || Math.round(sellingPrice * 0.45),
          image: finalImg,
          cleanImage: finalClean,
          additionalImages: extraUrls,
          galleryImages: uploadedGallery,
          newlyUploadedUrls: activeNewUrlsForRollback,
          description: newProductForm.description,
          seoTitle: newProductForm.seoTitle.trim() || undefined,
          seoDescription: newProductForm.seoDescription.trim() || undefined,
          details: newProductForm.details,
          metal: newProductForm.metal,
          gemstones: newProductForm.gemstones,
          dimensions: newProductForm.dimensions,
          weight: newProductForm.weight,
          status: newProductForm.status || 'published',
          inStock:
            (newProductForm.status || 'published') === 'published' &&
            (existingProd?.stockCount ?? 0) > 0,
          _syncImages: true,
        });
        if (unusedSessionUrls.length > 0) {
          deleteUploadedImagesFromCloud(unusedSessionUrls).catch(() => {});
        }
        setSessionUploadedUrls([]);
        showNotification(`Updated "${newProductForm.name.trim()}" in cloud catalog`);
        setEditingProductId(null);
        setIsNewProductModalOpen(false);
        setImageOptimizationInfo(null);
        setAddProductMobileTab('form');
        refreshAllData();
        if (onRefreshStorefront) onRefreshStorefront();
        return;
      }

      await storeService.createProductAsync({
        name: newProductForm.name.trim(),
        category: newProductForm.category,
        categoryDisplay: newProductForm.categoryDisplay,
        price: sellingPrice,
        originalPrice: originalPriceVal,
        costPrice: Number(newProductForm.costPrice) || Math.round(sellingPrice * 0.45),
        image: finalImg,
        cleanImage: finalClean,
        additionalImages: extraUrls,
        galleryImages: uploadedGallery,
        newlyUploadedUrls: activeNewUrlsForRollback,
        description: newProductForm.description,
        seoTitle: newProductForm.seoTitle.trim() || undefined,
        seoDescription: newProductForm.seoDescription.trim() || undefined,
        details: Array.isArray(newProductForm.details) && newProductForm.details.length > 0
          ? newProductForm.details
          : [
              `Handcrafted in ${newProductForm.metal}`,
              `Adorned with genuine ${newProductForm.gemstones}`,
              '100% Hypoallergenic & Skin-safe (Lead & Nickel Free)',
              'Accompanied by suede presentation box & certificate of authenticity',
            ],
        metal: newProductForm.metal,
        gemstones: newProductForm.gemstones,
        dimensions: newProductForm.dimensions,
        weight: newProductForm.weight,
        sku: newProductForm.sku,
        initialStock: Math.max(0, Number(newProductForm.initialStock) || 0),
        lowStockThreshold: Number(newProductForm.lowStockThreshold),
        status: newProductForm.status || 'published',
        isNew: true,
      });
      if (unusedSessionUrls.length > 0) {
        deleteUploadedImagesFromCloud(unusedSessionUrls).catch(() => {});
      }
      setSessionUploadedUrls([]);
      showNotification(`Published "${newProductForm.name.trim()}" (${newProductForm.sku}) to cloud`);
      const prevCat = newProductForm.category;
      const nextImg = categoryDefaultImages[prevCat]?.image || '/images/cat_western.png';
      const nextClean = categoryDefaultImages[prevCat]?.cleanImage || nextImg;
      setNewProductForm({
        ...getInitialProductForm(),
        category: prevCat,
        categoryDisplay: categoryDisplayNames[prevCat] || prevCat,
        sku: generateCategorySku(prevCat),
        image: nextImg,
        cleanImage: nextClean,
        galleryImages: [{ url: nextImg, cleanUrl: nextClean, altText: '', displayOrder: 0, isPrimary: true }],
      });
      setImageOptimizationInfo(null);
      setAddProductMobileTab('form');
      if (!keepOpenAfterSave) {
        setIsNewProductModalOpen(false);
      }
      refreshAllData();
      if (onRefreshStorefront) onRefreshStorefront();
    } catch (err: any) {
      if (uploadedInSave.length > 0) {
        deleteUploadedImagesFromCloud(uploadedInSave).catch(() => {});
      }
      setSessionUploadedUrls([]);
      showNotification(err.message, 'error');
    } finally {
      setIsPublishingProduct(false);
    }
  };

  // Safe Deletion & Status Toggles
  const handleToggleProductStatus = (prod: Product) => {
    try {
      const next: ProductStatus = prod.status === 'published' ? 'inactive' : 'published';
      storeService.setProductStatus(prod.id, next, {
        onSyncSuccess: () => {
          showNotification(`"${prod.name}" status updated to ${next.toUpperCase()}`);
          loadLocalData();
          if (onRefreshStorefront) onRefreshStorefront();
        },
        onSyncError: (msg) => showNotification(`Status update failed & reverted: ${msg}`, 'error'),
      });
      loadLocalData();
    } catch (err: any) {
      showNotification(err.message, 'error');
    }
  };

  const handleToggleBestseller = (prod: Product) => {
    try {
      const next = !prod.isBestseller;
      storeService.updateProduct(prod.id, { isBestseller: next }, {
        onSyncSuccess: () => {
          showNotification(
            next
              ? `"${prod.name}" pinned to Home Bestsellers`
              : `"${prod.name}" removed from pinned Bestsellers`
          );
          loadLocalData();
          if (onRefreshStorefront) onRefreshStorefront();
        },
        onSyncError: (msg) => showNotification(`Bestseller update failed & reverted: ${msg}`, 'error'),
      });
      loadLocalData();
    } catch (err: any) {
      showNotification(err.message, 'error');
    }
  };

  const handleArchiveProduct = (prod: Product) => {
    try {
      storeService.archiveProduct(prod.id, {
        onSyncSuccess: () => {
          showNotification(`"${prod.name}" archived successfully`);
          loadLocalData();
          if (onRefreshStorefront) onRefreshStorefront();
        },
        onSyncError: (msg) => showNotification(`Archive failed & reverted: ${msg}`, 'error'),
      });
      loadLocalData();
    } catch (err: any) {
      showNotification(err.message, 'error');
    }
  };

  const handleDeleteProductSafely = (prod: Product) => {
    if (!window.confirm(`Permanently delete "${prod.name}"? If it has historical orders, deletion is strictly blocked.`)) {
      return;
    }
    try {
      const res = storeService.deleteProductSafely(prod.id, {
        onSyncSuccess: () => {
          showNotification(`"${prod.name}" permanently deleted`);
          loadLocalData();
          if (onRefreshStorefront) onRefreshStorefront();
        },
        onSyncError: (msg) => showNotification(`Delete failed & restored: ${msg}`, 'error'),
      });
      if (!res.success) showNotification(res.message, 'error');
      loadLocalData();
    } catch (err: any) {
      showNotification(err.message, 'error');
    }
  };

  // --------------------------------------------------------------------------
  // FULLY WORKING INVENTORY UPDATES (MODULE 2)
  // --------------------------------------------------------------------------
  const handleQuickStockStep = (variant: ProductVariant, step: number) => {
    try {
      storeService.adjustStock({
        variantId: variant.id,
        quantityChange: step,
        movementType: step > 0 ? 'purchase_receipt' : 'manual_adjustment',
        notes: step > 0 ? 'Quick stock increment (+1)' : 'Quick stock decrement (-1)',
        createdBy: 'admin@rassbyriddhima.com',
        onSyncSuccess: (qty) => showNotification(`Stock for ${variant.sku} synced: ${qty} units`),
        onSyncError: (msg) => showNotification(`Stock update reverted: ${msg}`, 'error'),
      });
      loadLocalData();
    } catch (err: any) {
      showNotification(err.message, 'error');
    }
  };

  const handleApplyQuickRestockModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickAdjustVariant) return;
    const targetVariant = quickAdjustVariant;
    const units = quickAdjustUnits;
    try {
      storeService.adjustStock({
        variantId: targetVariant.id,
        quantityChange: units,
        movementType: units >= 0 ? 'purchase_receipt' : 'manual_adjustment',
        notes: quickAdjustReason || 'Batch restock',
        createdBy: 'admin@rassbyriddhima.com',
        onSyncSuccess: (qty) => showNotification(`Updated ${targetVariant.sku}: ${qty} units`),
        onSyncError: (msg) => showNotification(`Stock update reverted: ${msg}`, 'error'),
      });
      setQuickAdjustVariant(null);
      loadLocalData();
    } catch (err: any) {
      showNotification(err.message, 'error');
    }
  };

  // Order Lifecycle
  const handleUpdateOrderStatus = async (orderId: string, status: Order['status']) => {
    if (status === 'Cancelled') {
      await handleCancelOrderWithRestock(orderId);
      return;
    }
    try {
      showNotification(`Updating order ${orderId} to ${status}...`);
      const updated = await orderService.updateOrderStatus(orderId, status);
      if (updated.emailResult?.success) {
        showNotification(`Order ${orderId} set to ${status} • Resend email sent to ${updated.emailResult.recipient} (ID: ${updated.emailResult.id?.slice(0, 8)}...)`);
      } else {
        showNotification(`Order ${orderId} set to ${status} (Email notice: ${updated.emailResult?.error || 'Failed'})`, 'error');
      }
      refreshAllData();
    } catch (err: any) {
      showNotification(err.message, 'error');
    }
  };

  const handleCancelOrderWithRestock = async (orderId: string) => {
    const reason = window.prompt('Reason for order cancellation (items will be automatically returned to stock):', 'Customer cancellation request');
    if (!reason) return;
    try {
      showNotification(`Cancelling order ${orderId}...`);
      const updated = await orderService.cancelOrder(orderId, reason);
      if (updated.emailResult?.success) {
        showNotification(`Order ${orderId} cancelled & restocked • Resend email sent (ID: ${updated.emailResult.id?.slice(0, 8)}...)`);
      } else {
        showNotification(`Order ${orderId} cancelled (Email notice: ${updated.emailResult?.error || 'Failed'})`, 'error');
      }
      refreshAllData();
    } catch (err: any) {
      showNotification(err.message, 'error');
    }
  };

  const handlePermanentlyDeleteOrder = async (orderId: string) => {
    const confirmDelete = window.confirm(
      `Are you sure you want to PERMANENTLY delete order #${orderId}?\n\nThis will remove it completely from all order lists and records. This action cannot be undone.`
    );
    if (!confirmDelete) return;

    try {
      showNotification(`Permanently deleting order ${orderId}...`);
      const res = await orderService.deleteOrder(orderId);
      if (res.success) {
        showNotification(`Order ${orderId} permanently deleted.`);
      } else {
        showNotification(res.message, 'error');
      }
      refreshAllData();
    } catch (err: any) {
      showNotification(err.message, 'error');
    }
  };

  const handleSaveTracking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trackingOrder || !awbNumber.trim()) return;
    try {
      showNotification(`Assigning tracking to ${trackingOrder.id}...`);
      const updated = await orderService.updateTracking({
        orderId: trackingOrder.id,
        courierPartner,
        awbNumber: awbNumber.trim(),
      });
      if (updated.emailResult?.success) {
        showNotification(`AWB ${awbNumber} assigned (${courierPartner}) • Resend email sent (ID: ${updated.emailResult.id?.slice(0, 8)}...)`);
      } else {
        showNotification(`AWB ${awbNumber} assigned (Email notice: ${updated.emailResult?.error || 'Failed'})`, 'error');
      }
      setTrackingOrder(null);
      setAwbNumber('');
      refreshAllData();
    } catch (err: any) {
      showNotification(err.message, 'error');
    }
  };

  const handleSendTestEmail = async () => {
    setIsSendingTestMail(true);
    try {
      const result = await emailService.sendOrderStatusUpdateEmail({
        id: 'RASS-TEST-SAMPLE',
        customerName: 'Verified Administrator',
        email: 'rassbyridhima1@gmail.com',
        phone: '+91 98201 11223',
        shippingAddress: '42, Vasant Vihar, Poorvi Marg',
        city: 'New Delhi',
        state: 'Delhi',
        pincode: '110057',
        country: 'India',
        items: [],
        itemSnapshots: [
          {
            id: 'sample-snap',
            productId: 'sample-1',
            productTitle: 'Gulshan Emerald & Seed Pearl Cocktail Ring',
            variantName: 'Custom Size 12',
            sku: 'RASS-RNG-01',
            imageUrl: '',
            unitPrice: 18500,
            quantity: 1,
            lineSubtotal: 18500,
          }
        ],
        subtotal: 18500,
        discount: 1850,
        shippingFee: 0,
        tax: 0,
        total: 16650,
        date: new Date().toLocaleDateString('en-IN'),
        orderTime: '12:00 PM',
        status: 'Shipped',
        paymentStatus: 'captured',
        fulfilmentStatus: 'shipped',
        paymentMethod: 'Razorpay UPI (Prepaid)',
        awbNumber: 'SR-TEST-849102-DL',
        courierPartner: 'BlueDart Express',
        trackingUrl: 'https://track.bluedart.com',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });

      if (result.success) {
        showNotification(`Resend test email dispatched successfully (ID: ${result.id})`);
      } else {
        showNotification(`Resend response: ${result.error}`, 'error');
      }
    } catch (err: any) {
      showNotification(`Failed to send test email: ${err.message}`, 'error');
    } finally {
      setIsSendingTestMail(false);
    }
  };

  // Coupon Creation
  const [couponForm, setCouponForm] = useState({
    code: '',
    discountType: 'percentage' as 'percentage' | 'fixed_amount',
    discountValue: 15,
    minOrderValue: 25000,
    maxDiscountCap: 5000,
    maxRedemptions: 100,
    maxPerCustomer: 1,
  });

  const handleCreateManualOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const selectedProduct = products.find(p => p.id === manualOrderForm.productId) || products[0];
      if (!selectedProduct) {
        showNotification('Please select a jewellery piece for this order.', 'error');
        return;
      }
      if (!manualOrderForm.customerName.trim() || !manualOrderForm.phone.trim()) {
        showNotification('Client name and contact phone are required.', 'error');
        return;
      }

      const qty = Math.max(1, Number(manualOrderForm.quantity) || 1);
      const lineTotal = selectedProduct.price * qty;
      const discount = Math.min(lineTotal, Math.max(0, Number(manualOrderForm.discountAmount) || 0));
      const grandTotal = Math.max(0, lineTotal - discount);

      showNotification('Generating verified order token and reserving vault inventory...');

      const newOrder = await orderService.createOrder({
        customerName: manualOrderForm.customerName.trim(),
        email: manualOrderForm.email.trim() || 'concierge@rassbyriddhima.com',
        phone: manualOrderForm.phone.trim(),
        shippingAddress: manualOrderForm.shippingAddress.trim() || 'Private Client Studio Delivery',
        city: manualOrderForm.city.trim() || 'Hyderabad',
        state: manualOrderForm.state.trim() || 'Telangana',
        pincode: manualOrderForm.pincode.trim() || '500034',
        country: 'India',
        items: [{ product: selectedProduct, quantity: qty } as any],
        subtotal: lineTotal,
        discount,
        shippingFee: 0,
        total: grandTotal,
        paymentMethod: manualOrderForm.paymentMethod,
        paymentStatus: manualOrderForm.paymentStatus,
        appliedCoupon: discount > 0 ? 'CONCIERGE-PRIVILEGE' : undefined,
      });

      showNotification(`Order #${newOrder.id} successfully created for ${newOrder.customerName}`);
      setIsManualOrderModalOpen(false);
      setManualOrderForm({
        customerName: '',
        phone: '',
        email: '',
        shippingAddress: '',
        city: '',
        state: 'Telangana',
        pincode: '',
        productId: '',
        quantity: 1,
        discountAmount: 0,
        paymentMethod: 'Prepaid UPI / Bank Transfer',
        paymentStatus: 'captured',
      });
      refreshAllData();
      if (onRefreshStorefront) onRefreshStorefront();
      setPreviewInvoiceOrder(newOrder);
    } catch (err: any) {
      showNotification(err.message || 'Failed to create manual order.', 'error');
    }
  };

  const handleSaveCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await couponService.createCouponAsync({
        code: couponForm.code,
        discountType: couponForm.discountType,
        discountValue: Number(couponForm.discountValue),
        minOrderValue: Number(couponForm.minOrderValue),
        maxDiscountCap: Number(couponForm.maxDiscountCap),
        maxRedemptions: Number(couponForm.maxRedemptions),
        maxPerCustomer: Number(couponForm.maxPerCustomer),
      });
      showNotification(`Coupon ${couponForm.code.toUpperCase()} activated & synced`);
      setIsNewCouponModalOpen(false);
      loadLocalData();
    } catch (err: any) {
      showNotification(err?.message || 'Failed to save coupon to cloud database.', 'error');
    }
  };

  // Filtered Lists & Analytics (Optimized with useMemo to prevent main-thread lag)
  const filteredProducts = useMemo(() => {
    const list = products.filter((p) => {
      if (productSearch.trim()) {
        const query = productSearch.toLowerCase().trim();
        const matchName = (p.name || '').toLowerCase().includes(query);
        const matchSku = (p.sku || p.id || '').toLowerCase().includes(query);
        const matchCat = (p.categoryDisplay || p.category || '').toLowerCase().includes(query);
        if (!matchName && !matchSku && !matchCat) return false;
      }
      if (productCategoryFilter !== 'all' && p.category !== productCategoryFilter) return false;
      if (productStatusFilter !== 'all' && p.status !== productStatusFilter) return false;
      return true;
    });

    if (productSortBy === 'stock_asc') {
      return [...list].sort((a, b) => (a.stockCount ?? 0) - (b.stockCount ?? 0));
    }
    if (productSortBy === 'stock_desc') {
      return [...list].sort((a, b) => (b.stockCount ?? 0) - (a.stockCount ?? 0));
    }
    if (productSortBy === 'price_asc') {
      return [...list].sort((a, b) => a.price - b.price);
    }
    if (productSortBy === 'price_desc') {
      return [...list].sort((a, b) => b.price - a.price);
    }
    return list;
  }, [products, productSearch, productCategoryFilter, productStatusFilter, productSortBy]);

  // Fast Product Table Pagination (12 designs per page)
  const [productPage, setProductPage] = useState(1);
  const PRODUCTS_PER_PAGE = 12;
  const totalProductPages = Math.max(1, Math.ceil(filteredProducts.length / PRODUCTS_PER_PAGE));
  const paginatedProducts = useMemo(() => {
    const start = (productPage - 1) * PRODUCTS_PER_PAGE;
    return filteredProducts.slice(start, start + PRODUCTS_PER_PAGE);
  }, [filteredProducts, productPage]);

  // Reset page when filter changes
  useEffect(() => {
    setProductPage(1);
  }, [productCategoryFilter, productStatusFilter, productSearch, productSortBy]);

  const filteredVariants = useMemo(() => {
    if (!inventorySearch.trim()) return variants;
    const q = inventorySearch.toLowerCase();
    return variants.filter((v) => {
      const prod = products.find((p) => p.id === v.productId);
      return v.sku.toLowerCase().includes(q) || (prod && prod.name.toLowerCase().includes(q));
    });
  }, [variants, products, inventorySearch]);

  const filteredOrders = useMemo(() => {
    return orderService.getOrders({
      status: orderStatusFilter,
      search: orderSearch,
    });
  }, [orders, orderStatusFilter, orderSearch]);

  // Fast Order Table Pagination (15 orders per page to prevent DOM bloat & lag)
  const [orderPage, setOrderPage] = useState(1);
  const ORDERS_PER_PAGE = 15;
  const totalOrderPages = Math.max(1, Math.ceil(filteredOrders.length / ORDERS_PER_PAGE));
  const paginatedOrders = useMemo(() => {
    const start = (orderPage - 1) * ORDERS_PER_PAGE;
    return filteredOrders.slice(start, start + ORDERS_PER_PAGE);
  }, [filteredOrders, orderPage]);

  // Reset order page when filter changes
  useEffect(() => {
    setOrderPage(1);
  }, [orderStatusFilter, orderSearch]);

  const stockValuation = useMemo(() => {
    return storeService.getStockValuation();
  }, [variants, products]);

  const overviewAnalytics = useMemo(() => {
    const dayLabels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const days: { key: string; label: string; fullDate: string; revenue: number; count: number; isToday: boolean }[] = [];
    const dayIndexMap = new Map<string, number>();

    for (let offset = 6; offset >= 0; offset--) {
      const d = new Date(today);
      d.setDate(today.getDate() - offset);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      const key = `${y}-${m}-${day}`;
      dayIndexMap.set(key, days.length);
      days.push({
        key,
        label: offset === 0 ? 'Today' : dayLabels[d.getDay()],
        fullDate: d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
        revenue: 0,
        count: 0,
        isToday: offset === 0,
      });
    }

    let processingCount = 0;
    let deliveredCount = 0;
    let capturedCount = 0;

    for (const o of orders) {
      if (o.status === 'Processing') processingCount += 1;
      if (o.status === 'Delivered') deliveredCount += 1;
      if (o.paymentStatus === 'captured') capturedCount += 1;

      if (o.status !== 'Cancelled' && o.paymentStatus === 'captured') {
        const dt = new Date(o.createdAt || o.date);
        if (!Number.isNaN(dt.getTime())) {
          const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
          const idx = dayIndexMap.get(key);
          if (idx !== undefined) {
            days[idx].revenue += Number(o.total) || 0;
            days[idx].count += 1;
          }
        }
      }
    }

    const sevenDayTotal = days.reduce((s, d) => s + d.revenue, 0);
    const maxDayRevenue = Math.max(1, ...days.map((d) => d.revenue));
    const lowestStockProducts = [...products]
      .filter((p) => p.status !== 'archived')
      .sort((a, b) => (a.stockCount ?? 0) - (b.stockCount ?? 0))
      .slice(0, 3);
    const topCategories = (categoryPerf || []).filter((c) => c.netRevenue > 0).slice(0, 4);
    const activeCouponsCount = coupons.filter((c) => c.isActive).length;

    return {
      days,
      sevenDayTotal,
      maxDayRevenue,
      processingCount,
      deliveredCount,
      capturedCount,
      lowestStockProducts,
      topCategories,
      activeCouponsCount,
    };
  }, [orders, products, categoryPerf, coupons]);

  // Enhanced Print Handlers for Invoices & Courier Slips
  const handleTriggerPrint = (targetType: 'invoice' | 'slip' = 'invoice') => {
    const selector = targetType === 'slip' ? '.printable-courier-slip' : '.printable-invoice';
    const printEl = document.querySelector(selector) as HTMLElement | null;

    if (printEl) {
      try {
        const printWindow = window.open('', '_blank', 'width=880,height=960');
        if (printWindow) {
          const title = targetType === 'slip'
            ? `Courier Shipping Slip — ${previewCourierSlipOrder?.id || 'Rass by Ridhima'}`
            : `Tax Invoice — ${previewInvoiceOrder?.id || 'Rass by Ridhima'}`;

          printWindow.document.open();
          printWindow.document.write(`<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${title}</title>
    <style>
      @page {
        size: A4 portrait;
        margin: 10mm 12mm;
      }
      * {
        box-sizing: border-box;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      body {
        margin: 0;
        padding: 16px;
        background: #ffffff !important;
        color: #292624 !important;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
        -webkit-font-smoothing: antialiased;
        font-size: 12px;
        line-height: 1.5;
      }
      table {
        width: 100%;
        border-collapse: collapse;
      }
      th, td {
        padding: 8px 10px;
        border-bottom: 1px solid #E7E0DA;
      }
      th {
        border-bottom: 2px solid #292624;
        font-weight: 700;
        text-transform: uppercase;
        font-size: 10px;
        color: #292624;
      }
      .printable-invoice, .printable-courier-slip {
        width: 100% !important;
        max-width: 100% !important;
        margin: 0 auto !important;
        padding: 0 !important;
        background: #ffffff !important;
        box-shadow: none !important;
        border: none !important;
      }
      @media print {
        body { padding: 0 !important; }
      }
    </style>
    <link rel="stylesheet" href="/src/index.css" />
  </head>
  <body>
    ${printEl.outerHTML}
    <script>
      window.onload = function() {
        setTimeout(function() {
          window.focus();
          window.print();
        }, 250);
      };
    </script>
  </body>
</html>`);
          printWindow.document.close();
          return;
        }
      } catch (err) {
        console.warn('Popup print exception, falling back to window.print():', err);
      }
    }
    window.print();
  };

  return (
    <div className={`flex h-screen font-sans antialiased overflow-hidden transition-colors duration-200 ${
      isDark 
        ? 'admin-theme-dark bg-[#0C0B0A] text-[#EDE8E1] selection:bg-[#8E6D87]/40 selection:text-white' 
        : 'admin-theme-light bg-[#F8F6F2] text-[#1E1B18] selection:bg-[#8E6D87]/20 selection:text-[#1E1B18]'
    }`}>
      
      {/* Toast Notification */}
      {notification && (
        <div className={`fixed top-5 right-5 z-50 px-4 py-3 rounded-lg shadow-subtle border text-xs font-medium flex items-center space-x-2.5 animate-slideDown ${
          notification.type === 'error'
            ? (isDark ? 'bg-rose-950/80 border-rose-800/50 text-rose-300' : 'bg-[#FDF2F0] border-[#F8D4CF] text-rose-700')
            : (isDark ? 'bg-emerald-950/80 border-emerald-800/50 text-emerald-300' : 'bg-[#EEF3EC] border-[#D3E0CE] text-emerald-800')
        }`}>
          {notification.type === 'error' ? <AlertTriangle className="w-4 h-4 shrink-0 text-rose-300" /> : <CheckCircle className="w-4 h-4 shrink-0 text-emerald-300" />}
          <span>{notification.message}</span>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 1A. MOBILE DRAWER BACKDROP & OFF-CANVAS SLIDE-OVER */}
      {/* ===================================================================== */}
      {isMobileMenuOpen && (
        <div 
          onClick={() => setIsMobileMenuOpen(false)}
          className="fixed inset-0 bg-black/80 z-50 md:hidden backdrop-blur-xs transition-opacity duration-200"
          aria-hidden="true"
        />
      )}

      {/* Mobile Off-Canvas Drawer */}
      <div className={`fixed inset-y-0 left-0 z-50 w-72 bg-[#1F1D1B] text-[#E7E0DA] flex flex-col justify-between transform transition-transform duration-250 ease-in-out md:hidden shadow-2xl border-r border-[#2D2926] ${
        isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
      }`}>
        <div>
          {/* Mobile Drawer Header */}
          <div className="h-14 px-4 border-b border-[#2D2926] flex items-center justify-between">
            <div className="flex items-center space-x-2 py-1">
              <img
                src={getOptimizedImageUrl('/images/Rass by Ridhima Wordmark.png')}
                alt="Rass by Riddhima"
                className="h-6 w-auto object-contain brightness-0 invert opacity-95 select-none"
                loading="eager"
                {...({ fetchpriority: "high" } as any)}
                decoding="async"
              />
            </div>
            <button
              onClick={() => setIsMobileMenuOpen(false)}
              className="p-1.5 rounded-md text-stone-500 hover:text-[#FAF8F5] hover:bg-[#2B2724] transition-colors cursor-pointer"
              aria-label="Close menu"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Navigation Items in Drawer */}
          <nav className="p-3 space-y-1.5 text-xs">
            {[
              { id: 'overview', label: 'Overview', icon: DollarSign },
              { id: 'orders', label: 'Orders', icon: ShoppingCart, badge: orders.length > 0 ? `${orders.length}` : undefined },
              { id: 'products', label: 'Products & Stock', icon: Package, badge: stockValuation.lowStockSKUs > 0 ? `${stockValuation.lowStockSKUs} low` : undefined },
              { id: 'performance', label: 'Best Sellers', icon: TrendingUp },
              { id: 'coupons', label: 'Coupons', icon: Tag },
              { id: 'ledger', label: 'Order Ledger', icon: FileSpreadsheet },
              { id: 'home_media', label: 'Home Media', icon: ImageIcon },
            ].map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    setActiveTab(item.id as AdminNavTab);
                    setIsMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[#2B2724] text-[#FAF8F5] font-semibold border-l-2 border-[#B49A6C]'
                      : 'text-stone-500 hover:bg-[#272320] hover:text-[#FAF8F5]'
                  }`}
                >
                  <div className="flex items-center space-x-3">
                    <Icon className={`w-4 h-4 ${isActive ? 'text-[#C5A880]' : 'text-stone-400'}`} />
                    <span className="text-xs">{item.label}</span>
                  </div>
                  {item.badge && (
                    <span className="px-2 py-0.5 text-[10px] rounded bg-[#2D2825] text-[#D8CFBC] border border-[#3D3733] font-medium">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Drawer Footer */}
        <div className="p-3 border-t border-[#2D2926] space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                AnalyticsService.downloadLedgerCSV(orders);
                setIsMobileMenuOpen(false);
              }}
              className="flex items-center justify-center space-x-1.5 px-2.5 py-2 rounded-lg bg-[#272320] hover:bg-[#2B2724] text-[#E7E0DA] text-[11px] font-medium transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#C5A880]" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setIsMobileMenuOpen(false);
                setIsDiagnosticsOpen(true);
              }}
              className="flex items-center justify-center space-x-1.5 px-2.5 py-2 rounded-lg bg-[#272320] hover:bg-[#2B2724] text-[#E7E0DA] text-[11px] font-medium transition-colors cursor-pointer"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              <span>DB Status</span>
            </button>
          </div>

          <button
            onClick={() => {
              setIsMobileMenuOpen(false);
              onBackToStore();
            }}
            className="w-full flex items-center space-x-2.5 px-3 py-2 rounded-lg text-[#C2BCB6] hover:text-[#FAF8F5] hover:bg-[#2B2724] text-xs font-medium transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span>Back to Storefront</span>
          </button>

          {onLogout && (
            <button
              onClick={() => {
                setIsMobileMenuOpen(false);
                if (window.confirm('Log out of administrative session and return to storefront?')) {
                  onLogout();
                }
              }}
              className="w-full flex items-center space-x-2.5 px-3 py-2 rounded-lg text-rose-300 hover:text-rose-200 hover:bg-rose-950/40 text-xs font-medium transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              <span>Log Out</span>
            </button>
          )}
        </div>
      </div>

      {/* ===================================================================== */}
      {/* 1B. DESKTOP MINIMAL STORE SIDEBAR */}
      {/* ===================================================================== */}
      <aside className={`hidden md:flex bg-[#1F1D1B] text-[#E7E0DA] flex-col justify-between shrink-0 transition-all duration-200 z-30 select-none border-r border-[#2D2926] ${
        isSidebarCollapsed ? 'w-16' : 'w-60'
      }`}>
        <div>
          {/* Brand & Portal Header */}
          <div className="h-14 px-4 border-b border-[#2D2926] flex items-center justify-between">
            {!isSidebarCollapsed ? (
              <div className="flex items-center space-x-2 py-1">
                <img
                  src={getOptimizedImageUrl('/images/Rass by Ridhima Wordmark.png')}
                  alt="Rass by Riddhima"
                  className="h-6 w-auto object-contain brightness-0 invert opacity-95 select-none"
                  loading="eager"
                  {...({ fetchpriority: "high" } as any)}
                  decoding="async"
                />
              </div>
            ) : (
              <div className="w-full flex justify-center py-1">
                <Sparkles className="w-4 h-4 text-[#C5A880]" />
              </div>
            )}
            <button
              onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
              className="p-1 rounded text-stone-500 hover:text-[#FAF8F5] transition-colors cursor-pointer"
              title="Toggle sidebar"
            >
              <Sliders className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Navigation Items */}
          <nav className="p-2 space-y-1 text-xs">
            {[
              { id: 'overview', label: 'Overview', icon: DollarSign },
              { id: 'orders', label: 'Orders', icon: ShoppingCart, badge: orders.length > 0 ? `${orders.length}` : undefined },
              { id: 'products', label: 'Products & Stock', icon: Package, badge: stockValuation.lowStockSKUs > 0 ? `${stockValuation.lowStockSKUs} low` : undefined },
              { id: 'performance', label: 'Best Sellers', icon: TrendingUp },
              { id: 'coupons', label: 'Coupons', icon: Tag },
              { id: 'ledger', label: 'Order Ledger', icon: FileSpreadsheet },
              { id: 'home_media', label: 'Home Media', icon: ImageIcon },
            ].map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id as AdminNavTab)}
                  className={`w-full flex items-center ${isSidebarCollapsed ? 'justify-center px-2' : 'justify-between px-3'} py-2 rounded-md transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[#2B2724] text-[#FAF8F5] font-medium border-l-2 border-[#B49A6C]'
                      : 'text-stone-500 hover:bg-[#272320] hover:text-[#FAF8F5]'
                  }`}
                  title={item.label}
                >
                  <div className="flex items-center space-x-2.5">
                    <Icon className={`w-4 h-4 ${isActive ? 'text-[#C5A880]' : 'text-stone-400'}`} />
                    {!isSidebarCollapsed && <span>{item.label}</span>}
                  </div>
                  {!isSidebarCollapsed && item.badge && (
                    <span className="px-1.5 py-0.5 text-[10px] rounded bg-[#2D2825] text-[#D8CFBC] border border-[#3D3733] font-medium">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Sidebar Footer */}
        <div className="p-2.5 border-t border-[#2D2926]">
          <button
            onClick={onBackToStore}
            className={`w-full flex items-center ${isSidebarCollapsed ? 'justify-center px-1' : 'space-x-2 px-3'} py-1.5 rounded-md text-[#C2BCB6] hover:text-[#FAF8F5] hover:bg-[#2B2724] text-xs transition-colors cursor-pointer`}
          >
            <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
            {!isSidebarCollapsed && <span>Back to Store</span>}
          </button>
        </div>
      </aside>

      {/* ===================================================================== */}
      {/* 2. MAIN ADMIN CONTENT CONTAINER */}
      {/* ===================================================================== */}
      <div className="flex-1 flex flex-col overflow-hidden relative">
        
        {/* Minimal Clean Top Toolbar */}
        <header className={`h-16 px-4 sm:px-6 flex items-center justify-between shrink-0 z-20 backdrop-blur-md border-b transition-colors duration-200 ${
          isDark ? 'bg-[#100F0E]/95 border-white/[0.08]' : 'bg-white/95 border-[#E8E2D9]'
        }`}>
          <div className="flex items-center space-x-2.5 sm:space-x-3 min-w-0 flex-1 mr-2">
            {/* Mobile Hamburger Toggle */}
            <button
              onClick={() => setIsMobileMenuOpen(true)}
              className={`md:hidden p-2 -ml-1.5 rounded-xl cursor-pointer transition-colors shrink-0 ${
                isDark ? 'text-stone-100 hover:bg-white/[0.06]' : 'text-[#181615] hover:bg-[#F5F2EC]'
              }`}
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="flex items-center space-x-2.5 min-w-0">
              <h2 className={`text-base sm:text-lg font-sans font-semibold capitalize tracking-tight truncate ${
                isDark ? 'text-white' : 'text-[#141210]'
              }`}>
                {activeTab === 'performance' ? 'Best Sellers' : activeTab === 'home_media' ? 'Home Media Manager' : activeTab === 'products' ? 'Products & Stock' : activeTab.replace('_', ' ')}
              </h2>
              <button
                type="button"
                onClick={() => {
                  if (realtimeStatus === 'error') {
                    reconnectRealtime();
                    refreshAllData(true, true);
                  } else {
                    setIsDiagnosticsOpen(true);
                  }
                }}
                title={
                  realtimeStatus === 'connected'
                    ? 'Live & DB Online — Click for Diagnostics'
                    : realtimeStatus === 'error'
                      ? 'Realtime disconnected — Click to reconnect'
                      : 'Connecting to live sync...'
                }
                aria-label="Live sync status"
                className="p-1 rounded-full hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0"
              >
                <span
                  className={`block w-2 h-2 rounded-full ${
                    realtimeStatus === 'connected'
                      ? 'bg-emerald-500'
                      : realtimeStatus === 'error'
                        ? 'bg-amber-500 animate-pulse'
                        : 'bg-stone-400 animate-pulse'
                  }`}
                />
              </button>
            </div>
          </div>

          <div className="flex items-center space-x-2 shrink-0">
            {/* Live Refresh Button (fixed width label so navbar never jumps) */}
            <button
              type="button"
              onClick={() => refreshAllData(true, true)}
              className={`inline-flex items-center space-x-1.5 px-3 py-2 rounded-xl border text-xs font-semibold whitespace-nowrap cursor-pointer transition-all shadow-2xs active:scale-95 ${
                isDark
                  ? 'border-white/[0.1] bg-white/[0.06] hover:bg-white/[0.12] text-stone-200'
                  : 'border-[#E8E2D9] bg-white hover:bg-[#F8F6F2] text-[#1E1B18]'
              }`}
              title="Refresh live cloud data"
              aria-label="Refresh live store data"
            >
              <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${isSyncingCloud ? 'animate-spin text-[#C5A880]' : isDark ? 'text-[#C5A880]' : 'text-[#8E6D87]'}`} />
              <span className="hidden sm:inline font-sans">Refresh</span>
            </button>

            {/* Light / Dark Mode Toggle */}
            <button
              type="button"
              onClick={toggleAdminTheme}
              className={`inline-flex items-center space-x-1.5 px-3 py-2 rounded-xl border text-xs font-semibold whitespace-nowrap cursor-pointer transition-all shadow-2xs ${
                isDark
                  ? 'border-white/[0.1] bg-white/[0.06] hover:bg-white/[0.12] text-stone-200'
                  : 'border-[#E8E2D9] bg-white hover:bg-[#F8F6F2] text-[#1E1B18]'
              }`}
              title={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
              aria-label="Toggle admin color theme"
            >
              {isDark ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-[#C5A880] shrink-0" />
                  <span className="hidden md:inline">Light Mode</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-[#8E6D87] shrink-0" />
                  <span className="hidden md:inline">Dark Mode</span>
                </>
              )}
            </button>

            {(activeTab === 'orders' || activeTab === 'overview') && (
              <button
                onClick={() => {
                  setManualOrderForm(prev => ({ ...prev, productId: products[0]?.id || '' }));
                  setIsManualOrderModalOpen(true);
                }}
                className={`inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer transition-all shadow-sm ${
                  isDark
                    ? 'bg-gradient-to-r from-[#C5A880] to-[#B8986C] text-[#0C0B0A] hover:brightness-110'
                    : 'bg-[#181615] hover:bg-[#8E6D87] text-white'
                }`}
              >
                <Plus className={`w-3.5 h-3.5 stroke-[2.5] shrink-0 ${isDark ? 'text-[#0C0B0A]' : 'text-[#C5A880]'}`} />
                <span className="hidden sm:inline">Create Order</span>
                <span className="sm:hidden text-xs">Order</span>
              </button>
            )}

            {activeTab === 'products' && (
              <button
                onClick={() => {
                  setEditingProductId(null);
                  setNewProductForm(getInitialProductForm());
                  setIsNewProductModalOpen(true);
                }}
                className={`inline-flex items-center space-x-1 sm:space-x-1.5 px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer transition-all shadow-sm ${
                  isDark
                    ? 'bg-gradient-to-r from-[#C5A880] to-[#B8986C] text-[#0C0B0A] hover:brightness-110'
                    : 'bg-[#181615] hover:bg-[#8E6D87] text-white'
                }`}
              >
                <Plus className={`w-3.5 h-3.5 stroke-[2.5] shrink-0 ${isDark ? 'text-[#0C0B0A]' : 'text-[#C5A880]'}`} />
                <span className="hidden sm:inline">Add Product</span>
                <span className="sm:hidden text-xs">Add</span>
              </button>
            )}

            {activeTab === 'coupons' && (
              <button
                onClick={() => setIsNewCouponModalOpen(true)}
                className={`inline-flex items-center space-x-1 sm:space-x-1.5 px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer transition-all shadow-sm ${
                  isDark
                    ? 'bg-gradient-to-r from-[#C5A880] to-[#B8986C] text-[#0C0B0A] hover:brightness-110'
                    : 'bg-[#181615] hover:bg-[#8E6D87] text-white'
                }`}
              >
                <Plus className={`w-3.5 h-3.5 stroke-[2.5] shrink-0 ${isDark ? 'text-[#0C0B0A]' : 'text-[#C5A880]'}`} />
                <span className="hidden sm:inline">Create Coupon</span>
                <span className="sm:hidden text-xs">New</span>
              </button>
            )}

            {/* Log Out Button (Desktop/Tablet; on Mobile available in Drawer) */}
            {onLogout && (
              <button
                onClick={() => {
                  if (window.confirm('Log out of administrative session and return to storefront?')) {
                    onLogout();
                  }
                }}
                className={`hidden sm:inline-flex items-center space-x-1.5 px-3 py-2 rounded-xl border text-xs font-medium whitespace-nowrap cursor-pointer transition-colors shadow-2xs ${
                  isDark
                    ? 'border-white/[0.1] bg-white/[0.05] hover:bg-rose-950/50 hover:border-rose-800/50 text-stone-300 hover:text-rose-300'
                    : 'border-[#E8E2D9] bg-white hover:bg-rose-50 hover:border-rose-200 text-[#44403C] hover:text-rose-700'
                }`}
                title="Log Out"
                aria-label="Log Out"
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden lg:inline">Log Out</span>
              </button>
            )}
          </div>
        </header>

        {/* Scrollable Content Body (With safe bottom spacing for mobile navigation dock) */}
        <main className="flex-1 overflow-y-auto p-3.5 sm:p-5 md:p-6 pb-24 md:pb-6 space-y-5 sm:space-y-6">

          {/* ----------------------------------------------------------------- */}
          {/* ----------------------------------------------------------------- */}
          {/* ----------------------------------------------------------------- */}
          {/* TAB: OVERVIEW — RASS STORE EXECUTIVE OPERATIONS PORTAL */}
          {/* ----------------------------------------------------------------- */}
          {activeTab === 'overview' && metrics && (() => {
            const hour = new Date().getHours();
            const greeting = hour < 12 ? 'Good Morning' : hour < 17 ? 'Good Afternoon' : 'Good Evening';
            const capturedBase = metrics.paidRevenueTotal + metrics.pendingPayments;
            const captureRatioPct = capturedBase > 0 ? Math.round((metrics.paidRevenueTotal / capturedBase) * 100) : 100;
            const healthyStockPct = products.length > 0
              ? Math.max(0, Math.round(((products.length - stockValuation.lowStockSKUs) / products.length) * 100))
              : 100;

            return (
            <div className="space-y-5 sm:space-y-6">

              {/* 1. Atelier Editorial Hero Command Card */}
              <div className={`relative overflow-hidden rounded-2xl border p-5 sm:p-6 transition-colors ${
                isDark
                  ? 'bg-gradient-to-br from-[#191613] via-[#141312] to-[#1A1519] border-[#C5A880]/20 shadow-[0_12px_36px_-18px_rgba(197,168,128,0.28)]'
                  : 'bg-gradient-to-br from-[#FFFDF9] via-white to-[#F7F0F6] border-[#E5DACB] shadow-subtle'
              }`}>
                <div
                  className="pointer-events-none absolute -top-20 -right-16 w-72 h-72 rounded-full blur-3xl opacity-25"
                  style={{ background: isDark ? 'radial-gradient(circle, rgba(197,168,128,0.35), transparent 70%)' : 'radial-gradient(circle, rgba(167,131,162,0.25), transparent 70%)' }}
                  aria-hidden="true"
                />
                <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex items-center flex-wrap gap-2">
                      <span className={`inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.22em] ${
                        isDark ? 'text-[#C5A880]' : 'text-[#8E6D87]'
                      }`}>
                        <Sparkles className="w-3 h-3" />
                        <span>Atelier Executive Overview</span>
                      </span>
                      <span className={`text-[10px] font-mono ${isDark ? 'text-stone-500' : 'text-[#8C827A]'}`}>
                        • {new Date().toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
                      </span>
                    </div>

                    <h2 className={`font-editorial text-2xl sm:text-[32px] leading-tight font-normal tracking-tight ${
                      isDark ? 'text-[#FAF8F5]' : 'text-[#1E1B18]'
                    }`}>
                      {greeting}{currentUser?.name ? `, ${currentUser.name.split(' ')[0]}` : ', Atelier'}
                    </h2>

                    <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setActiveTab('products')}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border transition-colors cursor-pointer ${
                          isDark
                            ? 'bg-white/[0.04] border-white/[0.08] text-stone-200 hover:border-[#C5A880]/40'
                            : 'bg-white/90 border-[#E8E2D9] text-[#44403C] hover:border-[#8E6D87]/50'
                        }`}
                      >
                        <Package className="w-3 h-3 text-[#C5A880]" />
                        <span className="font-semibold">{products.length}</span>
                        <span className={isDark ? 'text-stone-400' : 'text-[#78716C]'}>Published Designs</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setActiveTab('orders')}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border transition-colors cursor-pointer ${
                          isDark
                            ? 'bg-white/[0.04] border-white/[0.08] text-stone-200 hover:border-[#C5A880]/40'
                            : 'bg-white/90 border-[#E8E2D9] text-[#44403C] hover:border-[#8E6D87]/50'
                        }`}
                      >
                        <CheckCircle className="w-3 h-3 text-emerald-400" />
                        <span className="font-semibold">{overviewAnalytics.capturedCount}</span>
                        <span className={isDark ? 'text-stone-400' : 'text-[#78716C]'}>Paid Orders</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setActiveTab('coupons')}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border transition-colors cursor-pointer ${
                          isDark
                            ? 'bg-white/[0.04] border-white/[0.08] text-stone-200 hover:border-[#C5A880]/40'
                            : 'bg-white/90 border-[#E8E2D9] text-[#44403C] hover:border-[#8E6D87]/50'
                        }`}
                      >
                        <Tag className="w-3 h-3 text-[#C4A5C2]" />
                        <span className="font-semibold">{overviewAnalytics.activeCouponsCount}</span>
                        <span className={isDark ? 'text-stone-400' : 'text-[#78716C]'}>Active Coupons</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setActiveTab('ledger')}
                      className={`px-3.5 py-2.5 rounded-xl border text-xs font-semibold cursor-pointer transition-all flex items-center space-x-1.5 ${
                        isDark
                          ? 'border-white/[0.1] bg-white/[0.04] hover:bg-white/[0.08] text-stone-200'
                          : 'border-[#E5DACB] bg-white hover:bg-[#FAF6F1] text-[#1E1B18]'
                      }`}
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 text-[#C5A880]" />
                      <span>Order Ledger</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setEditingProductId(null);
                        setNewProductForm(getInitialProductForm());
                        setIsNewProductModalOpen(true);
                      }}
                      className={`px-4 py-2.5 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer transition-all shadow-sm active:scale-95 flex items-center space-x-1.5 ${
                        isDark
                          ? 'bg-gradient-to-r from-[#C5A880] to-[#B49464] text-[#0C0B0A] hover:brightness-110 font-bold shadow-[0_6px_18px_-6px_rgba(197,168,128,0.45)]'
                          : 'bg-[#181615] hover:bg-[#8E6D87] text-white'
                      }`}
                    >
                      <Plus className={`w-3.5 h-3.5 stroke-[2.5] ${isDark ? 'text-[#0C0B0A]' : 'text-[#C5A880]'}`} />
                      <span>Add Product</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* 2. Four Elevated KPI Bento Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">

                {/* KPI 1: Today's Net Sales */}
                <div className={`group relative overflow-hidden p-5 rounded-2xl border transition-all duration-300 flex flex-col justify-between space-y-4 ${
                  isDark
                    ? 'bg-gradient-to-b from-[#171513] to-[#121110] border-white/[0.08] hover:border-[#C5A880]/40'
                    : 'bg-white border-[#E8E2D9] hover:border-[#C5A880] shadow-xs'
                }`}>
                  <div className="flex items-center justify-between">
                    <span className={`text-[10.5px] uppercase font-bold tracking-[0.14em] ${isDark ? 'text-stone-400' : 'text-[#78716C]'}`}>
                      Today's Sales
                    </span>
                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center border transition-transform duration-300 group-hover:scale-105 ${
                      isDark
                        ? 'bg-[#C5A880]/10 border-[#C5A880]/25 text-[#C5A880]'
                        : 'bg-[#FAF5EB] border-[#E8D8BE] text-[#9A6F26]'
                    }`}>
                      <DollarSign className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <div className={`text-2xl sm:text-[28px] font-semibold tabular-nums tracking-tight ${
                      isDark ? 'text-white' : 'text-[#1E1B18]'
                    }`}>
                      ₹{metrics.netSalesToday.toLocaleString('en-IN')}
                    </div>
                    <div className="flex items-center justify-between text-[11px]">
                      <span className={isDark ? 'text-stone-400' : 'text-[#78716C]'}>
                        Gross: ₹{metrics.grossSalesToday.toLocaleString('en-IN')}
                      </span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${
                        metrics.netSalesToday > 0
                          ? isDark ? 'bg-emerald-950/60 text-emerald-300' : 'bg-emerald-50 text-emerald-700'
                          : isDark ? 'bg-white/[0.05] text-stone-400' : 'bg-[#F5F2EC] text-[#78716C]'
                      }`}>
                        {metrics.netSalesToday > 0 ? 'Active today' : 'Awaiting'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* KPI 2: Total Captured Revenue + Capture Ratio Bar */}
                <div className={`group relative overflow-hidden p-5 rounded-2xl border transition-all duration-300 flex flex-col justify-between space-y-4 ${
                  isDark
                    ? 'bg-gradient-to-b from-[#171513] to-[#121110] border-white/[0.08] hover:border-emerald-500/35'
                    : 'bg-white border-[#E8E2D9] hover:border-emerald-400 shadow-xs'
                }`}>
                  <div className="flex items-center justify-between">
                    <span className={`text-[10.5px] uppercase font-bold tracking-[0.14em] ${isDark ? 'text-stone-400' : 'text-[#78716C]'}`}>
                      Captured Revenue
                    </span>
                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center border transition-transform duration-300 group-hover:scale-105 ${
                      isDark
                        ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-400'
                        : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                    }`}>
                      <ShieldCheck className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <div className={`text-2xl sm:text-[28px] font-semibold tabular-nums tracking-tight ${
                      isDark ? 'text-white' : 'text-[#1E1B18]'
                    }`}>
                      ₹{metrics.paidRevenueTotal.toLocaleString('en-IN')}
                    </div>
                    <div className="space-y-1">
                      <div className={`h-1.5 w-full rounded-full overflow-hidden ${isDark ? 'bg-white/[0.07]' : 'bg-[#EFECE6]'}`}>
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#C5A880] to-emerald-400 transition-all duration-500"
                          style={{ width: `${Math.min(100, captureRatioPct)}%` }}
                        />
                      </div>
                      <div className={`flex items-center justify-between text-[10.5px] ${isDark ? 'text-stone-400' : 'text-[#78716C]'}`}>
                        <span>{captureRatioPct}% settled</span>
                        <span>Pending: ₹{metrics.pendingPayments.toLocaleString('en-IN')}</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* KPI 3: Total Orders & AOV */}
                <div className={`group relative overflow-hidden p-5 rounded-2xl border transition-all duration-300 flex flex-col justify-between space-y-4 ${
                  isDark
                    ? 'bg-gradient-to-b from-[#171513] to-[#121110] border-white/[0.08] hover:border-[#8E6D87]/50'
                    : 'bg-white border-[#E8E2D9] hover:border-[#8E6D87] shadow-xs'
                }`}>
                  <div className="flex items-center justify-between">
                    <span className={`text-[10.5px] uppercase font-bold tracking-[0.14em] ${isDark ? 'text-stone-400' : 'text-[#78716C]'}`}>
                      Orders Volume
                    </span>
                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center border transition-transform duration-300 group-hover:scale-105 ${
                      isDark
                        ? 'bg-[#8E6D87]/15 border-[#8E6D87]/35 text-[#D8B4D4]'
                        : 'bg-[#F6EEF5] border-[#E2D1E0] text-[#7A5174]'
                    }`}>
                      <ShoppingCart className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-baseline space-x-2">
                      <span className={`text-2xl sm:text-[28px] font-semibold tabular-nums tracking-tight ${
                        isDark ? 'text-white' : 'text-[#1E1B18]'
                      }`}>
                        {metrics.totalOrdersCount}
                      </span>
                      <span className={`text-xs ${isDark ? 'text-stone-400' : 'text-[#78716C]'}`}>
                        • Avg ₹{metrics.averageOrderValue.toLocaleString('en-IN')}
                      </span>
                    </div>
                    <div className={`flex items-center justify-between text-[11px] ${isDark ? 'text-stone-400' : 'text-[#78716C]'}`}>
                      <span>{overviewAnalytics.processingCount} packing</span>
                      <span className="text-[#C5A880] font-medium">{overviewAnalytics.deliveredCount} delivered</span>
                    </div>
                  </div>
                </div>

                {/* KPI 4: Ready Stock & Valuation */}
                <div className={`group relative overflow-hidden p-5 rounded-2xl border transition-all duration-300 flex flex-col justify-between space-y-4 ${
                  isDark
                    ? 'bg-gradient-to-b from-[#171513] to-[#121110] border-white/[0.08] hover:border-[#C5A880]/40'
                    : 'bg-white border-[#E8E2D9] hover:border-[#C5A880] shadow-xs'
                }`}>
                  <div className="flex items-center justify-between">
                    <span className={`text-[10.5px] uppercase font-bold tracking-[0.14em] ${isDark ? 'text-stone-400' : 'text-[#78716C]'}`}>
                      Inventory Health
                    </span>
                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center border transition-transform duration-300 group-hover:scale-105 ${
                      stockValuation.lowStockSKUs > 0
                        ? isDark ? 'bg-rose-500/10 border-rose-500/25 text-rose-300' : 'bg-rose-50 border-rose-200 text-rose-700'
                        : isDark ? 'bg-white/[0.05] border-white/[0.1] text-[#C5A880]' : 'bg-[#FAF6F1] border-[#ECE0D0] text-[#8E6D87]'
                    }`}>
                      <Package className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <div className="flex items-baseline space-x-1.5">
                      <span className={`text-2xl sm:text-[28px] font-semibold tabular-nums tracking-tight ${
                        isDark ? 'text-white' : 'text-[#1E1B18]'
                      }`}>
                        {stockValuation.totalUnits}
                      </span>
                      <span className={`text-xs ${isDark ? 'text-stone-400' : 'text-[#78716C]'}`}>
                        pcs • ₹{stockValuation.retailValuation.toLocaleString('en-IN')}
                      </span>
                    </div>
                    <div className="space-y-1">
                      <div className={`h-1.5 w-full rounded-full overflow-hidden ${isDark ? 'bg-white/[0.07]' : 'bg-[#EFECE6]'}`}>
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            stockValuation.lowStockSKUs > 0 ? 'bg-gradient-to-r from-amber-400 to-rose-400' : 'bg-emerald-400'
                          }`}
                          style={{ width: `${healthyStockPct}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[10.5px]">
                        <span className={isDark ? 'text-stone-400' : 'text-[#78716C]'}>{healthyStockPct}% well-stocked</span>
                        {stockValuation.lowStockSKUs > 0 ? (
                          <span className="text-rose-400 font-semibold">{stockValuation.lowStockSKUs} low alerts</span>
                        ) : (
                          <span className="text-emerald-400 font-semibold">All healthy</span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

              </div>

              {/* 3. Atelier Fulfillment & Inventory Attention Strip */}
              {(overviewAnalytics.processingCount > 0 || stockValuation.lowStockSKUs > 0) && (
                <div className={`p-4 sm:px-5 sm:py-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs transition-colors ${
                  isDark
                    ? 'bg-gradient-to-r from-[#1A1612] via-[#151311] to-[#1A1315] border-[#C5A880]/25 text-stone-200'
                    : 'bg-gradient-to-r from-[#FFF9F1] via-white to-[#FDF3F4] border-[#E6D6BE] text-[#1E1B18] shadow-2xs'
                }`}>
                  <div className="flex items-start sm:items-center space-x-3.5">
                    <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                      isDark ? 'bg-[#C5A880]/10 border-[#C5A880]/25 text-[#C5A880]' : 'bg-[#FAF3E8] border-[#E7D5B8] text-[#9A6F26]'
                    }`}>
                      <AlertTriangle className="w-4 h-4" />
                    </div>
                    <div className="space-y-1.5">
                      <span className={`font-semibold text-xs tracking-wide block ${isDark ? 'text-white' : 'text-[#1E1B18]'}`}>
                        Action Required Today
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        {overviewAnalytics.processingCount > 0 && (
                          <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${
                            isDark
                              ? 'bg-[#C5A880]/10 border-[#C5A880]/25 text-[#E7C697]'
                              : 'bg-[#FAF4E8] border-[#E6D5B8] text-[#7D5718]'
                          }`}>
                            <span className="w-1.5 h-1.5 rounded-full bg-[#C5A880]" />
                            <strong>{overviewAnalytics.processingCount}</strong> orders awaiting dispatch
                          </span>
                        )}
                        {stockValuation.lowStockSKUs > 0 && (
                          <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${
                            isDark
                              ? 'bg-rose-950/40 border-rose-800/40 text-rose-300'
                              : 'bg-rose-50 border-rose-200 text-rose-800'
                          }`}>
                            <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
                            <strong>{stockValuation.lowStockSKUs}</strong> pieces below restock threshold
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {overviewAnalytics.processingCount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('orders');
                          setOrderStatusFilter('Processing');
                        }}
                        className={`px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer transition-all shadow-xs ${
                          isDark
                            ? 'bg-[#C5A880] text-[#0C0B0A] hover:bg-[#D4BC96]'
                            : 'bg-[#181615] text-white hover:bg-[#8E6D87]'
                        }`}
                      >
                        Pack Orders →
                      </button>
                    )}
                    {stockValuation.lowStockSKUs > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('products');
                          setProductSortBy('stock_asc');
                        }}
                        className={`px-4 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition-all ${
                          isDark
                            ? 'border-white/[0.12] bg-white/[0.04] hover:bg-white/[0.09] text-stone-200'
                            : 'border-[#E5DACB] bg-white hover:bg-[#FAF6F1] text-[#141210]'
                        }`}
                      >
                        Review Low Stock →
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* 4. Analytics Rhythm: 7-Day Revenue Pulse + Top Collections Mix */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                {/* 7-Day Revenue Chart */}
                <div className={`lg:col-span-2 rounded-2xl border p-5 sm:p-6 flex flex-col justify-between space-y-5 transition-colors ${
                  isDark ? 'bg-[#141312] border-white/[0.08]' : 'bg-white border-[#E8E2D9] shadow-2xs'
                }`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className={`text-[10px] font-semibold uppercase tracking-[0.18em] block ${isDark ? 'text-[#C5A880]' : 'text-[#8E6D87]'}`}>
                        Revenue Pulse • Last 7 Days
                      </span>
                      <h3 className={`font-editorial text-xl sm:text-2xl font-normal mt-0.5 ${isDark ? 'text-white' : 'text-[#1E1B18]'}`}>
                        ₹{overviewAnalytics.sevenDayTotal.toLocaleString('en-IN')}{' '}
                        <span className={`font-sans text-xs ${isDark ? 'text-stone-400' : 'text-[#78716C]'}`}>captured</span>
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('ledger')}
                      className={`text-xs font-semibold hover:underline cursor-pointer ${isDark ? 'text-[#C5A880]' : 'text-[#8E6D87]'}`}
                    >
                      Revenue Ledger →
                    </button>
                  </div>

                  {/* Clean Architectural 7-Day Bar Chart */}
                  <div className="grid grid-cols-7 gap-2.5 sm:gap-3.5 items-end h-36 pt-4">
                    {overviewAnalytics.days.map((day) => {
                      const heightPct = day.revenue > 0
                        ? Math.max(12, Math.round((day.revenue / overviewAnalytics.maxDayRevenue) * 100))
                        : 6;
                      return (
                        <div key={day.key} className="group/bar flex flex-col items-center h-full justify-end space-y-2 relative">
                          <div className={`pointer-events-none opacity-0 group-hover/bar:opacity-100 transition-opacity absolute -top-7 left-1/2 -translate-x-1/2 px-2 py-1 rounded-md text-[10px] font-mono whitespace-nowrap z-10 shadow-md ${
                            isDark ? 'bg-[#262320] text-[#FAF8F5] border border-white/[0.12]' : 'bg-[#1E1B18] text-white'
                          }`}>
                            ₹{day.revenue.toLocaleString('en-IN')} ({day.count})
                          </div>
                          <div className={`w-full max-w-[40px] flex-1 flex items-end rounded-lg overflow-hidden ${
                            isDark ? 'bg-white/[0.03]' : 'bg-[#F6F2EB]'
                          }`}>
                            <div
                              className={`w-full rounded-lg transition-all duration-500 ${
                                day.revenue === 0
                                  ? isDark ? 'bg-white/[0.07]' : 'bg-[#E5DEC9]'
                                  : day.isToday
                                    ? 'bg-gradient-to-t from-[#B49464] via-[#C5A880] to-[#E6CFA8] shadow-[0_0_14px_rgba(197,168,128,0.35)]'
                                    : 'bg-gradient-to-t from-[#6F536C] via-[#8E6D87] to-[#C5A880] opacity-85 group-hover/bar:opacity-100'
                              }`}
                              style={{ height: `${heightPct}%` }}
                            />
                          </div>
                          <div className="text-center leading-tight">
                            <span className={`block text-[10.5px] font-semibold ${
                              day.isToday
                                ? isDark ? 'text-[#C5A880]' : 'text-[#8E6D87]'
                                : isDark ? 'text-stone-400' : 'text-[#78716C]'
                            }`}>
                              {day.label}
                            </span>
                            <span className={`hidden sm:block text-[9.5px] font-mono ${isDark ? 'text-stone-500' : 'text-[#9A928B]'}`}>
                              {day.fullDate}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Collection Revenue Share */}
                <div className={`rounded-2xl border p-5 sm:p-6 flex flex-col justify-between space-y-4 transition-colors ${
                  isDark ? 'bg-[#141312] border-white/[0.08]' : 'bg-white border-[#E8E2D9] shadow-2xs'
                }`}>
                  <div className="flex items-center justify-between">
                    <div>
                      <span className={`text-[10px] font-semibold uppercase tracking-[0.18em] block ${isDark ? 'text-[#C5A880]' : 'text-[#8E6D87]'}`}>
                        Collection Mix
                      </span>
                      <h3 className={`font-editorial text-xl font-normal mt-0.5 ${isDark ? 'text-white' : 'text-[#1E1B18]'}`}>
                        Top Categories
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('performance')}
                      className={`text-xs font-semibold hover:underline cursor-pointer ${isDark ? 'text-[#C5A880]' : 'text-[#8E6D87]'}`}
                    >
                      Details →
                    </button>
                  </div>

                  {overviewAnalytics.topCategories.length === 0 ? (
                    <div className={`py-8 text-center text-xs ${isDark ? 'text-stone-500' : 'text-[#8C827A]'}`}>
                      Category share appears once orders are captured.
                    </div>
                  ) : (
                    <div className="space-y-3.5">
                      {overviewAnalytics.topCategories.map((cat) => (
                        <div key={cat.category} className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className={`font-medium ${isDark ? 'text-stone-200' : 'text-[#1E1B18]'}`}>
                              {cat.label}
                            </span>
                            <div className="flex items-center space-x-2 font-mono text-[11px]">
                              <span className={isDark ? 'text-stone-400' : 'text-[#78716C]'}>
                                ₹{cat.netRevenue.toLocaleString('en-IN')}
                              </span>
                              <span className={`font-bold ${isDark ? 'text-[#C5A880]' : 'text-[#8E6D87]'}`}>
                                {cat.percentage}%
                              </span>
                            </div>
                          </div>
                          <div className={`h-1.5 w-full rounded-full overflow-hidden ${isDark ? 'bg-white/[0.06]' : 'bg-[#F1EDE7]'}`}>
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-[#8E6D87] to-[#C5A880]"
                              style={{ width: `${Math.max(8, cat.percentage)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* 5. Bottom Executive Split: Illustrated Recent Orders (Left) + Stock Radar & Top Sellers Podium (Right) */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 sm:gap-6">

                {/* LEFT COLUMN (2 Cols): Recent Customer Orders with Jewellery Thumbnails */}
                <div className={`lg:col-span-2 rounded-2xl border p-5 sm:p-6 flex flex-col justify-between space-y-4 transition-colors ${
                  isDark ? 'bg-[#141312] border-white/[0.08]' : 'bg-white border-[#E8E2D9] shadow-2xs'
                }`}>
                  <div>
                    <div className={`flex items-center justify-between pb-3.5 border-b ${isDark ? 'border-white/[0.06]' : 'border-[#F2ECE5]'}`}>
                      <div>
                        <h3 className={`font-semibold text-xs uppercase tracking-[0.16em] ${isDark ? 'text-stone-100' : 'text-[#1E1B18]'}`}>
                          Recent Customer Orders
                        </h3>
                        <p className={`text-[11px] mt-0.5 ${isDark ? 'text-stone-400' : 'text-[#78716C]'}`}>
                          Click any order to inspect invoice, payment, or tracking
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab('orders')}
                        className="text-xs font-semibold text-[#C5A880] hover:underline cursor-pointer shrink-0"
                      >
                        View All ({orders.length}) →
                      </button>
                    </div>

                    <div className={`divide-y text-xs mt-1 ${isDark ? 'divide-white/[0.06]' : 'divide-[#F2ECE5]'}`}>
                      {orders.slice(0, 5).map((o) => {
                        const snapshots = o.itemSnapshots && o.itemSnapshots.length > 0 ? o.itemSnapshots : [];
                        const safeItems = Array.isArray(o.items) ? o.items : [];
                        const pieceCount = snapshots.length > 0
                          ? snapshots.reduce((acc, s) => acc + (s.quantity || 1), 0)
                          : safeItems.reduce((acc, i) => acc + (i?.quantity || 1), 0);
                        const pieceTitles = snapshots.length > 0
                          ? snapshots.map(s => s.productTitle).filter(Boolean).join(', ')
                          : safeItems.map(i => i?.product?.name).filter(Boolean).join(', ');
                        const firstProdId = snapshots[0]?.productId || safeItems[0]?.product?.id;
                        const matchedProd = firstProdId ? products.find((pr) => pr.id === firstProdId) : undefined;
                        const thumbUrl =
                          snapshots[0]?.imageUrl ||
                          safeItems[0]?.product?.cleanImage ||
                          safeItems[0]?.product?.image ||
                          matchedProd?.cleanImage ||
                          matchedProd?.image ||
                          '/images/cat_necklaces.png';

                        return (
                          <div
                            key={o.id}
                            onClick={() => {
                              setActiveTab('orders');
                              setOrderSearch(o.id);
                            }}
                            className={`py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-2.5 -mx-2.5 rounded-xl transition-all cursor-pointer group ${
                              isDark ? 'hover:bg-[#1B1917]' : 'hover:bg-[#FAF7F2]'
                            }`}
                          >
                            <div className="flex items-center space-x-3.5 min-w-0">
                              <div className={`w-11 h-11 rounded-xl overflow-hidden shrink-0 border ${
                                isDark ? 'border-white/[0.1] bg-[#1D1B19]' : 'border-[#E8E2D9] bg-[#FAF8F5]'
                              }`}>
                                <img
                                  src={getOptimizedImageUrl(thumbUrl)}
                                  alt={pieceTitles || o.id}
                                  loading="lazy"
                                  onError={(e) => handleImageError(e, thumbUrl)}
                                  className="w-full h-full object-cover"
                                />
                              </div>

                              <div className="space-y-0.5 min-w-0">
                                <div className="flex items-center space-x-2 flex-wrap">
                                  <span className={`font-semibold text-sm group-hover:text-[#C5A880] transition-colors ${isDark ? 'text-stone-100' : 'text-[#1E1B18]'}`}>
                                    {o.customerName}
                                  </span>
                                  <span className={`text-[11px] ${isDark ? 'text-stone-400' : 'text-[#78716C]'}`}>• {o.city}</span>
                                  {o.appliedCoupon && (
                                    <span className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono font-bold ${
                                      isDark ? 'bg-[#C5A880]/15 text-[#E7C697]' : 'bg-[#F3EEF3] text-[#7A4B75]'
                                    }`}>
                                      {o.appliedCoupon}
                                    </span>
                                  )}
                                </div>
                                <p className={`text-[11px] truncate max-w-md ${isDark ? 'text-stone-400' : 'text-[#78716C]'}`}>
                                  <span className="font-mono text-[10.5px] mr-1.5 opacity-80">{o.id}</span>
                                  • {pieceCount} piece{pieceCount !== 1 ? 's' : ''}{pieceTitles ? ` (${pieceTitles})` : ''} • {o.date}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center justify-between sm:justify-end space-x-2.5 shrink-0 pl-14 sm:pl-0">
                              <div className="text-right">
                                <span className={`font-bold text-sm font-mono block ${isDark ? 'text-stone-100' : 'text-[#1E1B18]'}`}>
                                  ₹{o.total.toLocaleString('en-IN')}
                                </span>
                                <span className={`text-[10px] font-medium ${
                                  o.paymentStatus === 'captured'
                                    ? 'text-emerald-400'
                                    : o.paymentStatus === 'failed'
                                      ? 'text-rose-400'
                                      : isDark ? 'text-amber-300' : 'text-amber-700'
                                }`}>
                                  {o.paymentStatus === 'captured' ? 'Paid' : o.paymentStatus === 'failed' ? 'Failed' : 'Pending'}
                                </span>
                              </div>
                              <span className={`px-2.5 py-1 rounded-lg text-[10px] font-semibold uppercase tracking-wide ${
                                o.status === 'Delivered' ? (isDark ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-800/40' : 'bg-emerald-50 text-emerald-800 border border-emerald-200') :
                                o.status === 'Shipped' ? (isDark ? 'bg-[#2A2229] text-[#C4A5C2] border border-[#443542]' : 'bg-[#F5F0F5] text-[#7D5878] border border-[#E5D7E5]') :
                                o.status === 'Cancelled' ? (isDark ? 'bg-rose-950/50 text-rose-300 border border-rose-800/40' : 'bg-[#FDF2F0] text-rose-700 border border-[#F8D4CF]') :
                                (isDark ? 'bg-[#1C1814] text-[#E0C086] border border-[#EFE3CF]/30' : 'bg-[#FAF5EB] text-[#9A6F26] border border-[#EFE3CF]')
                              }`}>
                                {o.status}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className={`pt-3 border-t ${isDark ? 'border-white/[0.06]' : 'border-[#F2ECE5]'}`}>
                    <button
                      type="button"
                      onClick={() => setActiveTab('orders')}
                      className={`w-full py-2.5 rounded-xl border text-xs font-semibold text-center cursor-pointer transition-all ${
                        isDark
                          ? 'border-white/[0.08] bg-[#1A1918] hover:bg-[#22201E] text-stone-100'
                          : 'border-[#E8E2D9] bg-[#FAF8F5] hover:bg-[#F2ECE5] text-[#1E1B18]'
                      }`}
                    >
                      Open Full Customer Orders Console ({orders.length} total) →
                    </button>
                  </div>
                </div>

                {/* RIGHT COLUMN (1 Col): Top 3 Low-Stock Radar + Top 3 Bestsellers */}
                <div className="space-y-5">
                  {overviewAnalytics.lowestStockProducts.length > 0 && (
                    <div className={`rounded-2xl border p-5 space-y-3 transition-colors ${
                      isDark ? 'bg-[#141312] border-white/[0.08]' : 'bg-white border-[#E8E2D9] shadow-2xs'
                    }`}>
                      <div className={`flex items-center justify-between pb-2.5 border-b ${
                        isDark ? 'border-white/[0.06]' : 'border-[#F2ECE5]'
                      }`}>
                        <span className={`text-xs font-semibold uppercase tracking-[0.14em] ${isDark ? 'text-white' : 'text-[#1E1B18]'}`}>
                          Critical Stock Radar
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTab('products');
                            setProductSortBy('stock_asc');
                          }}
                          className={`text-[11px] font-semibold hover:underline cursor-pointer ${
                            isDark ? 'text-[#C5A880]' : 'text-[#8E6D87]'
                          }`}
                        >
                          Manage →
                        </button>
                      </div>

                      <div className="space-y-2">
                        {overviewAnalytics.lowestStockProducts.map((piece) => {
                          const rem = piece.stockCount ?? 0;
                          return (
                            <div
                              key={piece.id}
                              onClick={() => {
                                setActiveTab('products');
                                setProductSearch(piece.name);
                              }}
                              className={`p-2.5 rounded-xl border flex items-center space-x-3 cursor-pointer transition-colors ${
                                isDark
                                  ? 'bg-white/[0.03] border-white/[0.06] hover:border-[#C5A880]/30'
                                  : 'bg-[#FAF8F5] border-[#E8E2D9] hover:border-[#8E6D87]/40'
                              }`}
                            >
                              <div className="w-10 h-10 rounded-lg overflow-hidden shrink-0 border border-white/[0.08]">
                                <img
                                  src={getOptimizedImageUrl(piece.cleanImage || piece.image)}
                                  alt={piece.name}
                                  onError={(e) => handleImageError(e, piece.cleanImage || piece.image)}
                                  className="w-full h-full object-cover"
                                />
                              </div>
                              <div className="flex-1 min-w-0">
                                <span className={`font-semibold text-xs block truncate ${isDark ? 'text-stone-100' : 'text-[#1E1B18]'}`}>
                                  {piece.name}
                                </span>
                                <span className={`text-[10.5px] block truncate ${isDark ? 'text-stone-400' : 'text-[#78716C]'}`}>
                                  {piece.categoryDisplay} • ₹{piece.price.toLocaleString('en-IN')}
                                </span>
                              </div>
                              <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold font-mono shrink-0 ${
                                rem <= 1
                                  ? isDark ? 'bg-rose-950/60 text-rose-300 border border-rose-800/40' : 'bg-rose-50 text-rose-800 border border-rose-200'
                                  : isDark ? 'bg-amber-950/60 text-amber-300 border border-amber-800/40' : 'bg-amber-50 text-amber-800 border border-amber-200'
                              }`}>
                                {rem === 0 ? 'Out' : `${rem} left`}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {performance && performance.length > 0 && (
                    <div className={`rounded-2xl border p-5 space-y-3 transition-colors ${
                      isDark ? 'bg-[#141312] border-white/[0.08]' : 'bg-white border-[#E8E2D9] shadow-2xs'
                    }`}>
                      <div className={`flex items-center justify-between gap-2 pb-2.5 border-b ${
                        isDark ? 'border-white/[0.06]' : 'border-[#F2ECE5]'
                      }`}>
                        <div className="flex items-center space-x-2 min-w-0">
                          <TrendingUp className="w-4 h-4 text-[#C5A880] shrink-0" />
                          <h3 className={`text-xs font-semibold uppercase tracking-[0.14em] truncate ${
                            isDark ? 'text-white' : 'text-[#1E1B18]'
                          }`}>
                            Top Bestsellers
                          </h3>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveTab('performance')}
                          className={`text-[11px] font-semibold hover:underline cursor-pointer shrink-0 ${
                            isDark ? 'text-[#C5A880]' : 'text-[#8E6D87]'
                          }`}
                        >
                          Rankings →
                        </button>
                      </div>

                      <div className="space-y-2">
                        {performance.slice(0, 3).map((item, idx) => (
                          <div
                            key={item.productId}
                            className={`p-2.5 rounded-xl border flex items-center space-x-3 ${
                              idx === 0
                                ? isDark ? 'bg-[#C5A880]/[0.06] border-[#C5A880]/25' : 'bg-[#FAF5EB] border-[#E7D8BE]'
                                : isDark ? 'bg-white/[0.03] border-white/[0.06]' : 'bg-[#FAF8F5] border-[#E8E2D9]'
                            }`}
                          >
                            <span className={`font-mono text-[11px] font-bold w-5 text-center shrink-0 ${
                              idx === 0 ? 'text-[#C5A880]' : isDark ? 'text-stone-500' : 'text-[#8C827A]'
                            }`}>
                              0{idx + 1}
                            </span>
                            <div className="w-10 h-10 rounded-lg overflow-hidden shrink-0 border border-white/[0.08]">
                              <img
                                src={getOptimizedImageUrl(item.imageUrl)}
                                alt={item.productTitle}
                                onError={(e) => handleImageError(e, item.imageUrl)}
                                className="w-full h-full object-cover"
                              />
                            </div>
                            <div className="flex-1 min-w-0">
                              <span className={`font-semibold text-xs block truncate ${isDark ? 'text-white' : 'text-[#1E1B18]'}`}>
                                {item.productTitle}
                              </span>
                              <span className={`text-[10.5px] font-mono block truncate ${isDark ? 'text-stone-400' : 'text-[#78716C]'}`}>
                                ₹{item.netRevenue.toLocaleString('en-IN')}
                              </span>
                            </div>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold font-mono shrink-0 ${
                              isDark ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-800/40' : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            }`}>
                              {item.unitsSold} sold
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

              </div>
            </div>
            );
          })()}

          {/* ----------------------------------------------------------------- */}
          {(activeTab === 'products' || (activeTab as string) === 'inventory') && (
            <div className="space-y-6">
              
              {/* Top Stock Valuation & Health Summary Bar */}
              <div className={`grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 sm:p-5 rounded-2xl border shadow-2xs text-xs transition-colors ${
                isDark ? 'bg-[#141312] border-white/[0.08]' : 'bg-white border-[#E8E2D9]'
              }`}>
                <div>
                  <span className={`block font-semibold uppercase text-[10.5px] tracking-wider ${isDark ? 'text-stone-400' : 'text-[#78716C]'}`}>
                    Total Pieces in Stock
                  </span>
                  <span className={`text-xl sm:text-2xl font-bold mt-0.5 block font-mono ${isDark ? 'text-stone-100' : 'text-[#1E1B18]'}`}>
                    {stockValuation.totalUnits} pcs
                  </span>
                  <span className={`text-[11px] mt-0.5 block ${isDark ? 'text-stone-400' : 'text-[#78716C]'}`}>
                    Across all {products.length} live catalog designs
                  </span>
                </div>

                <div>
                  <span className={`block font-semibold uppercase text-[10.5px] tracking-wider ${isDark ? 'text-stone-400' : 'text-[#78716C]'}`}>
                    Total Stock Value
                  </span>
                  <span className={`text-xl sm:text-2xl font-bold mt-0.5 block font-mono ${isDark ? 'text-stone-100' : 'text-[#1E1B18]'}`}>
                    ₹{stockValuation.retailValuation.toLocaleString('en-IN')}
                  </span>
                  <span className={`text-[11px] mt-0.5 block ${isDark ? 'text-stone-400' : 'text-[#78716C]'}`}>
                    Current retail value of available jewellery
                  </span>
                </div>

                <div>
                  <span className={`block font-semibold uppercase text-[10.5px] tracking-wider ${isDark ? 'text-stone-400' : 'text-[#78716C]'}`}>
                    Low Stock Alerts
                  </span>
                  <div className="flex items-center space-x-2 mt-0.5">
                    <span className={`text-xl sm:text-2xl font-bold font-mono ${
                      stockValuation.lowStockSKUs > 0 ? (isDark ? 'text-rose-300' : 'text-rose-600') : 'text-emerald-600'
                    }`}>
                      {stockValuation.lowStockSKUs} {stockValuation.lowStockSKUs === 1 ? 'piece' : 'pieces'}
                    </span>
                    {stockValuation.lowStockSKUs > 0 && (
                      <button
                        type="button"
                        onClick={() => setProductSortBy('stock_asc')}
                        className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold border transition-all cursor-pointer ${
                          productSortBy === 'stock_asc'
                            ? 'bg-[#8F3B30] text-white border-[#8F3B30]'
                            : isDark
                              ? 'bg-amber-950/60 text-amber-300 border-amber-800/40 hover:bg-amber-900/60'
                              : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                        }`}
                      >
                        {productSortBy === 'stock_asc' ? 'Sorting: Least Stock First' : 'Show Low Stock First'}
                      </button>
                    )}
                  </div>
                  <span className={`text-[11px] mt-0.5 block ${isDark ? 'text-stone-400' : 'text-[#78716C]'}`}>
                    {stockValuation.lowStockSKUs > 0
                      ? 'Designs with 3 or fewer units remaining'
                      : 'All jewellery pieces are well-stocked'}
                  </span>
                </div>
              </div>

              {/* Product Filters & Sorting Bar */}
              <div className={`p-4 rounded-2xl border shadow-2xs flex flex-wrap items-center justify-between gap-3 text-xs transition-colors ${
                isDark ? 'bg-[#141312] border-white/[0.08]' : 'bg-white border-[#E8E2D9]'
              }`}>
                
                {/* Search Input */}
                <div className="relative w-full sm:w-64">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
                  <input
                    type="text"
                    placeholder="Search by name, SKU or code..."
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    className={`w-full pl-8 pr-3 py-2 rounded-xl border text-xs focus:outline-none focus:border-[#B49A6C] transition-colors ${
                      isDark ? 'border-white/[0.08] bg-[#1A1918] text-stone-100' : 'border-[#E8E2D9] bg-[#FAF8F5] text-[#1E1B18]'
                    }`}
                  />
                  {productSearch && (
                    <button
                      onClick={() => setProductSearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-100"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Filter & Sort Controls */}
                <div className="flex flex-wrap items-center gap-3">
                  {/* Category Filter */}
                  <div className="flex items-center space-x-1.5">
                    <span className="text-stone-400 font-semibold uppercase text-[10.5px] tracking-wider">Category:</span>
                    <select
                      value={productCategoryFilter}
                      onChange={(e) => setProductCategoryFilter(e.target.value)}
                      className="border border-white/[0.08] rounded-xl px-3 py-1.5 bg-[#141312] text-stone-100 focus:outline-none focus:border-[#B49A6C] font-medium cursor-pointer"
                    >
                      <option value="all">All Categories</option>
                      <option value="rings">Rings</option>
                      <option value="earrings">Earrings</option>
                      <option value="jhumka">Dome Jhumka</option>
                      <option value="kangan-sets">Kangan Sets</option>
                      <option value="kangna">Kangna</option>
                      <option value="necklaces">Necklaces</option>
                      <option value="bracelets">Bracelets</option>
                      <option value="western">Western Jewellery</option>
                      <option value="tribal">Tribal Jewellery</option>
                      <option value="kadas">Kadas</option>
                      <option value="accessories">Earpins &amp; Bugadi</option>
                      <option value="toran">Toran</option>
                    </select>
                  </div>

                  {/* Status Filter */}
                  <div className="flex items-center space-x-1.5">
                    <span className="text-stone-400 font-semibold uppercase text-[10.5px] tracking-wider">Status:</span>
                    <select
                      value={productStatusFilter}
                      onChange={(e) => setProductStatusFilter(e.target.value)}
                      className="border border-white/[0.08] rounded-xl px-3 py-1.5 bg-[#141312] text-stone-100 focus:outline-none focus:border-[#B49A6C] font-medium cursor-pointer"
                    >
                      <option value="all">All Statuses</option>
                      <option value="published">Published</option>
                      <option value="inactive">Inactive</option>
                      <option value="archived">Archived</option>
                    </select>
                  </div>

                  {/* Sort By Filter (USER REQUEST: sort by least unit and max) */}
                  <div className="flex items-center space-x-1.5">
                    <span className="text-stone-400 font-semibold uppercase text-[10.5px] tracking-wider">Sort:</span>
                    <select
                      value={productSortBy}
                      onChange={(e) => setProductSortBy(e.target.value as any)}
                      className="border border-white/[0.08] rounded-xl px-3 py-1.5 bg-[#141312] text-stone-100 focus:outline-none focus:border-[#B49A6C] font-semibold cursor-pointer"
                    >
                      <option value="default">Default (Newest)</option>
                      <option value="stock_asc">Least Units First (Low Stock)</option>
                      <option value="stock_desc">Most Units First (High Stock)</option>
                      <option value="price_asc">Price: Low to High</option>
                      <option value="price_desc">Price: High to Low</option>
                    </select>
                  </div>
                </div>

              </div>

              {/* Products List (Mobile Card View + Desktop Table) */}
              <div className={`rounded-2xl border shadow-subtle overflow-hidden transition-colors ${
                isDark ? 'bg-[#141312] border-white/[0.08]' : 'bg-white border-[#E8E2D9]'
              }`}>
                {/* Mobile Card View */}
                <div className={`md:hidden divide-y ${isDark ? 'divide-white/[0.08]' : 'divide-[#F2ECE5]'}`}>
                  {paginatedProducts.length === 0 ? (
                    <div className="py-12 px-4 text-center text-xs text-stone-400">
                      No designs found matching your search or filters.
                    </div>
                  ) : (
                    paginatedProducts.map((p) => (
                      <div key={p.id} className="p-4 space-y-3 text-xs">
                        <div className="flex items-start space-x-3">
                          <img
                            src={getOptimizedImageUrl(p.cleanImage || p.image)}
                            alt={p.name}
                            loading="lazy"
                            decoding="async"
                            onError={(e) => handleImageError(e, p.cleanImage || p.image)}
                            className={`w-14 h-14 rounded-xl object-cover border shrink-0 ${
                              isDark ? 'bg-[#1A1918] border-white/[0.08]' : 'bg-stone-100 border-[#E8E2D9]'
                            }`}
                          />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-start justify-between gap-2">
                              <span className={`font-semibold text-xs leading-snug line-clamp-2 ${isDark ? 'text-stone-100' : 'text-[#1E1B18]'}`}>
                                {p.name}
                              </span>
                              <span className={`font-bold font-mono text-xs shrink-0 ${isDark ? 'text-white' : 'text-[#1E1B18]'}`}>
                                ₹{p.price.toLocaleString('en-IN')}
                              </span>
                            </div>
                            <div className="flex items-center flex-wrap gap-1.5 mt-1">
                              <span className="text-[10px] text-stone-400 font-mono">{p.sku || p.id}</span>
                              <span className="text-[10px] text-stone-500">•</span>
                              <span className="text-[10px] uppercase text-[#C5A880] font-semibold">{p.categoryDisplay}</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-1">
                          {/* Quick Stock Stepper */}
                          <div className="flex items-center space-x-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                const v = variants.find(vr => vr.productId === p.id && vr.isActive !== false) || variants.find(vr => vr.productId === p.id);
                                if (v) handleQuickStockStep(v, -1);
                              }}
                              disabled={(p.stockCount ?? 0) <= 0}
                              className={`w-8 h-8 rounded-lg border disabled:opacity-30 flex items-center justify-center font-bold text-xs cursor-pointer active:scale-95 ${
                                isDark ? 'border-white/[0.1] bg-[#1A1918] text-stone-100' : 'border-[#E8E2D9] bg-[#FAF8F5] text-[#1E1B18]'
                              }`}
                            >
                              -
                            </button>
                            <span className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold font-mono ${
                              (p.stockCount ?? 0) === 0
                                ? 'bg-rose-950/60 text-rose-300 border border-rose-800/40'
                                : (p.stockCount ?? 0) <= 3
                                ? 'bg-amber-950/60 text-amber-300 border border-amber-800/40'
                                : isDark ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-800/40' : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            }`}>
                              {p.stockCount ?? 0} left
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                const v = variants.find(vr => vr.productId === p.id && vr.isActive !== false) || variants.find(vr => vr.productId === p.id);
                                if (v) handleQuickStockStep(v, 1);
                              }}
                              className={`w-8 h-8 rounded-lg border flex items-center justify-center font-bold text-xs cursor-pointer active:scale-95 ${
                                isDark ? 'border-white/[0.1] bg-[#1A1918] text-stone-100' : 'border-[#E8E2D9] bg-[#FAF8F5] text-[#1E1B18]'
                              }`}
                            >
                              +
                            </button>
                          </div>

                          {/* Quick Actions */}
                          <div className="flex items-center space-x-1.5">
                            <button
                              type="button"
                              onClick={() => handleOpenManageVariants(p)}
                              title="Manage sizes, finishes & variant stock"
                              className={`p-2 rounded-lg border cursor-pointer ${
                                isDark ? 'border-white/[0.08] text-stone-300 hover:text-[#C5A880]' : 'border-[#E8E2D9] text-[#5C5652] hover:text-[#1E1B18]'
                              }`}
                            >
                              <Layers className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenEditProduct(p)}
                              title="Edit product"
                              className={`p-2 rounded-lg border cursor-pointer ${
                                isDark ? 'border-white/[0.08] text-stone-300 hover:text-[#C5A880]' : 'border-[#E8E2D9] text-[#5C5652] hover:text-[#1E1B18]'
                              }`}
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleBestseller(p)}
                              title={p.isBestseller ? 'Pinned to Home Bestsellers' : 'Pin to Home Bestsellers'}
                              className={`p-2 rounded-lg border cursor-pointer transition-colors ${
                                p.isBestseller
                                  ? 'border-amber-500/40 bg-amber-500/15 text-amber-400'
                                  : isDark ? 'border-white/[0.08] text-stone-400 hover:text-amber-300' : 'border-[#E8E2D9] text-[#5C5652] hover:text-amber-700'
                              }`}
                            >
                              <Flame className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleProductStatus(p)}
                              className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                                p.status === 'published'
                                  ? isDark ? 'border-emerald-800/40 bg-emerald-950/40 text-emerald-300' : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                  : isDark ? 'border-amber-800/40 bg-amber-950/40 text-amber-300' : 'border-amber-200 bg-amber-50 text-amber-800'
                              }`}
                            >
                              {p.status === 'published' ? 'Live' : 'Draft'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleArchiveProduct(p)}
                              title="Archive product"
                              className={`p-2 rounded-lg border cursor-pointer ${
                                isDark ? 'border-white/[0.08] text-stone-400 hover:text-[#C5A880]' : 'border-[#E8E2D9] text-[#78716C] hover:text-[#1E1B18]'
                              }`}
                            >
                              <Archive className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteProductSafely(p)}
                              title="Safe delete"
                              className="p-2 rounded-lg border border-rose-500/20 text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* Desktop Table View */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs min-w-[700px]">
                    <thead className="bg-[#1A1918] text-stone-400 uppercase font-semibold text-[11px] tracking-wider border-b border-white/[0.08]">
                      <tr>
                        <th className="py-3 px-4">Design &amp; SKU</th>
                        <th className="py-3 px-4">Category</th>
                        <th className="py-3 px-4">
                          <button
                            type="button"
                            onClick={() => setProductSortBy(prev => prev === 'price_asc' ? 'price_desc' : 'price_asc')}
                            className="flex items-center space-x-1 uppercase hover:text-stone-100 cursor-pointer"
                          >
                            <span>Selling Price</span>
                            {productSortBy === 'price_asc' && <span>↑</span>}
                            {productSortBy === 'price_desc' && <span>↓</span>}
                          </button>
                        </th>
                        <th className="py-3 px-4">
                          <button
                            type="button"
                            onClick={() => setProductSortBy(prev => prev === 'stock_asc' ? 'stock_desc' : 'stock_asc')}
                            className="flex items-center space-x-1 uppercase hover:text-stone-100 cursor-pointer"
                            title="Click to sort by stock units"
                          >
                            <span>Stock on Hand</span>
                            {productSortBy === 'stock_asc' && <span className="text-rose-300 font-bold">↑ (Least First)</span>}
                            {productSortBy === 'stock_desc' && <span className="text-emerald-700 font-bold">↓ (Most First)</span>}
                          </button>
                        </th>
                        <th className="py-3 px-4">Website Status</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.08]">
                      {paginatedProducts.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-12 text-center text-stone-400">
                            No designs found matching your search or filters.
                          </td>
                        </tr>
                      ) : (
                        paginatedProducts.map((p) => (
                          <tr key={p.id} className="hover:bg-[#1A1918]/60 transition-colors">
                            <td className="py-3.5 px-4 flex items-center space-x-3">
                              <img
                                src={getOptimizedImageUrl(p.cleanImage || p.image)}
                                alt={p.name}
                                loading="lazy"
                                decoding="async"
                                onError={(e) => handleImageError(e, p.cleanImage || p.image)}
                                className="w-11 h-11 rounded-xl object-cover bg-stone-100 border border-white/[0.08] shrink-0"
                              />
                              <div>
                                <span className="font-semibold text-stone-100 block">{p.name}</span>
                                <span className="text-[10px] text-stone-400 font-mono">{p.sku || p.id}</span>
                              </div>
                            </td>
                            <td className="py-3.5 px-4 uppercase text-stone-400 font-medium">{p.categoryDisplay}</td>
                            <td className="py-3.5 px-4 font-bold text-stone-100">₹{p.price.toLocaleString('en-IN')}</td>
                            <td className="py-3.5 px-4">
                              <div className="flex items-center space-x-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const v = variants.find(vr => vr.productId === p.id && vr.isActive !== false) || variants.find(vr => vr.productId === p.id);
                                    if (v) handleQuickStockStep(v, -1);
                                  }}
                                  disabled={(p.stockCount ?? 0) <= 0}
                                  title="Deduct 1 piece"
                                  className="w-7 h-7 rounded-lg border border-white/[0.08] bg-[#141312] hover:bg-[#1A1918] disabled:opacity-30 text-stone-100 flex items-center justify-center font-bold text-xs cursor-pointer transition-colors active:scale-95 shadow-2xs"
                                >
                                  -
                                </button>
                                <span className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold font-mono ${
                                  (p.stockCount ?? 0) === 0
                                    ? 'bg-rose-950/60 text-rose-300 border border-rose-800/40'
                                    : (p.stockCount ?? 0) <= 3
                                    ? 'bg-amber-950/60 text-amber-300 border border-amber-800/40'
                                    : 'bg-emerald-950/60 text-emerald-300 border border-emerald-800/40'
                                }`}>
                                  {p.stockCount ?? 0} {p.stockCount === 1 ? 'unit' : 'units'}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const v = variants.find(vr => vr.productId === p.id && vr.isActive !== false) || variants.find(vr => vr.productId === p.id);
                                    if (v) handleQuickStockStep(v, 1);
                                  }}
                                  title="Add 1 piece"
                                  className="w-7 h-7 rounded-lg border border-white/[0.08] bg-[#141312] hover:bg-[#1A1918] text-stone-100 flex items-center justify-center font-bold text-xs cursor-pointer transition-colors active:scale-95 shadow-2xs"
                                >
                                  +
                                </button>
                              </div>
                            </td>
                            <td className="py-3.5 px-4">
                              <span className={`px-2.5 py-1 rounded-lg text-[10px] font-semibold uppercase tracking-wider ${
                                p.status === 'published' 
                                  ? (isDark ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-800/40' : 'bg-emerald-50 text-emerald-800 border border-emerald-200')
                                  : p.status === 'archived' 
                                    ? (isDark ? 'bg-white/[0.05] text-stone-400 border border-white/[0.08]' : 'bg-[#F2EFEA] text-[#6E6761] border border-[#E4DFD8]') 
                                    : (isDark ? 'bg-amber-950/40 text-amber-300 border border-amber-800/40' : 'bg-amber-50 text-amber-800 border border-amber-200')
                              }`}>
                                {p.status || 'published'}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 text-right">
                              <div className="flex items-center justify-end space-x-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleOpenManageVariants(p)}
                                  title="Manage sizes, finishes & variant stock"
                                  className={`px-2 py-1.5 rounded-lg border transition-colors cursor-pointer inline-flex items-center gap-1 text-[10.5px] font-medium ${
                                    isDark ? 'border-white/[0.08] hover:bg-[#1A1918] text-stone-300 hover:text-[#C5A880]' : 'border-[#E8E2D9] hover:bg-[#FAF8F5] text-[#5C5652] hover:text-[#1E1B18]'
                                  }`}
                                >
                                  <Layers className="w-3.5 h-3.5" />
                                  <span>{variants.filter((vr) => vr.productId === p.id).length}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditProduct(p)}
                                  title="Edit title, price, category, or photo"
                                  className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                                    isDark ? 'border-white/[0.08] hover:bg-[#1A1918] text-stone-300 hover:text-[#C5A880]' : 'border-[#E8E2D9] hover:bg-[#FAF8F5] text-[#5C5652] hover:text-[#1E1B18]'
                                  }`}
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleToggleBestseller(p)}
                                  title={p.isBestseller ? 'Pinned to Home Bestsellers (click to unpin)' : 'Pin to Home Bestsellers'}
                                  className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                                    p.isBestseller
                                      ? 'border-amber-500/40 bg-amber-500/15 text-amber-400'
                                      : isDark ? 'border-white/[0.08] hover:bg-[#1A1918] text-stone-400 hover:text-amber-300' : 'border-[#E8E2D9] hover:bg-[#FAF8F5] text-[#5C5652] hover:text-amber-700'
                                  }`}
                                >
                                  <Flame className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleToggleProductStatus(p)}
                                  className="px-2.5 py-1 rounded-lg border border-white/[0.08] bg-[#141312] hover:bg-[#1A1918] text-[11px] font-medium text-stone-100 transition-colors cursor-pointer"
                                >
                                  {p.status === 'published' ? 'Deactivate' : 'Publish'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleArchiveProduct(p)}
                                  title="Archive product"
                                  className="p-1.5 rounded-lg hover:bg-[#1A1918] text-stone-400 hover:text-[#C5A880] transition-colors cursor-pointer"
                                >
                                  <Archive className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteProductSafely(p)}
                                  title="Safe delete"
                                  className="p-1.5 rounded-lg hover:bg-[#FDF2F0] text-rose-300 transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Pagination Controls */}
                {filteredProducts.length > PRODUCTS_PER_PAGE && (
                  <div className="p-4 border-t border-white/[0.08] flex items-center justify-between text-xs text-stone-400">
                    <span>
                      Showing {Math.min((productPage - 1) * PRODUCTS_PER_PAGE + 1, filteredProducts.length)} to{' '}
                      {Math.min(productPage * PRODUCTS_PER_PAGE, filteredProducts.length)} of{' '}
                      <span className="font-semibold text-stone-100">{filteredProducts.length}</span> designs
                    </span>
                    <div className="flex items-center space-x-1.5">
                      <button
                        onClick={() => setProductPage(prev => Math.max(1, prev - 1))}
                        disabled={productPage === 1}
                        className="px-3 py-1 rounded-lg border border-white/[0.08] bg-[#141312] hover:bg-[#1A1918] disabled:opacity-40 disabled:cursor-not-allowed font-medium text-stone-100 transition-colors cursor-pointer"
                      >
                        Previous
                      </button>
                      <span className="px-2 font-mono text-[11px]">
                        Page {productPage} of {totalProductPages}
                      </span>
                      <button
                        onClick={() => setProductPage(prev => Math.min(totalProductPages, prev + 1))}
                        disabled={productPage === totalProductPages}
                        className="px-3 py-1 rounded-lg border border-white/[0.08] bg-[#141312] hover:bg-[#1A1918] disabled:opacity-40 disabled:cursor-not-allowed font-medium text-stone-100 transition-colors cursor-pointer"
                      >
                        Next
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
{/* ----------------------------------------------------------------- */}
          {/* TAB: CUSTOMER ORDERS (WITH INVOICE & COURIER SLIP MODALS) */}
          {/* ----------------------------------------------------------------- */}
          {activeTab === 'orders' && (
            <div className="space-y-6">
              {/* Order Controls */}
              <div className={`p-4 rounded-2xl border shadow-subtle flex flex-wrap items-center justify-between gap-3 text-xs transition-colors ${
                isDark ? 'bg-[#141312] border-white/[0.08]' : 'bg-white border-[#E8E2D9]'
              }`}>
                <div className="flex items-center space-x-3 w-full sm:w-auto">
                  <button
                    onClick={() => {
                      setManualOrderForm(prev => ({ ...prev, productId: products[0]?.id || '' }));
                      setIsManualOrderModalOpen(true);
                    }}
                    className={`inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer transition-all shadow-xs shrink-0 ${
                      isDark 
                        ? 'bg-gradient-to-r from-[#C5A880] to-[#B8986C] text-[#0C0B0A] hover:brightness-110' 
                        : 'bg-[#181615] hover:bg-[#8E6D87] text-white'
                    }`}
                  >
                    <Plus className={`w-3.5 h-3.5 stroke-[2.5] ${isDark ? 'text-[#0C0B0A]' : 'text-[#C5A880]'}`} />
                    <span>Create Client Order</span>
                  </button>
                </div>
                <div className="relative w-full sm:w-72">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
                  <input
                    type="text"
                    placeholder="Search by Order ID, customer, phone..."
                    value={orderSearch}
                    onChange={(e) => setOrderSearch(e.target.value)}
                    className={`w-full pl-8 pr-3 py-2 rounded-xl border text-xs focus:outline-none transition-colors ${
                      isDark 
                        ? 'bg-[#1A1918] border-white/[0.1] text-white focus:border-[#C5A880]' 
                        : 'bg-white border-[#E8E2D9] text-[#1E1B18] focus:border-[#1E1B18]'
                    }`}
                  />
                  {orderSearch && (
                    <button
                      onClick={() => setOrderSearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-200"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex items-center space-x-2">
                  <span className={`font-semibold uppercase text-[10.5px] tracking-wider ${isDark ? 'text-stone-400' : 'text-[#78716C]'}`}>Status:</span>
                  <select
                    value={orderStatusFilter}
                    onChange={(e) => setOrderStatusFilter(e.target.value)}
                    className={`border rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
                      isDark 
                        ? 'bg-[#1A1918] border-white/[0.1] text-white focus:border-[#C5A880]' 
                        : 'bg-white border-[#E8E2D9] text-[#1E1B18] focus:border-[#1E1B18]'
                    }`}
                  >
                    <option value="all">All Orders ({orders.length})</option>
                    <option value="Processing">Processing</option>
                    <option value="Shipped">Shipped</option>
                    <option value="Delivered">Delivered</option>
                    <option value="Cancelled">Cancelled</option>
                  </select>
                </div>
              </div>

              {/* Orders List (Mobile Card View + Desktop Table) */}
              <div className={`rounded-2xl border shadow-subtle overflow-hidden transition-colors ${
                isDark ? 'bg-[#141312] border-white/[0.08]' : 'bg-white border-[#E8E2D9]'
              }`}>
                {/* Mobile Order Cards */}
                <div className={`md:hidden divide-y ${isDark ? 'divide-white/[0.08]' : 'divide-[#F2ECE5]'}`}>
                  {paginatedOrders.length === 0 ? (
                    <div className="py-12 px-4 text-center text-xs text-stone-400">
                      No orders found matching your search or filter.
                    </div>
                  ) : (
                    paginatedOrders.map((o) => (
                      <div key={o.id} className="p-4 space-y-3 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className={`font-mono font-bold text-xs block ${isDark ? 'text-stone-100' : 'text-[#1E1B18]'}`}>
                              {o.id}
                            </span>
                            <span className={`text-[11px] block mt-0.5 ${isDark ? 'text-stone-400' : 'text-[#78716C]'}`}>
                              {o.date} • {o.orderTime || '02:30 PM'}
                            </span>
                          </div>
                          <div className="text-right">
                            <span className={`font-mono font-bold text-sm block ${isDark ? 'text-white' : 'text-[#1E1B18]'}`}>
                              ₹{o.total.toLocaleString('en-IN')}
                            </span>
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9.5px] font-semibold uppercase mt-0.5 ${
                              o.paymentStatus === 'captured'
                                ? isDark ? 'bg-emerald-950/60 text-emerald-300' : 'bg-emerald-50 text-emerald-800'
                                : o.paymentStatus === 'refunded'
                                ? isDark ? 'bg-rose-950/60 text-rose-300' : 'bg-rose-50 text-rose-800'
                                : isDark ? 'bg-amber-950/60 text-amber-300' : 'bg-amber-50 text-amber-800'
                            }`}>
                              {o.paymentStatus || 'CAPTURED'}
                            </span>
                          </div>
                        </div>

                        <div className={`p-2.5 rounded-xl border ${isDark ? 'bg-[#181716] border-white/[0.06]' : 'bg-[#FAF8F5] border-[#E8E2D9]'}`}>
                          <p className={`font-semibold text-xs ${isDark ? 'text-stone-200' : 'text-[#1E1B18]'}`}>
                            {o.customerName} <span className="font-normal text-stone-400">({o.city}, {o.state})</span>
                          </p>
                          <p className={`text-[11px] mt-1 line-clamp-2 ${isDark ? 'text-stone-400' : 'text-[#5C5652]'}`}>
                            {o.itemSnapshots?.map((s) => `${s.productTitle} (x${s.quantity})`).join(', ') ||
                              (o.items || []).map((i) => `${i?.product?.name || 'Jewellery Design'} (x${i?.quantity || 1})`).join(', ') ||
                              'Jewellery Order'}
                          </p>
                        </div>

                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <select
                            value={o.status}
                            disabled={o.status === 'Cancelled'}
                            onChange={(e) => handleUpdateOrderStatus(o.id, e.target.value as any)}
                            className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer border ${
                              isDark ? 'bg-[#1A1918] border-white/[0.1] text-stone-100' : 'bg-white border-[#E8E2D9] text-[#1E1B18]'
                            }`}
                          >
                            <option value="Processing">Processing</option>
                            <option value="Shipped">Shipped</option>
                            <option value="Delivered">Delivered</option>
                            <option value="Cancelled">Cancelled</option>
                          </select>

                          <div className="flex items-center space-x-1.5">
                            {o.awbNumber ? (
                              <span className={`px-2 py-1 rounded-lg border font-mono text-[10px] ${
                                isDark ? 'border-white/[0.08] bg-[#1A1918] text-stone-300' : 'border-[#E8E2D9] bg-[#FAF8F5] text-[#1E1B18]'
                              }`}>
                                {o.awbNumber}
                              </span>
                            ) : (
                              <button
                                onClick={() => {
                                  setTrackingOrder(o);
                                  setCourierPartner('Shiprocket Express');
                                  setAwbNumber(`SR-${o.id.replace('RASS-ORD-', '')}-IN`);
                                }}
                                className="px-2.5 py-1.5 rounded-lg border border-[#C5A880]/40 text-[11px] font-semibold text-[#C5A880] cursor-pointer"
                              >
                                + AWB
                              </button>
                            )}
                            <button
                              onClick={() => setPreviewInvoiceOrder(o)}
                              className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium flex items-center space-x-1 cursor-pointer ${
                                isDark ? 'bg-white/[0.04] border-white/[0.08] text-stone-200' : 'bg-white border-[#E8E2D9] text-[#1E1B18]'
                              }`}
                            >
                              <Printer className="w-3 h-3 text-stone-400" />
                              <span>Invoice</span>
                            </button>
                            <button
                              onClick={() => setPreviewCourierSlipOrder(o)}
                              className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium flex items-center space-x-1 cursor-pointer ${
                                isDark ? 'bg-white/[0.04] border-white/[0.08] text-stone-200' : 'bg-white border-[#E8E2D9] text-[#1E1B18]'
                              }`}
                            >
                              <Truck className="w-3 h-3 text-stone-400" />
                              <span>Slip</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* Desktop Orders Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs min-w-[1040px]">
                    <thead className={`text-[11px] font-mono uppercase tracking-wider border-b transition-colors ${
                      isDark ? 'bg-[#181716] text-stone-400 border-white/[0.08]' : 'bg-[#F5F2EC] text-[#78716C] border-[#E8E2D9]'
                    }`}>
                      <tr>
                        <th className="py-3 px-4 whitespace-nowrap min-w-[170px]">Order ID & Date</th>
                        <th className="py-3 px-4 min-w-[150px]">Customer</th>
                        <th className="py-3 px-4 min-w-[200px]">Items</th>
                        <th className="py-3 px-4 whitespace-nowrap font-mono min-w-[110px]">Paid Total</th>
                        <th className="py-3 px-4 whitespace-nowrap min-w-[120px]">Payment</th>
                        <th className="py-3 px-4 whitespace-nowrap min-w-[130px]">Fulfilment Status</th>
                        <th className="py-3 px-4 whitespace-nowrap min-w-[150px]">Courier & AWB</th>
                        <th className="py-3 px-4 whitespace-nowrap text-right min-w-[150px]">Documents</th>
                      </tr>
                    </thead>
                    <tbody className={`divide-y transition-colors ${isDark ? 'divide-white/[0.06]' : 'divide-[#F2ECE5]'}`}>
                      {paginatedOrders.map((o) => (
                        <tr key={o.id} className={`transition-colors ${isDark ? 'hover:bg-white/[0.03]' : 'hover:bg-[#FAF8F5]/80'}`}>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <span className={`font-mono font-bold text-xs block tracking-tight ${isDark ? 'text-stone-100' : 'text-[#1E1B18]'}`}>
                              {o.id}
                            </span>
                            <span className={`text-[11px] font-sans block mt-0.5 ${isDark ? 'text-stone-400' : 'text-[#78716C]'}`}>
                              {o.date} <span className="opacity-40">•</span> {o.orderTime || '02:30 PM'}
                            </span>
                          </td>
                          <td className="py-3.5 px-4">
                            <span className={`font-semibold text-xs block ${isDark ? 'text-stone-100' : 'text-[#1E1B18]'}`}>{o.customerName}</span>
                            <span className={`text-[11px] block mt-0.5 ${isDark ? 'text-stone-400' : 'text-[#78716C]'}`}>{o.city}, {o.state}</span>
                          </td>
                          <td className="py-3.5 px-4 max-w-[240px]">
                            <span className={`text-xs block truncate ${isDark ? 'text-stone-300' : 'text-[#292624]'}`} title={o.itemSnapshots?.map((s) => `${s.productTitle} (x${s.quantity})`).join(', ') || 'Jewellery Order'}>
                              {o.itemSnapshots?.map((s) => `${s.productTitle} (x${s.quantity})`).join(', ') ||
                               (o.items || []).map((i) => `${i?.product?.name || 'Jewellery Design'} (x${i?.quantity || 1})`).join(', ') ||
                               'Jewellery Order'}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap font-mono font-bold text-xs">
                            <span className={isDark ? 'text-stone-100' : 'text-[#1E1B18]'}>₹{o.total.toLocaleString('en-IN')}</span>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <span className={`px-2.5 py-1 rounded-full text-[10px] font-semibold tracking-wider uppercase inline-flex items-center gap-1.5 ${
                              o.paymentStatus === 'captured'
                                ? isDark ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-800/40' : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                : o.paymentStatus === 'refunded'
                                ? isDark ? 'bg-rose-950/60 text-rose-300 border border-rose-800/40' : 'bg-rose-50 text-rose-800 border border-rose-200'
                                : isDark ? 'bg-amber-950/60 text-amber-300 border border-amber-800/40' : 'bg-amber-50 text-amber-800 border border-amber-200'
                            }`}>
                              <span className={`w-1.5 h-1.5 rounded-full ${o.paymentStatus === 'captured' ? 'bg-emerald-400' : o.paymentStatus === 'refunded' ? 'bg-rose-400' : 'bg-amber-400'}`} />
                              <span>{o.paymentStatus || 'CAPTURED'}</span>
                            </span>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <select
                              value={o.status}
                              disabled={o.status === 'Cancelled'}
                              onChange={(e) => handleUpdateOrderStatus(o.id, e.target.value as any)}
                              className={`rounded-lg px-2.5 py-1 text-xs font-semibold cursor-pointer border transition-colors ${
                                isDark 
                                  ? 'bg-[#181716] border-white/[0.1] text-stone-100 focus:border-[#C5A880]' 
                                  : 'bg-white border-[#E8E2D9] text-[#1E1B18] focus:border-[#1E1B18]'
                              }`}
                            >
                              <option value="Processing">Processing</option>
                              <option value="Shipped">Shipped</option>
                              <option value="Delivered">Delivered</option>
                              <option value="Cancelled">Cancelled</option>
                            </select>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            {o.awbNumber ? (
                              <div>
                                <span className={`font-mono text-[11px] font-semibold block ${isDark ? 'text-stone-100' : 'text-[#1E1B18]'}`}>{o.awbNumber}</span>
                                <span className={`text-[10px] block ${isDark ? 'text-stone-400' : 'text-[#78716C]'}`}>{o.courierPartner}</span>
                              </div>
                            ) : (
                              <button
                                onClick={() => {
                                  setTrackingOrder(o);
                                  setCourierPartner('Shiprocket Express');
                                  setAwbNumber(`SR-${o.id.replace('RASS-ORD-', '')}-IN`);
                                }}
                                className="text-[11px] font-semibold text-[#C5A880] hover:underline cursor-pointer"
                              >
                                + Assign AWB
                              </button>
                            )}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap text-right">
                            <div className="flex items-center justify-end space-x-1.5">
                              {/* Open Invoice Preview Modal first */}
                              <button
                                onClick={() => setPreviewInvoiceOrder(o)}
                                title="View & Print Tax Invoice"
                                className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium flex items-center space-x-1 cursor-pointer transition-colors ${
                                  isDark
                                    ? 'bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.08] text-stone-200'
                                    : 'bg-white hover:bg-[#F8F6F2] border-[#E8E2D9] text-[#1E1B18]'
                                }`}
                              >
                                <Printer className="w-3 h-3 text-stone-400" />
                                <span>Invoice</span>
                              </button>

                              {/* Open Courier Slip Preview Modal */}
                              <button
                                onClick={() => setPreviewCourierSlipOrder(o)}
                                title="View & Print Courier Shipping Slip"
                                className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium flex items-center space-x-1 cursor-pointer transition-colors ${
                                  isDark
                                    ? 'bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.08] text-stone-200'
                                    : 'bg-white hover:bg-[#F8F6F2] border-[#E8E2D9] text-[#1E1B18]'
                                }`}
                              >
                                <Truck className="w-3 h-3 text-stone-400" />
                                <span>Slip</span>
                              </button>

                              {/* 1-Click WhatsApp Customer Contact */}
                              <button
                                onClick={() => {
                                  const phoneClean = (o.phone || '').replace(/[^0-9]/g, '');
                                  const message = `Namaste ${o.customerName},\n\nThank you for choosing Rass by Riddhima.\nYour order *#${o.id}* is currently ${o.status}.\n\nItems:\n` +
                                    (o.itemSnapshots?.map(i => `• ${i.productTitle} (Qty: ${i.quantity})`).join('\n') || 'Demi-fine handcrafted jewellery') +
                                    (o.awbNumber ? `\n\nCourier Partner: ${o.courierPartner || 'Express'}
Tracking Number: ${o.awbNumber}` : '') +
                                    `\n\nWith love,\nTeam Rass by Riddhima`;
                                  const url = `https://wa.me/${phoneClean.startsWith('91') ? phoneClean : '91' + phoneClean}?text=${encodeURIComponent(message)}`;
                                  window.open(url, '_blank');
                                }}
                                title="Chat with Customer on WhatsApp"
                                className="px-2.5 py-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 flex items-center space-x-1 cursor-pointer transition-colors"
                              >
                                <Phone className="w-3 h-3" />
                                <span>WhatsApp</span>
                              </button>

                              {o.status !== 'Cancelled' && (
                                <button
                                  onClick={() => handleCancelOrderWithRestock(o.id)}
                                  title="Cancel order & restock"
                                  className="p-1 rounded hover:bg-[#FDF2F0] text-rose-300 transition-colors cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              )}

                              {/* Permanently Delete Order */}
                              <button
                                onClick={() => handlePermanentlyDeleteOrder(o.id)}
                                title="Permanently delete order"
                                className="p-1 rounded hover:bg-red-50 text-rose-300 hover:text-red-700 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Orders Pagination Controls */}
                {filteredOrders.length > ORDERS_PER_PAGE && (
                  <div className="p-4 border-t border-white/[0.08] flex items-center justify-between text-xs text-stone-400">
                    <span>
                      Showing {Math.min((orderPage - 1) * ORDERS_PER_PAGE + 1, filteredOrders.length)} to{' '}
                      {Math.min(orderPage * ORDERS_PER_PAGE, filteredOrders.length)} of{' '}
                      <span className="font-semibold text-stone-100">{filteredOrders.length}</span> orders
                    </span>
                    <div className="flex items-center space-x-1.5">
                      <button
                        type="button"
                        onClick={() => setOrderPage(prev => Math.max(1, prev - 1))}
                        disabled={orderPage === 1}
                        className="px-3 py-1 rounded border border-white/[0.08] bg-[#141312] text-xs disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#1A1918] cursor-pointer"
                      >
                        Previous
                      </button>
                      <span className="px-2 text-xs font-medium text-stone-100">
                        Page {orderPage} of {totalOrderPages}
                      </span>
                      <button
                        type="button"
                        onClick={() => setOrderPage(prev => Math.min(totalOrderPages, prev + 1))}
                        disabled={orderPage === totalOrderPages}
                        className="px-3 py-1 rounded border border-white/[0.08] bg-[#141312] text-xs disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#1A1918] cursor-pointer"
                      >
                        Next
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}



          {/* ----------------------------------------------------------------- */}
          {/* TAB: COUPONS & DISCOUNTS */}
          {/* ----------------------------------------------------------------- */}
          {activeTab === 'coupons' && (
            <div className="space-y-6">

              {/* ============================================================= */}
              {/* FESTIVE CAMPAIGN & STOREFRONT POPUP (SIMPLE & CLEAN)         */}
              {/* ============================================================= */}
              {(() => {
                const previewLinkedCoupon = coupons.find(c => c.code === festiveCampaign.linkedCouponCode) || couponService.getCouponByCode(festiveCampaign.linkedCouponCode);
                const previewDiscountFormula = previewLinkedCoupon
                  ? `${previewLinkedCoupon.discountType === 'percentage' ? `Flat ${previewLinkedCoupon.discountValue}% OFF` : `Flat ₹${previewLinkedCoupon.discountValue.toLocaleString('en-IN')} OFF`} • ${previewLinkedCoupon.minOrderValue > 0 ? `Min. cart ₹${previewLinkedCoupon.minOrderValue.toLocaleString('en-IN')}` : 'No minimum spend'}`
                  : 'Flat 20% OFF • Min. cart ₹2,999';

                return (
                  <div className="bg-[#141312] rounded-3xl border border-white/[0.08] p-6 sm:p-8 space-y-6">
                    
                    {/* Header */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-white/[0.08]">
                      <div className="flex items-center space-x-3.5">
                        <div className="w-10 h-10 rounded-xl bg-[#1A1619] border border-[#E2D5E5] flex items-center justify-center text-[#8B5E86] shrink-0">
                          <Sparkles className="w-5 h-5 text-[#A783A2]" />
                        </div>
                        <div>
                          <div className="flex items-center space-x-3">
                            <h3 className="font-serif text-lg sm:text-xl font-bold text-stone-100">
                              Welcome Offer Popup
                            </h3>
                            {festiveCampaign.isEnabled ? (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-950/60 text-emerald-300 border border-emerald-800/40">
                                <span className="w-2 h-2 rounded-full bg-emerald-600 animate-pulse" />
                                <span>Live on Website</span>
                              </span>
                            ) : (
                              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#F2EFEA] text-stone-400 border border-white/[0.08]">
                                Paused
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-stone-400 mt-0.5">
                            The welcome offer shown to new visitors when they arrive on your site.
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center space-x-2.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setIsPreviewFestiveOpen(true)}
                          className="px-4 py-2 rounded-xl border border-white/[0.08] bg-[#141312] hover:bg-[#1A1918] text-xs font-semibold text-stone-100 flex items-center space-x-1.5 cursor-pointer transition-all active:scale-95"
                        >
                          <Eye className="w-3.5 h-3.5 text-stone-400" />
                          <span>Fullscreen View</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            const next = !festiveCampaign.isEnabled;
                            const updated = couponService.saveFestiveCampaign({ isEnabled: next });
                            setFestiveCampaign(updated);
                            showNotification(next ? 'Welcome popup is now LIVE on website' : 'Welcome popup paused');
                          }}
                          className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer transition-all active:scale-95 ${
                            festiveCampaign.isEnabled
                              ? 'bg-[#8F3B30] text-white hover:bg-[#783026]'
                              : 'bg-[#3B5432] text-white hover:bg-[#2C3F25]'
                          }`}
                        >
                          {festiveCampaign.isEnabled ? 'Turn OFF' : 'Turn ON'}
                        </button>
                      </div>
                    </div>

                    {/* Side-by-Side: Simple Form (Left) & Live Preview (Right) */}
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                      
                      {/* Left: Simple Form */}
                      <div className="lg:col-span-5 space-y-4">
                        
                        {/* Coupon Offer */}
                        <div>
                          <label className="block text-xs font-semibold text-stone-100 mb-1.5">
                            Coupon Offer
                          </label>
                          <select
                            value={festiveCampaign.linkedCouponCode}
                            onChange={(e) => setFestiveCampaign(prev => ({ ...prev, linkedCouponCode: e.target.value }))}
                            className="w-full px-3.5 py-2.5 rounded-xl border border-white/[0.08] bg-[#141312] text-xs font-medium text-stone-100 focus:outline-none focus:border-[#B49A6C] transition-all cursor-pointer"
                          >
                            {coupons.filter(c => c.isActive !== false).map(c => (
                              <option key={c.id} value={c.code}>
                                {c.code} — {c.discountType === 'percentage' ? `${c.discountValue}% OFF` : `₹${c.discountValue.toLocaleString('en-IN')} OFF`} (Min cart ₹{c.minOrderValue.toLocaleString('en-IN')})
                              </option>
                            ))}
                          </select>
                          <p className="text-[11px] text-stone-400 mt-1">
                            When visitors click "Apply", this code is copied &amp; applied to their order.
                          </p>
                        </div>

                        {/* Top Badge */}
                        <div>
                          <label className="block text-xs font-semibold text-stone-100 mb-1.5">
                            Top Badge
                          </label>
                          <input
                            type="text"
                            value={festiveCampaign.badgeText}
                            onChange={(e) => setFestiveCampaign(prev => ({ ...prev, badgeText: e.target.value }))}
                            placeholder="e.g. FESTIVE PRIVILEGE • SPECIAL CELEBRATION"
                            className="w-full px-3.5 py-2.5 rounded-xl border border-white/[0.08] bg-[#141312] text-xs text-stone-100 focus:outline-none focus:border-[#B49A6C] transition-all"
                          />
                          <p className="text-[11px] text-stone-400 mt-1">
                            Small tag shown above the main heading.
                          </p>
                        </div>

                        {/* Heading */}
                        <div>
                          <label className="block text-xs font-semibold text-stone-100 mb-1.5">
                            Heading
                          </label>
                          <input
                            type="text"
                            value={festiveCampaign.headline}
                            onChange={(e) => setFestiveCampaign(prev => ({ ...prev, headline: e.target.value }))}
                            placeholder="e.g. A Little Magic for Your First Rass Creation"
                            className="w-full px-3.5 py-2.5 rounded-xl border border-white/[0.08] bg-[#141312] text-xs font-serif text-sm text-stone-100 focus:outline-none focus:border-[#B49A6C] transition-all"
                          />
                        </div>

                        {/* Description */}
                        <div>
                          <label className="block text-xs font-semibold text-stone-100 mb-1.5">
                            Description
                          </label>
                          <textarea
                            rows={3}
                            value={festiveCampaign.description}
                            onChange={(e) => setFestiveCampaign(prev => ({ ...prev, description: e.target.value }))}
                            placeholder="e.g. Enjoy an exclusive 20% discount across our handcrafted demi-fine jewelry collections."
                            className="w-full px-3.5 py-2.5 rounded-xl border border-white/[0.08] bg-[#141312] text-xs text-stone-100 focus:outline-none focus:border-[#B49A6C] transition-all leading-relaxed resize-none"
                          />
                        </div>

                        {/* Button Text */}
                        <div>
                          <label className="block text-xs font-semibold text-stone-100 mb-1.5">
                            Button Text
                          </label>
                          <input
                            type="text"
                            value={festiveCampaign.buttonText}
                            onChange={(e) => setFestiveCampaign(prev => ({ ...prev, buttonText: e.target.value }))}
                            placeholder="e.g. Apply &amp; Explore Collection"
                            className="w-full px-3.5 py-2.5 rounded-xl border border-white/[0.08] bg-[#141312] text-xs text-stone-100 focus:outline-none focus:border-[#B49A6C] transition-all"
                          />
                        </div>

                        {/* Save Button */}
                        <div className="pt-2">
                          <button
                            type="button"
                            onClick={() => {
                              couponService.saveFestiveCampaign(festiveCampaign);
                              showNotification('Popup settings saved successfully!');
                            }}
                            className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-gradient-to-r from-[#C5A880] to-[#B8986C] text-[#0C0B0A] hover:brightness-110 font-semibold shadow-xs text-xs font-bold uppercase tracking-wider cursor-pointer transition-all shadow-xs active:scale-95"
                          >
                            Save Settings
                          </button>
                        </div>

                      </div>

                      {/* Right: Live Preview */}
                      <div className="lg:col-span-7 bg-[#1A1918] p-6 sm:p-7 rounded-3xl border border-white/[0.08]">
                        <div className="flex items-center justify-between pb-3.5 border-b border-white/[0.08] mb-5">
                          <div className="flex items-center space-x-2">
                            <span className="w-2 h-2 rounded-full bg-emerald-600 animate-pulse" />
                            <span className="text-xs font-semibold text-stone-100">
                              Live Preview
                            </span>
                          </div>
                          <span className="text-[11px] text-stone-400">
                            What visitors see on the site
                          </span>
                        </div>

                        {/* Modal Replica */}
                        <div className="relative bg-[#141312] rounded-3xl border border-white/[0.08] p-6 sm:p-8 text-center text-stone-100 overflow-hidden shadow-xs">
                          
                          {/* Botanical Sprigs Background */}
                          <div className="absolute top-0 left-0 pointer-events-none opacity-20 select-none">
                            <img
                              src={getOptimizedImageUrl('/elements/Mauve Botanical Sprig Line Art.png')}
                              alt=""
                              className="w-20 sm:w-28 h-auto object-contain"
                            />
                          </div>
                          <div className="absolute top-0 right-0 pointer-events-none opacity-20 select-none -scale-x-100">
                            <img
                              src={getOptimizedImageUrl('/elements/Mauve Botanical Sprig Line Art.png')}
                              alt=""
                              className="w-20 sm:w-28 h-auto object-contain"
                            />
                          </div>

                          {/* Top Badge */}
                          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#1A1619] border border-[#A783A2]/30 text-[#8B5E86] text-[10px] uppercase tracking-wider font-semibold mb-3">
                            <Sparkles className="w-3 h-3 text-[#A783A2]" />
                            <span>{festiveCampaign.badgeText || 'FESTIVE PRIVILEGE • SPECIAL CELEBRATION'}</span>
                          </div>

                          {/* Heading */}
                          <h2
                            className="text-2xl sm:text-[28px] font-serif text-stone-100 tracking-tight leading-snug mb-2 font-normal"
                            style={{ fontFamily: '"Cormorant Garamond", "Playfair Display", Georgia, serif' }}
                          >
                            {festiveCampaign.headline || 'A Little Magic for Your First Rass Creation'}
                          </h2>

                          {/* Description */}
                          <p className="text-xs sm:text-[13px] text-stone-400 leading-relaxed max-w-sm mx-auto mb-5">
                            {festiveCampaign.description || 'Enjoy an exclusive 20% discount across our handcrafted demi-fine jewelry collections.'}
                          </p>

                          {/* Coupon Box */}
                          <div className="bg-[#1A1619] rounded-2xl border-2 border-dashed border-[#A783A2]/50 p-4 relative mb-5">
                            {/* Cutout notches */}
                            <div className="absolute -left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-[#141312] border-r-2 border-dashed border-[#A783A2]/50" />
                            <div className="absolute -right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-[#141312] border-l-2 border-dashed border-[#A783A2]/50" />

                            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-left">
                              <div>
                                <span className="text-[10px] uppercase tracking-wider text-[#8B5E86] font-semibold block mb-0.5">
                                  Coupon Code
                                </span>
                                <span className="font-mono text-xl sm:text-2xl font-bold tracking-widest text-stone-100">
                                  {festiveCampaign.linkedCouponCode || 'FESTIVE20'}
                                </span>
                                <p className="text-[11px] text-stone-400 mt-0.5">
                                  {previewDiscountFormula}
                                </p>
                              </div>

                              <button
                                type="button"
                                onClick={() => {
                                  try {
                                    confetti({ particleCount: 35, spread: 60, origin: { y: 0.6 } });
                                  } catch (e) {}
                                  showNotification(`Copied: ${festiveCampaign.linkedCouponCode}`);
                                }}
                                className="px-4 py-2 rounded-xl bg-[#292624] text-white text-[11px] font-semibold uppercase tracking-wider flex items-center space-x-1.5 cursor-pointer hover:bg-black transition-all shrink-0 active:scale-95"
                              >
                                <Copy className="w-3.5 h-3.5 text-[#C5A880]" />
                                <span>Copy Code</span>
                              </button>
                            </div>
                          </div>

                          {/* CTA Button */}
                          <button
                            type="button"
                            onClick={() => {
                              try {
                                confetti({ particleCount: 45, spread: 70, origin: { y: 0.6 } });
                              } catch (e) {}
                              showNotification('Preview: Coupon applied to cart!');
                            }}
                            className="w-full py-3.5 px-5 rounded-2xl bg-gradient-to-r from-[#A783A2] to-[#8E6389] hover:from-[#956E90] hover:to-[#7E5279] text-white font-semibold text-xs tracking-wider uppercase transition-all shadow-md flex items-center justify-center space-x-2 cursor-pointer active:scale-95"
                          >
                            <span>{festiveCampaign.buttonText || 'Apply & Explore Collection'}</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>

                          {/* Trust Badges */}
                          <div className="flex items-center justify-center space-x-5 pt-4 text-[10px] text-stone-400">
                            <div className="flex items-center space-x-1.5">
                              <Truck className="w-3 h-3 text-[#C5A880]" />
                              <span>Complimentary Delivery</span>
                            </div>
                            <div className="flex items-center space-x-1.5">
                              <ShieldCheck className="w-3 h-3 text-[#A783A2]" />
                              <span>925 Hallmarked Purity</span>
                            </div>
                          </div>

                        </div>

                      </div>

                    </div>
                  </div>
                );
              })()}

              <div>
                <h4 className="font-semibold text-xs text-stone-100 uppercase tracking-wider mb-3">
                  All Promotional Coupons ({coupons.length})
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {coupons.map((c) => (
                  <div key={c.id} className="p-4 bg-[#141312] rounded-lg border border-white/[0.08] shadow-subtle flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <span className="font-mono font-bold text-sm bg-[#1A1918] px-2 py-0.5 rounded border border-white/[0.08] text-stone-100">
                          {c.code}
                        </span>
                        <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                          c.isActive ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-[#F2EFEA] text-[#6E6761] border border-[#E4DFD8]'
                        }`}>
                          {c.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </div>
                      <div className="space-y-1 text-xs text-stone-400">
                        <div><strong className="text-stone-100">Value: </strong>{c.discountType === 'percentage' ? `${c.discountValue}% OFF` : `₹${c.discountValue} FLAT`}</div>
                        <div><strong className="text-stone-100">Min Spend: </strong>₹{c.minOrderValue.toLocaleString('en-IN')}</div>
                        <div><strong className="text-stone-100">Redemptions: </strong>{c.redemptionCount} / {c.maxRedemptions || '∞'}</div>
                      </div>
                    </div>

                    <div className="pt-3 mt-3 border-t border-white/[0.08] flex justify-between text-xs">
                      <button
                        onClick={async () => {
                          try {
                            await couponService.toggleCouponActiveAsync(c.id);
                            showNotification(`Coupon ${c.code} updated & synced`);
                            loadLocalData();
                          } catch (err: any) {
                            showNotification(err?.message || `Failed to update coupon ${c.code}`, 'error');
                          }
                        }}
                        className="font-medium text-[#C5A880] hover:text-[#9B8153] transition-colors cursor-pointer"
                      >
                        {c.isActive ? 'Deactivate' : 'Activate'}
                      </button>
                      <button
                        onClick={async () => {
                          try {
                            await couponService.deleteCouponAsync(c.id);
                            showNotification(`Coupon ${c.code} deleted`);
                            loadLocalData();
                          } catch (err: any) {
                            showNotification(err?.message || `Failed to delete coupon ${c.code}`, 'error');
                          }
                        }}
                        className="font-medium text-rose-300 hover:underline cursor-pointer"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
            </div>
          )}

          {/* ----------------------------------------------------------------- */}
          {/* TAB: BEST SELLERS / PRODUCT PERFORMANCE (CLEAN & MINIMAL) */}
          {/* ----------------------------------------------------------------- */}
          {activeTab === 'performance' && (
            <div className="space-y-6">
              
              {/* Header & Controls */}
              <div className="p-4 bg-[#141312] rounded-lg border border-white/[0.08] shadow-subtle flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <h3 className="font-semibold text-sm text-stone-100">Best Sellers</h3>
                  <p className="text-xs text-stone-400">Product rankings by sales volume and net revenue</p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  {/* Search */}
                  <div className="relative w-full sm:w-48">
                    <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-stone-400" />
                    <input
                      type="text"
                      placeholder="Search design or SKU..."
                      value={perfSearch}
                      onChange={(e) => setPerfSearch(e.target.value)}
                      className="w-full pl-8 pr-2.5 py-1.5 rounded border border-white/[0.08] bg-[#141312] text-xs text-stone-100 focus:outline-none focus:border-[#B49A6C]"
                    />
                  </div>

                  {/* Sort */}
                  <div className="flex items-center space-x-1 border border-white/[0.08] rounded p-0.5 text-xs bg-[#1A1918]">
                    <button
                      onClick={() => setPerfSortBy('units')}
                      className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer transition-colors ${
                        perfSortBy === 'units' ? 'bg-[#292624] text-white shadow-xs' : 'text-stone-400 hover:text-stone-100'
                      }`}
                    >
                      Units Sold
                    </button>
                    <button
                      onClick={() => setPerfSortBy('netRevenue')}
                      className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer transition-colors ${
                        perfSortBy === 'netRevenue' ? 'bg-[#292624] text-white shadow-xs' : 'text-stone-400 hover:text-stone-100'
                      }`}
                    >
                      Revenue
                    </button>
                  </div>
                </div>
              </div>

              {/* Visual Sales & Revenue Performance Chart Suite */}
              {(() => {
                const topChartItems = performance
                  .filter(p => perfCategoryFilter === 'all' || p.category === perfCategoryFilter)
                  .slice(0, 5);

                const totalPerfRevenue = performance.reduce((s, p) => s + p.netRevenue, 0);
                const totalPerfUnits = performance.reduce((s, p) => s + p.unitsSold, 0);

                const catRevenueMap: Record<string, number> = {};
                const catUnitsMap: Record<string, number> = {};

                for (const p of performance) {
                  catRevenueMap[p.category] = (catRevenueMap[p.category] || 0) + p.netRevenue;
                  catUnitsMap[p.category] = (catUnitsMap[p.category] || 0) + p.unitsSold;
                }

                const isRevenueMode = bestsellerChartMode === 'revenue';
                const totalMetric = isRevenueMode ? totalPerfRevenue : totalPerfUnits;
                const activeMap = isRevenueMode ? catRevenueMap : catUnitsMap;

                const categoryBreakdown = Object.entries(activeMap)
                  .filter(([_, val]) => val > 0)
                  .sort((a, b) => b[1] - a[1])
                  .map(([cat, val]) => ({
                    category: cat,
                    label: categoryDisplayNames[cat as ProductCategory] || cat.replace('-', ' '),
                    value: val,
                    percentage: totalMetric > 0 ? (val / totalMetric) * 100 : 0,
                  }));

                const sliceColors = [
                  '#B49A6C', // Gold
                  '#18181B', // Charcoal
                  '#A783A2', // Mauve
                  '#869E7B', // Sage Forest
                  '#8F3B30', // Rust
                  '#475569', // Slate
                  '#D97706', // Amber
                  '#0D9488', // Teal
                ];

                const radius = 38;
                const circumference = 2 * Math.PI * radius;
                let accumulatedPercent = 0;

                const donutSegments = categoryBreakdown.map((item, idx) => {
                  const strokeDasharray = `${(item.percentage / 100) * circumference} ${circumference}`;
                  const strokeDashoffset = -((accumulatedPercent / 100) * circumference);
                  accumulatedPercent += item.percentage;
                  const color = sliceColors[idx % sliceColors.length];
                  return {
                    ...item,
                    strokeDasharray,
                    strokeDashoffset,
                    color,
                  };
                });

                return (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                    
                    {/* LEFT CARD (6 cols): Modern Interactive Donut / Pie Chart */}
                    <div className={`lg:col-span-6 rounded-2xl border shadow-2xs p-5 sm:p-6 flex flex-col justify-between space-y-4 transition-colors ${
                      isDark ? 'bg-[#141312] border-white/[0.08]' : 'bg-white border-[#E8E2D9]'
                    }`}>
                      <div>
                        <div className={`flex items-center justify-between pb-3 border-b ${
                          isDark ? 'border-white/[0.06]' : 'border-[#F2ECE5]'
                        }`}>
                          <div className="flex items-center space-x-2">
                            <PieChart className="w-4 h-4 text-[#C5A880]" />
                            <h4 className={`font-semibold text-xs sm:text-sm ${
                              isDark ? 'text-white' : 'text-[#1E1B18]'
                            }`}>
                              Category Sales Distribution
                            </h4>
                          </div>

                          <div className={`flex items-center p-0.5 rounded-lg border text-xs ${
                            isDark ? 'bg-white/[0.04] border-white/[0.08]' : 'bg-[#FAF8F5] border-[#E8E2D9]'
                          }`}>
                            <button
                              type="button"
                              onClick={() => setBestsellerChartMode('revenue')}
                              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                                isRevenueMode
                                  ? isDark ? 'bg-[#C5A880] text-[#0C0B0A] shadow-xs' : 'bg-[#181615] text-white shadow-xs'
                                  : isDark ? 'text-stone-400 hover:text-white' : 'text-[#78716C] hover:text-[#1E1B18]'
                              }`}
                            >
                              Revenue (₹)
                            </button>
                            <button
                              type="button"
                              onClick={() => setBestsellerChartMode('units')}
                              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                                !isRevenueMode
                                  ? isDark ? 'bg-[#C5A880] text-[#0C0B0A] shadow-xs' : 'bg-[#181615] text-white shadow-xs'
                                  : isDark ? 'text-stone-400 hover:text-white' : 'text-[#78716C] hover:text-[#1E1B18]'
                              }`}
                            >
                              Units (Pcs)
                            </button>
                          </div>
                        </div>

                        {/* Donut Chart & Legend Visual Suite */}
                        {categoryBreakdown.length === 0 ? (
                          <p className={`text-xs py-8 text-center ${isDark ? 'text-stone-400' : 'text-[#78716C]'}`}>No category sales recorded yet.</p>
                        ) : (
                          <div className="flex flex-col sm:flex-row items-center justify-center gap-6 pt-5">
                            {/* SVG Donut Circle */}
                            <div className="relative w-44 h-44 shrink-0 flex items-center justify-center">
                              <svg viewBox="0 0 100 100" className="w-44 h-44 -rotate-90 transform shrink-0">
                                <circle cx="50" cy="50" r={radius} className={isDark ? "stroke-white/[0.08]" : "stroke-[#EFE8DF]"} strokeWidth="11" fill="transparent" />
                                {donutSegments.map((seg) => (
                                  <circle
                                    key={seg.category}
                                    cx="50"
                                    cy="50"
                                    r={radius}
                                    stroke={seg.color}
                                    strokeWidth="11"
                                    fill="transparent"
                                    strokeDasharray={seg.strokeDasharray}
                                    strokeDashoffset={seg.strokeDashoffset}
                                    strokeLinecap="butt"
                                    className="transition-all duration-500 hover:opacity-85 cursor-pointer"
                                  />
                                ))}
                              </svg>
                              <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-2">
                                <span className={`font-mono font-bold text-sm sm:text-base ${
                                  isDark ? 'text-white' : 'text-[#1E1B18]'
                                }`}>
                                  {isRevenueMode ? `₹${totalMetric.toLocaleString('en-IN')}` : `${totalMetric} pcs`}
                                </span>
                                <span className={`text-[9px] uppercase tracking-wider font-semibold ${
                                  isDark ? 'text-stone-400' : 'text-[#78716C]'
                                }`}>
                                  {isRevenueMode ? 'Total Revenue' : 'Total Units'}
                                </span>
                              </div>
                            </div>

                            {/* Crisp Luxury Legend */}
                            <div className="flex-1 w-full space-y-1.5 max-h-48 overflow-y-auto pr-1">
                              {donutSegments.map((seg) => (
                                <div
                                  key={seg.category}
                                  className={`flex items-center justify-between text-xs p-1.5 rounded-lg transition-colors ${
                                    isDark ? 'hover:bg-white/[0.04]' : 'hover:bg-[#FAF8F5]'
                                  }`}
                                >
                                  <div className="flex items-center space-x-2 truncate pr-2">
                                    <span
                                      className="w-2.5 h-2.5 rounded-full shrink-0"
                                      style={{ backgroundColor: seg.color }}
                                    />
                                    <span className={`font-medium truncate text-[11.5px] ${
                                      isDark ? 'text-white' : 'text-[#1E1B18]'
                                    }`}>
                                      {seg.label}
                                    </span>
                                  </div>
                                  <div className="text-right shrink-0 font-mono text-[11px]">
                                    <span className={`font-bold ${isDark ? 'text-white' : 'text-[#1E1B18]'}`}>
                                      {isRevenueMode ? `₹${seg.value.toLocaleString('en-IN')}` : `${seg.value} pcs`}
                                    </span>
                                    <span className={`text-[10px] ml-1.5 ${isDark ? 'text-stone-400' : 'text-[#78716C]'}`}>
                                      ({Math.round(seg.percentage)}%)
                                    </span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>

                      <div className={`pt-2.5 border-t text-[10.5px] flex items-center justify-between ${
                        isDark ? 'border-white/[0.06] text-stone-400' : 'border-[#F2ECE5] text-[#78716C]'
                      }`}>
                        <span>{categoryBreakdown.length} Active Categories</span>
                        <span className="font-mono">Rass Atelier Analytics</span>
                      </div>
                    </div>

                    {/* RIGHT CARD (6 cols): Leaderboard Rankings */}
                    <div className={`lg:col-span-6 rounded-2xl border shadow-2xs p-5 sm:p-6 flex flex-col justify-between space-y-4 transition-colors ${
                      isDark ? 'bg-[#141312] border-white/[0.08]' : 'bg-white border-[#E8E2D9]'
                    }`}>
                      <div>
                        <div className={`flex items-center justify-between pb-3 border-b ${
                          isDark ? 'border-white/[0.06]' : 'border-[#F2ECE5]'
                        }`}>
                          <div className="flex items-center space-x-2">
                            <BarChart3 className="w-4 h-4 text-[#C5A880]" />
                            <h4 className={`font-semibold text-xs sm:text-sm ${
                              isDark ? 'text-white' : 'text-[#1E1B18]'
                            }`}>
                              Top Performing Creations ({perfSortBy === 'netRevenue' ? 'By Revenue' : 'By Units Sold'})
                            </h4>
                          </div>
                          <span className={`text-[10.5px] ${isDark ? 'text-stone-400' : 'text-[#78716C]'}`}>
                            {perfSortBy === 'netRevenue' ? 'Net Captured' : 'Sales Volume'}
                          </span>
                        </div>

                        {/* Top Comparative Bar Chart */}
                        <div className="space-y-4 pt-4">
                          {topChartItems.length === 0 ? (
                            <p className={`text-xs py-6 text-center ${isDark ? 'text-stone-400' : 'text-[#78716C]'}`}>No sales data recorded yet.</p>
                          ) : (
                            topChartItems.map((item, idx) => {
                              const maxVal = topChartItems[0]
                                ? (perfSortBy === 'netRevenue' ? topChartItems[0].netRevenue : topChartItems[0].unitsSold)
                                : 1;
                              const currentVal = perfSortBy === 'netRevenue' ? item.netRevenue : item.unitsSold;
                              const pct = maxVal > 0 ? Math.max(8, Math.round((currentVal / maxVal) * 100)) : 8;

                              return (
                                <div key={item.productId} className="space-y-1.5">
                                  <div className="flex items-center justify-between text-xs">
                                    <div className="flex items-center space-x-2.5 truncate pr-2">
                                      <span className={`w-5 text-center font-mono font-bold text-[11px] ${
                                        isDark ? 'text-[#C5A880]' : 'text-[#8E6D87]'
                                      }`}>
                                        0{idx + 1}
                                      </span>
                                      <img
                                        src={getOptimizedImageUrl(item.imageUrl)}
                                        alt={item.productTitle}
                                        className={`w-8 h-8 rounded-lg object-cover shrink-0 border ${
                                          isDark ? 'border-white/[0.1] bg-[#1A1918]' : 'border-[#E8E2D9] bg-[#FAF8F5]'
                                        }`}
                                      />
                                      <span className={`font-semibold truncate text-[11.5px] ${
                                        isDark ? 'text-stone-100' : 'text-[#1E1B18]'
                                      }`}>
                                        {item.productTitle}
                                      </span>
                                    </div>
                                    
                                    <div className="text-right shrink-0 flex items-center space-x-2 font-mono">
                                      <span className={`text-xs font-bold ${isDark ? 'text-white' : 'text-[#1E1B18]'}`}>
                                        {perfSortBy === 'netRevenue' ? `₹${item.netRevenue.toLocaleString('en-IN')}` : `${item.unitsSold} pcs`}
                                      </span>
                                      <span className={`text-[10px] hidden sm:inline ${isDark ? 'text-stone-400' : 'text-[#78716C]'}`}>
                                        {perfSortBy === 'netRevenue' ? `(${item.unitsSold} sold)` : `(₹${item.netRevenue.toLocaleString('en-IN')})`}
                                      </span>
                                    </div>
                                  </div>

                                  {/* Refined Luxury Progress Track */}
                                  <div className={`w-full h-1.5 rounded-full overflow-hidden ${
                                    isDark ? 'bg-white/[0.08]' : 'bg-[#EAE4DC]'
                                  }`}>
                                    <div
                                      className="h-full rounded-full transition-all duration-500 bg-gradient-to-r from-[#C5A880] to-[#8E6D87]"
                                      style={{ width: `${pct}%` }}
                                    />
                                  </div>
                                </div>
                              );
                            })
                          )}
                        </div>
                      </div>

                      <div className={`pt-3 border-t text-[10.5px] flex items-center justify-between ${
                        isDark ? 'border-white/[0.06] text-stone-400' : 'border-[#F2ECE5] text-[#78716C]'
                      }`}>
                        <span>Ranked by verified checkout capture</span>
                        <span className="font-mono">Top 5 Leaders</span>
                      </div>
                    </div>

                  </div>
                );
              })()}

              {/* Category Filter Pills */}
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: 'all', label: 'All' },
                  { id: 'rings', label: 'Rings' },
                  { id: 'earrings', label: 'Earrings' },
                  { id: 'jhumka', label: 'Dome Jhumka' },
                  { id: 'kangan-sets', label: 'Kangan Sets' },
                  { id: 'kangna', label: 'Kangna' },
                  { id: 'necklaces', label: 'Necklaces' },
                  { id: 'bracelets', label: 'Bracelets' },
                  { id: 'western', label: 'Western Jewellery' },
                  { id: 'tribal', label: 'Tribal' },
                  { id: 'accessories', label: 'Earpins & Bugadi' },
                ].map((cat) => (
                  <button
                    key={cat.id}
                    onClick={() => setPerfCategoryFilter(cat.id)}
                    className={`px-3 py-1 rounded text-xs font-medium transition-colors cursor-pointer ${
                      perfCategoryFilter === cat.id
                        ? 'bg-[#292624] text-white'
                        : 'bg-[#141312] hover:bg-[#1A1918] text-stone-400 border border-white/[0.08]'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              {/* Minimal Best Sellers Table */}
              <div className="bg-[#141312] rounded-lg border border-white/[0.08] shadow-subtle overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs min-w-[700px]">
                    <thead className="bg-[#1A1918] text-stone-400 uppercase font-semibold text-[11px] tracking-wider border-b border-white/[0.08]">
                      <tr>
                        <th className="py-2.5 px-4 w-12 text-center">#</th>
                        <th className="py-2.5 px-4">Design</th>
                        <th className="py-2.5 px-4">SKU</th>
                        <th className="py-2.5 px-4">Category</th>
                        <th className="py-2.5 px-4 text-center">Units Sold</th>
                        <th className="py-2.5 px-4 text-center">Net Revenue</th>
                        <th className="py-2.5 px-4 text-right">Current Stock</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.08]">
                      {performance
                        .filter((p) => {
                          if (perfCategoryFilter !== 'all' && p.category !== perfCategoryFilter) return false;
                          if (perfSearch.trim()) {
                            const q = perfSearch.toLowerCase();
                            return p.productTitle.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q);
                          }
                          return true;
                        })
                        .map((item, idx) => {
                          const variant = variants.find((v) => v.productId === item.productId);
                          const isLowStock = item.stockAvailable <= 3;

                          return (
                            <tr key={item.productId} className="hover:bg-[#1A1918]/60 transition-colors">
                              
                              {/* Rank */}
                              <td className="py-3 px-4 text-center font-medium text-[#C5A880]">
                                {idx + 1}
                              </td>

                              {/* Design Thumbnail & Title */}
                              <td className="py-3 px-4">
                                <div className="flex items-center space-x-3">
                                  <img
                                    src={getOptimizedImageUrl(item.imageUrl)}
                                    alt={item.productTitle}
                                    loading="lazy"
                                    decoding="async"
                                    onError={(e) => handleImageError(e, item.imageUrl)}
                                    className="w-9 h-9 object-cover rounded border border-white/[0.08] bg-stone-100 shrink-0"
                                  />
                                  <span className="font-medium text-stone-100">{item.productTitle}</span>
                                </div>
                              </td>

                              {/* SKU */}
                              <td className="py-3 px-4 font-mono text-stone-400 text-[11px]">
                                {item.sku}
                              </td>

                              {/* Category */}
                              <td className="py-3 px-4 text-stone-400 capitalize">
                                {item.category.replace('-', ' ')}
                              </td>

                              {/* Units Sold */}
                              <td className="py-3 px-4 text-center font-semibold text-stone-100">
                                {item.unitsSold}
                              </td>

                              {/* Net Revenue */}
                              <td className="py-3 px-4 font-semibold text-stone-100 font-mono text-center">
                                ₹{item.netRevenue.toLocaleString('en-IN')}
                              </td>

                              {/* Current Stock */}
                              <td className="py-3 px-4 text-right">
                                <span className={`font-mono text-xs ${isLowStock ? 'text-rose-300 font-bold' : 'text-stone-100 font-semibold'}`}>
                                  {item.stockAvailable} units
                                  {isLowStock && <span className="text-[10px] block text-rose-300 font-sans font-medium">(Low Stock)</span>}
                                </span>
                              </td>

                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
              </div>

            </div>
          )}

          {/* ----------------------------------------------------------------- */}
          {/* TAB: FINANCIAL ORDER LEDGER */}
          {/* ----------------------------------------------------------------- */}
          {activeTab === 'ledger' && (
            <div className="space-y-6">
              <div className="bg-[#141312] rounded-lg border border-white/[0.08] shadow-subtle overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs min-w-[820px]">
                    <thead className="bg-[#1A1918] text-stone-400 uppercase font-semibold text-[11px] tracking-wider border-b border-white/[0.08]">
                      <tr>
                        <th className="py-2.5 px-4">Order Ref</th>
                        <th className="py-2.5 px-4">Date</th>
                        <th className="py-2.5 px-4">Patron</th>
                        <th className="py-2.5 px-4">Subtotal</th>
                        <th className="py-2.5 px-4">Discounts</th>
                        <th className="py-2.5 px-4">Shipping</th>
                        <th className="py-2.5 px-4">Total Paid</th>
                        <th className="py-2.5 px-4">Net Contribution</th>
                        <th className="py-2.5 px-4 text-right">Documents</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.08] font-mono text-[11px]">
                      {orders.map((o) => (
                        <tr key={o.id} className="hover:bg-[#1A1918]/60 transition-colors">
                          <td className="py-2.5 px-4 font-bold text-stone-100">{o.id}</td>
                          <td className="py-2.5 px-4 text-stone-400">
                            <div>{o.date}</div>
                            <div className="text-[10px] text-stone-500 font-sans">{o.orderTime || '02:30 PM'}</div>
                          </td>
                          <td className="py-2.5 px-4 font-sans font-medium text-stone-100">{o.customerName}</td>
                          <td className="py-2.5 px-4 text-stone-100">₹{o.subtotal.toLocaleString('en-IN')}</td>
                          <td className="py-2.5 px-4 text-emerald-300">{o.discount > 0 ? `-₹${o.discount.toLocaleString('en-IN')}` : '₹0'}</td>
                          <td className="py-2.5 px-4 text-stone-100">₹{o.shippingFee}</td>
                          <td className="py-2.5 px-4 font-bold text-stone-100">₹{o.total.toLocaleString('en-IN')}</td>
                          <td className="py-2.5 px-4 font-bold text-stone-100">
                            ₹{(o.status === 'Cancelled' ? 0 : o.subtotal - o.discount).toLocaleString('en-IN')}
                          </td>
                          <td className="py-2.5 px-4 text-right font-sans">
                            <div className="flex items-center justify-end space-x-1.5">
                              <button
                                onClick={() => setPreviewInvoiceOrder(o)}
                                title="Print / View Invoice"
                                className="px-2 py-1 rounded border border-white/[0.08] bg-[#141312] hover:bg-[#1A1918] text-[10px] font-semibold text-stone-100 flex items-center space-x-1 cursor-pointer transition-colors"
                              >
                                <Printer className="w-3 h-3 text-stone-400" />
                                <span>Invoice</span>
                              </button>
                              <button
                                onClick={() => setPreviewCourierSlipOrder(o)}
                                title="Print / View Courier Slip"
                                className="px-2 py-1 rounded border border-white/[0.08] bg-[#141312] hover:bg-[#1A1918] text-[10px] font-semibold text-stone-100 flex items-center space-x-1 cursor-pointer transition-colors"
                              >
                                <Truck className="w-3 h-3 text-stone-400" />
                                <span>Slip</span>
                              </button>
                              <button
                                onClick={() => handlePermanentlyDeleteOrder(o.id)}
                                title="Permanently Delete Order"
                                className="p-1 rounded hover:bg-red-50 text-rose-300 hover:text-red-700 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB: HOME SECTION MEDIA MANAGER */}
          {/* ----------------------------------------------------------------- */}
          {activeTab === 'home_media' && (
            <AdminHomeMediaManager onPreviewStorefront={onBackToStore} />
          )}

        </main>
      </div>

      {/* ===================================================================== */}
      {/* 3. MODAL: INVOICE PREVIEW & PRINT DIALOG (IMPROVED DESIGN) */}
      {/* ===================================================================== */}
      {previewInvoiceOrder && (
        <div className="fixed inset-0 z-50 overflow-y-auto flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs">
          <div className="relative bg-[#141312] rounded-xl max-w-3xl w-full border border-white/[0.08] shadow-modal overflow-hidden flex flex-col max-h-[90vh]">
            
            {/* Modal Controls Header */}
            <div className="px-4 sm:px-6 py-3 bg-[#1F1D1B] border-b border-[#2D2926] text-white flex items-center justify-between shrink-0 gap-2">
              <div className="flex items-center space-x-2 truncate">
                <FileText className="w-4 h-4 text-[#C5A880] shrink-0" />
                <span className="font-semibold text-xs tracking-wider uppercase truncate">
                  Invoice {previewInvoiceOrder.id}
                </span>
              </div>
              <div className="flex items-center space-x-1.5 sm:space-x-2 shrink-0">
                <button
                  onClick={() => handleTriggerPrint('invoice')}
                  className="px-2.5 sm:px-3 py-1.5 rounded bg-[#1A1918] text-stone-100 hover:bg-[#141312] text-xs font-semibold flex items-center space-x-1.5 cursor-pointer shadow-xs transition-colors"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Print Invoice</span>
                  <span className="sm:hidden text-xs">Print</span>
                </button>
                <button
                  onClick={() => PDFService.downloadInvoice(previewInvoiceOrder)}
                  className="px-2.5 sm:px-3 py-1.5 rounded bg-[#2D2926] hover:bg-[#38332F] text-white text-xs font-medium flex items-center space-x-1.5 cursor-pointer border border-[#3D3733] transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Download PDF</span>
                  <span className="sm:hidden text-xs">PDF</span>
                </button>
                <button
                  onClick={() => setPreviewInvoiceOrder(null)}
                  className="p-1 rounded text-stone-500 hover:text-white cursor-pointer transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Printable Invoice Paper Container */}
            <div className="p-4 sm:p-8 overflow-y-auto bg-[#FCFBF9] text-[#292624] font-sans printable-invoice">
              
              {/* Invoice Top Branding */}
              <div className="flex flex-col sm:flex-row justify-between sm:items-start pb-6 border-b border-[#E7E0DA] gap-4">
                <div className="space-y-2">
                  <div className="flex items-center space-x-2">
                    <img
                      src={getOptimizedImageUrl('/images/Rass by Ridhima Wordmark.png')}
                      alt="Rass by Ridhima"
                      className="h-10 sm:h-12 w-auto object-contain select-none"
                      loading="lazy"
                      decoding="async"
                    />
                  </div>
                  <p className="text-[10px] sm:text-[11px] text-[#B49A6C] font-semibold tracking-wider uppercase">
                    Rooted in Tradition, Made for Today • Demi-Fine Karigari
                  </p>
                  <p className="text-[11px] text-[#77716F] leading-relaxed">
                    Studio: Hyderabad, Telangana — 500034, India<br />
                    Pan-India Insured Dispatch • www.rassbyriddhima.com<br />
                    Official Support Email: Rassbyridhima@gmail.com<br />
                    Instagram: @rassbyridhima | Mon–Sat: 10:00 AM – 7:00 PM IST
                  </p>
                </div>

                <div className="text-left sm:text-right space-y-2">
                  <span className="inline-block px-3 py-1 rounded bg-[#FAF5EC] text-[#785E2F] border border-[#EFE3CF] font-bold text-xs uppercase tracking-wider">
                    Tax & Retail Invoice
                  </span>
                  <div className="text-xs space-y-1">
                    <div><strong className="text-[#77716F]">Invoice No: </strong><span className="font-mono font-bold text-[#292624]">INV-2026-{previewInvoiceOrder.id.replace('RASS-ORD-', '')}</span></div>
                    <div><strong className="text-[#77716F]">Order Ref: </strong><span className="font-mono font-bold text-[#292624]">{previewInvoiceOrder.id}</span></div>
                    <div><strong className="text-[#77716F]">Order Date: </strong><span className="text-[#292624] font-medium">{previewInvoiceOrder.date}</span></div>
                    <div><strong className="text-[#77716F]">Order Time: </strong><span className="text-[#292624] font-semibold">{previewInvoiceOrder.orderTime || '02:30 PM IST'}</span></div>
                    <div><strong className="text-[#77716F]">Document: </strong><span className="text-[#3B5432] font-medium">Original for Recipient</span></div>
                  </div>
                </div>
              </div>

              {/* Bill To & Ship To Blocks */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-8 py-5 border-b border-[#E7E0DA] text-xs">
                <div>
                  <span className="font-bold text-[10px] uppercase text-[#77716F] block mb-1">Delivered & Billed To:</span>
                  <div className="font-bold text-sm text-[#292624]">{previewInvoiceOrder.customerName}</div>
                  <div className="text-[#77716F] mt-0.5 leading-relaxed">
                    {previewInvoiceOrder.shippingAddress}<br />
                    {previewInvoiceOrder.city}, {previewInvoiceOrder.state} - {previewInvoiceOrder.pincode}<br />
                    India
                  </div>
                  <div className="text-[#77716F] mt-1">Phone: {previewInvoiceOrder.phone}</div>
                  <div className="text-[#77716F]">Email: {previewInvoiceOrder.email}</div>
                </div>

                <div className="p-3.5 rounded bg-[#FAF8F5] border border-[#E7E0DA] space-y-1.5">
                  <span className="font-bold text-[10px] uppercase text-[#77716F] block">Verified Payment Record</span>
                  <div className="flex justify-between">
                    <span className="text-[#77716F]">Payment Mode:</span>
                    <span className="font-semibold text-[#292624]">{previewInvoiceOrder.paymentMethod}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#77716F]">Payment Status:</span>
                    <span className="font-bold text-[#3B5432] bg-[#EEF3EC] px-2 py-0.5 rounded border border-[#D3E0CE] text-[10px]">
                      {previewInvoiceOrder.paymentStatus ? previewInvoiceOrder.paymentStatus.toUpperCase() : 'PAID & CAPTURED'}
                    </span>
                  </div>
                  <div className="flex justify-between font-mono text-[10px]">
                    <span className="text-[#77716F]">Transaction ID:</span>
                    <span className="text-[#292624]">{previewInvoiceOrder.razorpayPaymentId || `pay_live_${previewInvoiceOrder.id.slice(-6)}`}</span>
                  </div>
                  <div className="flex justify-between text-[10px]">
                    <span className="text-[#77716F]">Captured At:</span>
                    <span className="text-[#292624]">{previewInvoiceOrder.date} • {previewInvoiceOrder.orderTime || '02:30 PM'}</span>
                  </div>
                  {previewInvoiceOrder.awbNumber && (
                    <div className="flex justify-between font-mono text-[10px]">
                      <span className="text-[#77716F]">AWB Routing:</span>
                      <span className="text-[#292624]">{previewInvoiceOrder.awbNumber} ({previewInvoiceOrder.courierPartner || 'Express Air'})</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Items Table */}
              <div className="py-4 overflow-x-auto">
                <table className="w-full text-left text-xs min-w-[500px]">
                  <thead>
                    <tr className="border-b-2 border-[#292624] text-[#292624] font-bold uppercase text-[10px]">
                      <th className="py-2.5">Item Description</th>
                      <th className="py-2.5">SKU Code</th>
                      <th className="py-2.5 text-center">Qty</th>
                      <th className="py-2.5 text-right">Unit Price</th>
                      <th className="py-2.5 text-right">Total (INR)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E7E0DA]">
                    {((previewInvoiceOrder.itemSnapshots && previewInvoiceOrder.itemSnapshots.length > 0)
                      ? previewInvoiceOrder.itemSnapshots
                      : (Array.isArray(previewInvoiceOrder.items) && previewInvoiceOrder.items.length > 0 ? previewInvoiceOrder.items.map(i => ({
                          productTitle: i?.product?.name || 'Jewellery Design',
                          sku: i?.product?.sku || 'RASS-SKU',
                          quantity: i?.quantity || 1,
                          unitPrice: i?.product?.price || 0,
                          lineSubtotal: (i?.product?.price || 0) * (i?.quantity || 1),
                        })) : [{
                          productTitle: 'Haute Demi-Fine Jewellery Creation',
                          sku: previewInvoiceOrder.id,
                          quantity: 1,
                          unitPrice: previewInvoiceOrder.subtotal,
                          lineSubtotal: previewInvoiceOrder.subtotal,
                        }])
                    ).map((item, idx) => (
                      <tr key={idx} className="hover:bg-white/60">
                        <td className="py-3 font-semibold text-[#292624]">{item.productTitle}</td>
                        <td className="py-3 font-mono text-[#77716F]">{item.sku}</td>
                        <td className="py-3 text-center font-bold text-[#292624]">{item.quantity}</td>
                        <td className="py-3 text-right font-mono text-[#292624]">₹{item.unitPrice.toLocaleString('en-IN')}</td>
                        <td className="py-3 text-right font-mono font-bold text-[#292624]">₹{item.lineSubtotal.toLocaleString('en-IN')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Financial Summary */}
              <div className="flex justify-end pt-3 pb-6 border-t border-[#E7E0DA]">
                <div className="w-72 space-y-1.5 text-xs">
                  <div className="flex justify-between text-[#77716F]">
                    <span>Merchandise Subtotal:</span>
                    <span className="font-mono text-[#292624] font-medium">₹{previewInvoiceOrder.subtotal.toLocaleString('en-IN')}</span>
                  </div>
                  {previewInvoiceOrder.discount > 0 && (
                    <div className="flex justify-between text-[#3B5432] font-medium">
                      <span>Discount ({previewInvoiceOrder.appliedCoupon || 'Promotion'}):</span>
                      <span className="font-mono font-bold">-₹{previewInvoiceOrder.discount.toLocaleString('en-IN')}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-[#77716F]">
                    <span>Insured Express Shipping:</span>
                    <span className="font-semibold text-[#3B5432] font-mono">
                      {previewInvoiceOrder.shippingFee === 0 ? 'COMPLIMENTARY' : `₹${previewInvoiceOrder.shippingFee.toLocaleString('en-IN')}`}
                    </span>
                  </div>
                  <div className="flex justify-between text-[11px] text-[#9E9793]">
                    <span>Applicable GST (3% Demi-Fine):</span>
                    <span>Included in Total</span>
                  </div>
                  <div className="flex justify-between text-base font-bold text-[#292624] pt-2 border-t-2 border-[#292624]">
                    <span>Grand Total Paid:</span>
                    <span className="font-mono">₹{previewInvoiceOrder.total.toLocaleString('en-IN')}</span>
                  </div>
                </div>
              </div>

              {/* Certificate & Compliance Footer */}
              <div className="pt-4 border-t border-[#E7E0DA] bg-[#FAF8F5] p-3.5 rounded-lg border text-[10px] text-[#77716F] leading-relaxed">
                <p className="font-semibold text-[#B49A6C] uppercase tracking-wide mb-1">
                  Authenticity Guarantee & Jewellery Care Guide
                </p>
                <p>
                  Handcrafted with heirloom Karigari featuring brass base with premium silver / antique gold micro-polish, dual-tone oxidised silver, semi-precious stones (Kundan, Polki, Onyx, Zircon), and real freshwater & shell pearls. Anti-tarnish protective sealing coated for lasting brilliance.
                </p>
                <p className="mt-1">
                  <strong>Care:</strong> Keep away from water, soaps, perfumes, and chemical sprays. Store each piece individually in airtight zip-lock pouches. Clean with soft microfibre cloth (do not store in velvet boxes).
                </p>
                <p className="mt-1">
                  <strong>Store Policy:</strong> Exchange-only for sizing issues or defects within 48 hours of delivery. A mandatory 360° unboxing video showing sealed parcel opening is required for all claims.
                </p>
                <p className="mt-1 text-[#292624] font-medium">
                  Support & Concierge: WhatsApp +91 98197 33572 | care@rassbyridhima.com | Hyderabad, India
                </p>
              </div>

            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 4. MODAL: COURIER SLIP & SHIPPING LABEL (NEW FEATURE REQUESTED!) */}
      {/* ===================================================================== */}
      {previewCourierSlipOrder && (
        <div className="fixed inset-0 z-50 overflow-y-auto flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-xs">
          <div className="relative bg-[#141312] rounded-xl max-w-md w-full border border-white/[0.08] shadow-modal overflow-hidden flex flex-col max-h-[90vh]">
            
            {/* Header Controls */}
            <div className="px-4 sm:px-5 py-3 bg-[#1F1D1B] border-b border-[#2D2926] text-white flex items-center justify-between shrink-0 gap-2">
              <span className="font-semibold text-xs tracking-wider uppercase truncate">
                Courier Shipping Slip (4x6 Label)
              </span>
              <div className="flex items-center space-x-2 shrink-0">
                <button
                  onClick={() => handleTriggerPrint('slip')}
                  className="px-2.5 sm:px-3 py-1 rounded bg-[#1A1918] text-stone-100 hover:bg-[#141312] text-xs font-semibold flex items-center space-x-1 cursor-pointer transition-colors"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Print Slip</span>
                  <span className="sm:hidden text-xs">Print</span>
                </button>
                <button
                  onClick={() => setPreviewCourierSlipOrder(null)}
                  className="p-1 rounded text-stone-500 hover:text-white cursor-pointer transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Courier Label Paper Container */}
            <div className="p-4 sm:p-6 bg-white font-sans text-[#292624] printable-courier-slip overflow-y-auto">
              
              {/* Carrier Header */}
              <div className="border-2 border-[#292624] p-3 text-center space-y-1">
                <div className="text-base font-extrabold uppercase tracking-widest text-[#292624]">
                  {previewCourierSlipOrder.courierPartner || 'SHIPROCKET AIR EXPRESS'}
                </div>
                <div className="text-[10px] font-bold text-[#77716F] tracking-wider">
                  PREMIUM LOGISTICS ROUTING • INSURED AIR CARGO
                </div>
              </div>

              {/* Simulated High-Res Barcode & AWB */}
              <div className="border-x-2 border-b-2 border-[#292624] p-3 text-center space-y-1">
                {/* SVG Vector Barcode Simulation */}
                <div className="flex justify-center items-center h-12 space-x-1 px-4 overflow-hidden">
                  {[3,1,2,4,1,3,2,1,4,2,1,3,1,2,4,1,3,2,1,4,2,3,1,2,4,1,3].map((w, idx) => (
                    <div
                      key={idx}
                      className="bg-[#292624] h-10"
                      style={{ width: `${w * 2.5}px` }}
                    />
                  ))}
                </div>
                <div className="font-mono text-sm font-bold tracking-widest text-[#292624]">
                  AWB: {previewCourierSlipOrder.awbNumber || `SR-${previewCourierSlipOrder.id.replace('RASS-ORD-', '')}-DL`}
                </div>
              </div>

              {/* Consignee (Deliver To) */}
              <div className="border-x-2 border-b-2 border-[#292624] p-3.5 text-xs">
                <span className="font-extrabold text-[10px] uppercase text-[#77716F] block mb-1">SHIP TO (CONSIGNEE):</span>
                <div className="text-sm font-bold text-[#292624]">{previewCourierSlipOrder.customerName}</div>
                <div className="font-medium text-[#292624] mt-1 leading-snug">
                  {previewCourierSlipOrder.shippingAddress}<br />
                  {previewCourierSlipOrder.city}, {previewCourierSlipOrder.state}<br />
                  <span className="font-extrabold text-sm text-[#292624]">PIN: {previewCourierSlipOrder.pincode}</span>
                </div>
                <div className="font-bold text-xs mt-1.5 text-[#292624]">Mobile: {previewCourierSlipOrder.phone}</div>
              </div>

              {/* Shipper (From) & Security Notice */}
              <div className="border-x-2 border-b-2 border-[#292624] p-3 text-[11px] grid grid-cols-2 gap-2">
                <div>
                  <span className="font-extrabold text-[9px] uppercase text-[#77716F] block mb-1">RETURN / FROM:</span>
                  <img
                    src={getOptimizedImageUrl('/images/Rass by Ridhima Wordmark.png')}
                    alt="Rass by Riddhima"
                    className="h-4.5 w-auto object-contain mb-1"
                    loading="lazy"
                    decoding="async"
                  />
                  <div className="font-bold text-[#292624] text-[11px]">Rass by Ridhima</div>
                  <div className="text-[#77716F] text-[10px] leading-tight">
                    Hyderabad Studio, Telangana — 500034<br />
                    Email: Rassbyridhima@gmail.com
                  </div>
                </div>

                <div className="border-l border-[#E7E0DA] pl-2">
                  <span className="font-extrabold text-[9px] uppercase text-[#77716F] block mb-1">PACKAGE INFO:</span>
                  <div className="text-[10px] space-y-0.5 text-[#77716F]">
                    <div><strong className="text-[#292624]">Order: </strong>{previewCourierSlipOrder.id}</div>
                    <div><strong className="text-[#292624]">Booked: </strong>{previewCourierSlipOrder.date} {previewCourierSlipOrder.orderTime ? `• ${previewCourierSlipOrder.orderTime}` : ''}</div>
                    <div><strong className="text-[#292624]">Weight: </strong>0.45 KG (Insured)</div>
                    <div><strong className="text-[#292624]">Content: </strong>Demi-Fine Jewellery</div>
                  </div>
                </div>
              </div>

              {/* Payment Condition Strip */}
              <div className="border-2 border-t-0 border-[#292624] p-2.5 bg-[#292624] text-white text-center font-bold text-xs tracking-wider uppercase">
                PREPAID ORDER — DO NOT COLLECT CASH
              </div>

            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 5. MODAL: SPLIT-SCREEN ADD PRODUCT WITH LIVE STOREFRONT PREVIEW      */}
      {/* CHARCOAL, BLACK & WHITE EYE-FRIENDLY LUXURY SUITE                   */}
      {/* ===================================================================== */}
      {isNewProductModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/80 backdrop-blur-sm animate-fadeIn">
          <div className={`relative w-full sm:max-w-5xl h-[100dvh] sm:h-auto sm:max-h-[92vh] sm:rounded-2xl border shadow-2xl overflow-hidden flex flex-col transition-colors ${
            isDark ? 'bg-[#141312] border-white/[0.1] text-white' : 'bg-[#FAF8F5] border-[#E8E2D9] text-[#1E1B18]'
          }`}>
            
            {/* Modal Header */}
            <div className={`px-4 sm:px-6 py-3.5 sm:py-4 border-b flex items-center justify-between shrink-0 gap-3 ${
              isDark ? 'bg-[#141312] border-white/[0.08]' : 'bg-white border-[#E8E2D9]'
            }`}>
              <div className="flex items-center space-x-3 min-w-0">
                <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                  isDark ? 'bg-[#1F1D1B] border border-white/[0.08]' : 'bg-[#FAF6F2] border border-[#E8E2D9]'
                }`}>
                  <Sparkles className="w-4 h-4 text-[#C5A880]" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-serif font-bold text-sm sm:text-base truncate">
                    {editingProductId ? 'Edit Creation' : 'Add New Creation'}
                  </h3>
                  <p className={`text-[11px] truncate ${isDark ? 'text-stone-400' : 'text-[#78716C]'}`}>
                    {editingProductId
                      ? 'Update title, pricing, photo, or status • Stock managed via Products & Stock'
                      : 'Quick-publish in seconds • Auto-fills artisan specs'}
                  </p>
                </div>
              </div>

              <div className="flex items-center space-x-2 shrink-0">
                {/* Mobile Form / Live Preview Switcher */}
                <div className={`md:hidden flex items-center p-0.5 rounded-xl border text-[11px] font-semibold ${
                  isDark ? 'bg-[#1A1918] border-white/[0.1]' : 'bg-[#F2EFEA] border-[#E8E2D9]'
                }`}>
                  <button
                    type="button"
                    onClick={() => setAddProductMobileTab('form')}
                    className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                      addProductMobileTab === 'form'
                        ? isDark ? 'bg-[#C5A880] text-[#0C0B0A]' : 'bg-[#181615] text-white'
                        : isDark ? 'text-stone-400' : 'text-[#78716C]'
                    }`}
                  >
                    Details
                  </button>
                  <button
                    type="button"
                    onClick={() => setAddProductMobileTab('preview')}
                    className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer flex items-center space-x-1 ${
                      addProductMobileTab === 'preview'
                        ? isDark ? 'bg-[#C5A880] text-[#0C0B0A]' : 'bg-[#181615] text-white'
                        : isDark ? 'text-stone-400' : 'text-[#78716C]'
                    }`}
                  >
                    <Eye className="w-3 h-3" />
                    <span>Preview</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleCloseProductModal}
                  className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                    isDark ? 'text-stone-400 hover:text-white hover:bg-white/[0.08]' : 'text-[#78716C] hover:text-[#1E1B18] hover:bg-[#F2EFEA]'
                  }`}
                  aria-label="Close Add Product Modal"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Split Screen Grid: Form (7 cols) + Live Preview (5 cols) */}
            <div className="grid grid-cols-1 md:grid-cols-12 flex-1 overflow-y-auto">
              
              {/* LEFT COLUMN: ESSENTIALS-FIRST FORM */}
              <form
                id="new-product-form"
                onSubmit={(e) => handleSaveNewProduct(e, false)}
                className={`p-4 sm:p-6 md:col-span-7 space-y-4 sm:space-y-5 text-xs md:border-r ${
                  addProductMobileTab === 'preview' ? 'hidden md:block' : 'block'
                } ${isDark ? 'border-white/[0.08] bg-[#141312]' : 'border-[#E8E2D9] bg-white'}`}
              >
                
                {/* 1. Multi-Angle Photo Upload / URL / Category Default + Gallery Manager */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <label className="font-semibold text-xs">
                        1. Product Photos * <span className={`font-normal ${isDark ? 'text-stone-400' : 'text-[#78716C]'}`}>({newProductForm.galleryImages.length}/6)</span>
                      </label>
                      {newProductForm.galleryImages.length > 0 && (
                        <button
                          type="button"
                          onClick={() => applyGalleryUpdate(() => [], true)}
                          className="text-[10px] font-medium text-rose-500 hover:underline cursor-pointer"
                        >
                          Clear all
                        </button>
                      )}
                    </div>
                    <div className={`inline-flex p-0.5 rounded-lg border text-[10.5px] font-semibold ${
                      isDark ? 'bg-[#1A1918] border-white/[0.08]' : 'bg-[#F5F2EC] border-[#E8E2D9]'
                    }`}>
                      {[
                        { id: 'upload', label: 'Upload' },
                        { id: 'url', label: 'Add URL' },
                        { id: 'gallery', label: 'Default' },
                      ].map((mode) => (
                        <button
                          key={mode.id}
                          type="button"
                          onClick={() => {
                            const m = mode.id as 'upload' | 'url' | 'gallery';
                            if (m === 'gallery') {
                              const defaults = categoryDefaultImages[newProductForm.category];
                              const defUrl = defaults?.image || newProductForm.image;
                              const defClean = defaults?.cleanImage || defUrl;
                              setNewProductForm(prev => ({
                                ...prev,
                                imageUploadMode: m,
                                image: defUrl,
                                cleanImage: defClean,
                                galleryImages: [
                                  {
                                    url: defUrl,
                                    cleanUrl: defClean,
                                    altText: prev.name.trim(),
                                    displayOrder: 0,
                                    isPrimary: true,
                                  },
                                ],
                              }));
                              setImageOptimizationInfo(null);
                            } else {
                              setNewProductForm(prev => ({ ...prev, imageUploadMode: m }));
                            }
                          }}
                          className={`px-2 py-0.5 rounded-md transition-colors cursor-pointer ${
                            newProductForm.imageUploadMode === mode.id
                              ? isDark ? 'bg-[#2B2724] text-[#C5A880]' : 'bg-white text-[#1E1B18] shadow-2xs'
                              : isDark ? 'text-stone-400 hover:text-stone-200' : 'text-[#78716C] hover:text-[#1E1B18]'
                          }`}
                        >
                          {mode.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {isOptimizingImage ? (
                    <div className={`p-4 rounded-xl border flex items-center justify-center space-x-2 ${
                      isDark ? 'border-white/[0.1] bg-[#181716] text-white' : 'border-[#E8E2D9] bg-[#FAF8F5] text-[#1E1B18]'
                    }`}>
                      <Loader2 className="w-4 h-4 animate-spin text-[#C5A880]" />
                      <span className="font-medium text-[11px]">Optimizing photos to lightweight WebP...</span>
                    </div>
                  ) : newProductForm.imageUploadMode === 'url' ? (
                    <div className="flex items-center space-x-2">
                      <input
                        type="url"
                        placeholder="https://example.com/jewellery-angle.jpg"
                        value={newProductForm.urlDraft}
                        onChange={(e) => setNewProductForm(prev => ({ ...prev, urlDraft: e.target.value }))}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddGalleryUrl();
                          }
                        }}
                        className={`flex-1 px-3.5 py-2.5 rounded-xl border text-xs focus:outline-none focus:border-[#C5A880] ${
                          isDark ? 'bg-[#1A1918] border-white/[0.1] text-white placeholder:text-stone-500' : 'bg-[#FAF8F5] border-[#E8E2D9] text-[#1E1B18]'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={handleAddGalleryUrl}
                        className={`px-3 py-2.5 rounded-xl text-[11px] font-semibold cursor-pointer shrink-0 ${
                          isDark ? 'bg-[#C5A880] text-[#0C0B0A]' : 'bg-[#1E1B18] text-white'
                        }`}
                      >
                        + Add Angle
                      </button>
                    </div>
                  ) : (
                    <label
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (e.dataTransfer.files?.length) handleProductImageUpload(e.dataTransfer.files);
                      }}
                      className={`flex items-center space-x-3 p-3 rounded-xl border-2 border-dashed transition-all cursor-pointer group ${
                        isDark
                          ? 'border-white/[0.18] hover:border-[#C5A880] bg-[#181716] hover:bg-[#1E1C1A]'
                          : 'border-[#D6CFC5] hover:border-[#8E6D87] bg-[#FAF8F5] hover:bg-white'
                      }`}
                    >
                      <img
                        src={getOptimizedImageUrl(newProductForm.image || categoryDefaultImages[newProductForm.category]?.image || '/images/cat_western.png')}
                        alt="Primary preview"
                        className={`w-14 h-14 rounded-xl object-cover border shrink-0 ${
                          isDark ? 'bg-[#141312] border-white/[0.1]' : 'bg-white border-[#E8E2D9]'
                        }`}
                      />
                      <div className="flex-1 min-w-0">
                        <span className={`font-semibold block text-xs transition-colors ${
                          isDark ? 'text-white group-hover:text-[#C5A880]' : 'text-[#1E1B18] group-hover:text-[#8E6D87]'
                        }`}>
                          Tap to Upload or Drop Photos (up to 6 angles)
                        </span>
                        <span className={`text-[10.5px] block mt-0.5 ${isDark ? 'text-stone-400' : 'text-[#78716C]'}`}>
                          {imageOptimizationInfo
                            ? `WebP Ready • ${imageOptimizationInfo.savedPercentage}% smaller (${Math.round(imageOptimizationInfo.optimizedSize / 1024)} KB)`
                            : 'Select multiple angles • Auto-compressed to WebP'}
                        </span>
                      </div>
                      <div className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center space-x-1 shrink-0 ${
                        isDark ? 'bg-white/[0.06] text-[#C5A880]' : 'bg-[#F2EFEA] text-[#1E1B18]'
                      }`}>
                        <Upload className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Add Photos</span>
                      </div>
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        className="hidden"
                        onChange={(e) => {
                          if (e.target.files?.length) handleProductImageUpload(e.target.files);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  )}

                  {/* Gallery Order, Primary Picker & Per-Image Alt Text */}
                  {newProductForm.galleryImages.length === 0 ? (
                    <p className={`text-[11px] px-3 py-2 rounded-lg border ${
                      isDark ? 'border-white/[0.08] bg-[#181716] text-stone-400' : 'border-[#E8E2D9] bg-[#FAF8F5] text-[#78716C]'
                    }`}>
                      {editingProductId
                        ? 'All photos cleared — saving will remove existing gallery rows from database.'
                        : 'No photos selected — category default image will be used.'}
                    </p>
                  ) : (
                    <div className="space-y-2 pt-1">
                      {newProductForm.galleryImages.map((gImg, gIdx) => (
                        <div
                          key={`${gImg.url}-${gIdx}`}
                          className={`p-2 rounded-xl border flex items-center gap-2.5 ${
                            gImg.isPrimary
                              ? isDark ? 'border-[#C5A880]/50 bg-[#1B1916]' : 'border-[#8E6D87]/40 bg-[#FAF6FA]'
                              : isDark ? 'border-white/[0.08] bg-[#181716]' : 'border-[#E8E2D9] bg-[#FAF8F5]'
                          }`}
                        >
                          <img
                            src={getOptimizedImageUrl(gImg.url)}
                            alt={gImg.altText || `Angle ${gIdx + 1}`}
                            className={`w-10 h-10 rounded-lg object-cover border shrink-0 ${
                              isDark ? 'border-white/[0.1]' : 'border-[#E8E2D9]'
                            }`}
                          />
                          <div className="flex-1 min-w-0 space-y-1">
                            <div className="flex items-center justify-between gap-1.5">
                              <span className={`text-[10px] font-semibold uppercase tracking-wider ${
                                gImg.isPrimary
                                  ? isDark ? 'text-[#C5A880]' : 'text-[#8E6D87]'
                                  : isDark ? 'text-stone-400' : 'text-[#78716C]'
                              }`}>
                                {gImg.isPrimary ? 'Cover Photo' : `Angle ${gIdx + 1}`}
                              </span>
                              <div className="flex items-center gap-1">
                                {!gImg.isPrimary && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      applyGalleryUpdate((curr) =>
                                        curr.map((item, idx) => ({ ...item, isPrimary: idx === gIdx }))
                                      )
                                    }
                                    className={`px-1.5 py-0.5 rounded text-[9.5px] font-semibold cursor-pointer ${
                                      isDark ? 'bg-white/[0.08] text-[#C5A880] hover:bg-white/[0.14]' : 'bg-white border border-[#E8E2D9] text-[#5B3D55] hover:border-[#8E6D87]'
                                    }`}
                                    title="Make Cover Photo"
                                  >
                                    Set Cover
                                  </button>
                                )}
                                {newProductForm.galleryImages.length > 1 && (
                                  <>
                                    <button
                                      type="button"
                                      disabled={gIdx === 0}
                                      onClick={() =>
                                        applyGalleryUpdate((curr) => {
                                          if (gIdx === 0) return curr;
                                          const copy = [...curr];
                                          [copy[gIdx - 1], copy[gIdx]] = [copy[gIdx], copy[gIdx - 1]];
                                          return copy;
                                        })
                                      }
                                      className="p-1 rounded disabled:opacity-30 hover:bg-black/5 cursor-pointer"
                                      aria-label="Move photo earlier"
                                    >
                                      <ArrowLeft className="w-3 h-3" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={gIdx === newProductForm.galleryImages.length - 1}
                                      onClick={() =>
                                        applyGalleryUpdate((curr) => {
                                          if (gIdx >= curr.length - 1) return curr;
                                          const copy = [...curr];
                                          [copy[gIdx + 1], copy[gIdx]] = [copy[gIdx], copy[gIdx + 1]];
                                          return copy;
                                        })
                                      }
                                      className="p-1 rounded disabled:opacity-30 hover:bg-black/5 cursor-pointer"
                                      aria-label="Move photo later"
                                    >
                                      <ArrowRight className="w-3 h-3" />
                                    </button>
                                  </>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    applyGalleryUpdate((curr) => curr.filter((_, idx) => idx !== gIdx), true)
                                  }
                                  className="p-1 rounded text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                                  aria-label="Remove photo"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                            <input
                              type="text"
                              placeholder={`Describe this angle (alt text), e.g. ${newProductForm.name || 'Clasp close-up'}`}
                              value={gImg.altText}
                              onChange={(e) => {
                                const val = e.target.value;
                                applyGalleryUpdate((curr) =>
                                  curr.map((item, idx) => (idx === gIdx ? { ...item, altText: val } : item))
                                );
                              }}
                              className={`w-full px-2 py-1 rounded-lg border text-[10.5px] focus:outline-none focus:border-[#C5A880] ${
                                isDark
                                  ? 'border-white/[0.08] bg-[#141312] text-stone-200 placeholder:text-stone-500'
                                  : 'border-[#E8E2D9] bg-white text-[#1E1B18] placeholder:text-[#9C948C]'
                              }`}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 2. Jewellery Title */}
                <div>
                  <label className="font-semibold block mb-1.5 text-xs">
                    2. Jewellery Title *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Royal Kundan Meenakari Dome Jhumka"
                    value={newProductForm.name}
                    onChange={(e) => setNewProductForm(prev => ({ ...prev, name: e.target.value }))}
                    className={`w-full px-3.5 py-2.5 rounded-xl border text-sm sm:text-xs focus:outline-none focus:border-[#C5A880] focus:ring-2 focus:ring-[#C5A880]/20 ${
                      isDark
                        ? 'border-white/[0.12] bg-[#1A1918] text-white placeholder:text-stone-500'
                        : 'border-[#E8E2D9] bg-[#FAF8F5] text-[#1E1B18] placeholder:text-[#9C948C]'
                    }`}
                  />
                </div>

                {/* 3. Quick Category Pills + Full Dropdown */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="font-semibold text-xs">
                      3. Category *
                    </label>
                    <span className={`text-[10px] font-mono ${isDark ? 'text-stone-400' : 'text-[#78716C]'}`}>
                      SKU: {newProductForm.sku}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {[
                      { id: 'jhumka', label: 'Jhumka' },
                      { id: 'necklaces', label: 'Necklaces' },
                      { id: 'earrings', label: 'Earrings' },
                      { id: 'rings', label: 'Rings' },
                      { id: 'western', label: 'Western' },
                      { id: 'kadas', label: 'Kadas' },
                      { id: 'bracelets', label: 'Bracelets' },
                      { id: 'tribal', label: 'Tribal' },
                    ].map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => handleSelectNewProductCategory(cat.id as ProductCategory)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-all cursor-pointer ${
                          newProductForm.category === cat.id
                            ? isDark
                              ? 'bg-[#C5A880] text-[#0C0B0A] border-[#C5A880]'
                              : 'bg-[#181615] text-white border-[#181615]'
                            : isDark
                              ? 'bg-[#1A1918] text-stone-300 border-white/[0.08] hover:border-white/[0.2]'
                              : 'bg-[#FAF8F5] text-[#5C5652] border-[#E8E2D9] hover:border-[#1E1B18]'
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>
                  <select
                    value={newProductForm.category}
                    onChange={(e) => handleSelectNewProductCategory(e.target.value as ProductCategory)}
                    className={`w-full px-3.5 py-2.5 rounded-xl border text-xs focus:outline-none focus:border-[#C5A880] cursor-pointer ${
                      isDark ? 'border-white/[0.1] bg-[#1A1918] text-white' : 'border-[#E8E2D9] bg-[#FAF8F5] text-[#1E1B18]'
                    }`}
                  >
                    <option value="jhumka">Jhumka (Bell Domes)</option>
                    <option value="rings">Rings (Anguthi)</option>
                    <option value="necklaces">Necklaces &amp; Chokers (Haar)</option>
                    <option value="western">Western &amp; Contemporary</option>
                    <option value="kadas">Kadas &amp; Solid Bangles</option>
                    <option value="kangan-sets">Kangan Sets (Pairs)</option>
                    <option value="kangna">Kangna (Single)</option>
                    <option value="earrings">Earrings &amp; Drops</option>
                    <option value="accessories">Earpins &amp; Bugadi Clips</option>
                    <option value="bracelets">Bracelets &amp; Chains</option>
                    <option value="tribal">Tribal &amp; Oxidised Silver</option>
                    <option value="toran">Doorway Toran &amp; Decor</option>
                  </select>
                </div>

                {/* 4. Selling Price & Cut Price (Struck MRP) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="font-semibold block mb-1.5 text-xs">
                      4. Selling Price (₹) *
                    </label>
                    <div className="relative">
                      <span className={`absolute left-3.5 top-1/2 -translate-y-1/2 font-mono font-bold text-xs ${
                        isDark ? 'text-[#C5A880]' : 'text-[#8E6D87]'
                      }`}>₹</span>
                      <input
                        type="number"
                        required
                        min={1}
                        inputMode="numeric"
                        placeholder="1450"
                        value={newProductForm.price || ''}
                        onChange={(e) => setNewProductForm(prev => ({ ...prev, price: Number(e.target.value) }))}
                        className={`w-full pl-7 pr-3.5 py-2.5 rounded-xl border text-sm sm:text-xs font-bold font-mono focus:outline-none focus:border-[#C5A880] focus:ring-2 focus:ring-[#C5A880]/20 ${
                          isDark ? 'border-white/[0.1] bg-[#1A1918] text-white' : 'border-[#E8E2D9] bg-[#FAF8F5] text-[#1E1B18]'
                        }`}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="font-semibold block mb-1.5 text-xs">
                      Cut Price / Struck MRP (₹)
                    </label>
                    <div className="relative">
                      <span className={`absolute left-3.5 top-1/2 -translate-y-1/2 font-mono text-xs ${
                        isDark ? 'text-stone-400' : 'text-[#78716C]'
                      }`}>₹</span>
                      <input
                        type="number"
                        min={0}
                        inputMode="numeric"
                        placeholder="Optional (e.g. 1950)"
                        value={newProductForm.originalPrice || ''}
                        onChange={(e) => setNewProductForm(prev => ({ ...prev, originalPrice: Number(e.target.value) }))}
                        className={`w-full pl-7 pr-3.5 py-2.5 rounded-xl border text-sm sm:text-xs font-mono focus:outline-none focus:border-[#C5A880] focus:ring-2 focus:ring-[#C5A880]/20 ${
                          isDark ? 'border-white/[0.1] bg-[#1A1918] text-stone-200 placeholder:text-stone-500' : 'border-[#E8E2D9] bg-[#FAF8F5] text-[#1E1B18] placeholder:text-[#78716C]'
                        }`}
                      />
                    </div>
                  </div>
                </div>

                {/* 5. Initial Stock (create mode) + Publication Status */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-end">
                  {!editingProductId ? (
                    <div>
                      <label className="font-semibold block mb-1.5 text-xs">
                        5. Initial Stock Quantity *
                      </label>
                      <div className={`inline-flex items-center rounded-xl border overflow-hidden ${
                        isDark ? 'border-white/[0.1] bg-[#1A1918]' : 'border-[#E8E2D9] bg-[#FAF8F5]'
                      }`}>
                        <button
                          type="button"
                          onClick={() => setNewProductForm(prev => ({ ...prev, initialStock: Math.max(1, (prev.initialStock || 1) - 1) }))}
                          className={`w-10 h-10 flex items-center justify-center font-bold text-sm cursor-pointer transition-colors ${
                            isDark ? 'hover:bg-white/[0.08] text-stone-200' : 'hover:bg-[#E8E2D9] text-[#1E1B18]'
                          }`}
                          aria-label="Decrease stock"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <input
                          type="number"
                          min={1}
                          inputMode="numeric"
                          value={newProductForm.initialStock}
                          onChange={(e) => setNewProductForm(prev => ({ ...prev, initialStock: Math.max(1, Number(e.target.value)) }))}
                          className="w-16 text-center font-mono font-bold text-sm bg-transparent focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setNewProductForm(prev => ({ ...prev, initialStock: (prev.initialStock || 0) + 1 }))}
                          className={`w-10 h-10 flex items-center justify-center font-bold text-sm cursor-pointer transition-colors ${
                            isDark ? 'hover:bg-white/[0.08] text-stone-200' : 'hover:bg-[#E8E2D9] text-[#1E1B18]'
                          }`}
                          aria-label="Increase stock"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div>
                      <label className="font-semibold block mb-1.5 text-xs">5. Current Stock on Hand</label>
                      <div className={`px-3 py-2.5 rounded-xl border text-xs ${
                        isDark ? 'border-white/[0.08] bg-[#181716] text-stone-300' : 'border-[#E8E2D9] bg-[#FAF8F5] text-[#5C5652]'
                      }`}>
                        <span className="font-mono font-bold">{newProductForm.initialStock}</span> units (adjust via table <span className="font-mono">+/-</span>)
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="font-semibold block mb-1.5 text-xs">
                      Storefront Visibility
                    </label>
                    <select
                      value={newProductForm.status || 'published'}
                      onChange={(e) => setNewProductForm(prev => ({ ...prev, status: e.target.value as ProductStatus }))}
                      className={`w-full px-3 py-2.5 rounded-xl border text-xs font-medium focus:outline-none focus:border-[#C5A880] ${
                        isDark ? 'border-white/[0.1] bg-[#1A1918] text-white' : 'border-[#E8E2D9] bg-[#FAF8F5] text-[#1E1B18]'
                      }`}
                    >
                      <option value="published">Published (Live in Shop)</option>
                      <option value="draft">Draft (Hidden from Public)</option>
                    </select>
                  </div>
                </div>

                {/* 6. COLLAPSIBLE ARTISAN SPECIFICATIONS (AUTO-FILLED) */}
                <div className={`rounded-xl border overflow-hidden ${
                  isDark ? 'border-white/[0.08] bg-[#181716]' : 'border-[#E8E2D9] bg-[#FAF8F5]'
                }`}>
                  <button
                    type="button"
                    onClick={() => setShowArtisanSpecs(prev => !prev)}
                    className={`w-full px-4 py-3 flex items-center justify-between text-left cursor-pointer transition-colors ${
                      isDark ? 'hover:bg-white/[0.03]' : 'hover:bg-white/60'
                    }`}
                  >
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider block">
                        6. Artisan Specs &amp; Story
                      </span>
                      <span className={`text-[10.5px] block mt-0.5 ${isDark ? 'text-stone-400' : 'text-[#78716C]'}`}>
                        Pre-filled ({newProductForm.metal.split(' ')[0]} • {newProductForm.weight}) — tap to customize
                      </span>
                    </div>
                    <ChevronRight className={`w-4 h-4 text-[#C5A880] transition-transform duration-200 ${showArtisanSpecs ? 'rotate-90' : ''}`} />
                  </button>

                  {showArtisanSpecs && (
                    <div className={`p-4 pt-2 space-y-3.5 border-t ${isDark ? 'border-white/[0.08]' : 'border-[#E8E2D9]'}`}>
                      {/* Metal Purity & Plating */}
                      <div>
                        <label className="font-semibold block mb-1 text-xs">
                          Base Metal &amp; Plating
                        </label>
                        <div className="flex flex-wrap gap-1.5 mb-1.5">
                          {[
                            'Solid Brass with 18k Micro Gold Polish',
                            'Anti-Tarnish Stainless Steel',
                            'Oxidised 925 Silver Finish',
                            'Dual-Tone Gold & Silver',
                          ].map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => setNewProductForm(prev => ({ ...prev, metal: preset }))}
                              className={`text-[10px] px-2 py-0.5 rounded-md border transition-all cursor-pointer ${
                                newProductForm.metal === preset
                                  ? isDark ? 'bg-[#C5A880] text-[#0C0B0A] border-[#C5A880] font-semibold' : 'bg-[#181615] text-white border-[#181615] font-semibold'
                                  : isDark ? 'bg-[#141312] text-stone-400 border-white/[0.1] hover:text-white' : 'bg-white text-[#5C5652] border-[#E8E2D9] hover:text-[#1E1B18]'
                              }`}
                            >
                              {preset}
                            </button>
                          ))}
                        </div>
                        <input
                          type="text"
                          value={newProductForm.metal}
                          onChange={(e) => setNewProductForm(prev => ({ ...prev, metal: e.target.value }))}
                          className={`w-full px-3 py-2 rounded-xl border text-xs focus:outline-none focus:border-[#C5A880] ${
                            isDark ? 'border-white/[0.1] bg-[#141312] text-white' : 'border-[#E8E2D9] bg-white text-[#1E1B18]'
                          }`}
                        />
                      </div>

                      {/* Gemstones & Embellishments */}
                      <div>
                        <label className="font-semibold block mb-1 text-xs">
                          Gemstones &amp; Embellishments
                        </label>
                        <div className="flex flex-wrap gap-1.5 mb-1.5">
                          {[
                            'Kundan & Pearls',
                            'AAA Cubic Zirconia',
                            'Uncut Polki & Hydro Beads',
                            'Meenakari Enamel',
                            'Pure Metal (No Stone)',
                          ].map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => setNewProductForm(prev => ({ ...prev, gemstones: preset }))}
                              className={`text-[10px] px-2 py-0.5 rounded-md border transition-all cursor-pointer ${
                                newProductForm.gemstones === preset
                                  ? isDark ? 'bg-[#C5A880] text-[#0C0B0A] border-[#C5A880] font-semibold' : 'bg-[#181615] text-white border-[#181615] font-semibold'
                                  : isDark ? 'bg-[#141312] text-stone-400 border-white/[0.1] hover:text-white' : 'bg-white text-[#5C5652] border-[#E8E2D9] hover:text-[#1E1B18]'
                              }`}
                            >
                              {preset}
                            </button>
                          ))}
                        </div>
                        <input
                          type="text"
                          value={newProductForm.gemstones}
                          onChange={(e) => setNewProductForm(prev => ({ ...prev, gemstones: e.target.value }))}
                          className={`w-full px-3 py-2 rounded-xl border text-xs focus:outline-none focus:border-[#C5A880] ${
                            isDark ? 'border-white/[0.1] bg-[#141312] text-white' : 'border-[#E8E2D9] bg-white text-[#1E1B18]'
                          }`}
                        />
                      </div>

                      {/* Dimensions & Weight Grid */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="font-semibold block mb-1 text-xs">
                            Dimensions &amp; Fit
                          </label>
                          <input
                            type="text"
                            placeholder="e.g. 42cm length + 5cm extender"
                            value={newProductForm.dimensions}
                            onChange={(e) => setNewProductForm(prev => ({ ...prev, dimensions: e.target.value }))}
                            className={`w-full px-3 py-2 rounded-xl border text-xs focus:outline-none focus:border-[#C5A880] ${
                              isDark ? 'border-white/[0.1] bg-[#141312] text-white' : 'border-[#E8E2D9] bg-white text-[#1E1B18]'
                            }`}
                          />
                          <div className="flex flex-wrap gap-1 mt-1">
                            {['45cm + 5cm Extender', 'Drop: 5cm', 'Adjustable Free Size'].map((d) => (
                              <button
                                key={d}
                                type="button"
                                onClick={() => setNewProductForm(prev => ({ ...prev, dimensions: d }))}
                                className={`text-[9.5px] px-1.5 py-0.5 rounded border cursor-pointer ${
                                  isDark ? 'bg-[#141312] border-white/[0.1] text-stone-400 hover:text-white' : 'bg-white border-[#E8E2D9] text-[#78716C] hover:text-[#1E1B18]'
                                }`}
                              >
                                {d}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <label className="font-semibold block mb-1 text-xs">
                            Net Weight (grams)
                          </label>
                          <input
                            type="text"
                            placeholder="e.g. 7.5g"
                            value={newProductForm.weight}
                            onChange={(e) => setNewProductForm(prev => ({ ...prev, weight: e.target.value }))}
                            className={`w-full px-3 py-2 rounded-xl border text-xs focus:outline-none focus:border-[#C5A880] ${
                              isDark ? 'border-white/[0.1] bg-[#141312] text-white' : 'border-[#E8E2D9] bg-white text-[#1E1B18]'
                            }`}
                          />
                          <div className="flex flex-wrap gap-1 mt-1">
                            {['5.0g (Light)', '8.5g', '15.0g', '28.0g'].map((w) => (
                              <button
                                key={w}
                                type="button"
                                onClick={() => setNewProductForm(prev => ({ ...prev, weight: w }))}
                                className={`text-[9.5px] px-1.5 py-0.5 rounded border cursor-pointer ${
                                  isDark ? 'bg-[#141312] border-white/[0.1] text-stone-400 hover:text-white' : 'bg-white border-[#E8E2D9] text-[#78716C] hover:text-[#1E1B18]'
                                }`}
                              >
                                {w}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* Editorial Description */}
                      <div>
                        <label className="font-semibold block mb-1 text-xs">
                          Artisan Story &amp; Description
                        </label>
                        <textarea
                          rows={2}
                          value={newProductForm.description}
                          onChange={(e) => setNewProductForm(prev => ({ ...prev, description: e.target.value }))}
                          className={`w-full px-3 py-2 rounded-xl border text-xs focus:outline-none focus:border-[#C5A880] resize-none ${
                            isDark ? 'border-white/[0.1] bg-[#141312] text-white' : 'border-[#E8E2D9] bg-white text-[#1E1B18]'
                          }`}
                        />
                      </div>

                      {/* Optional Per-Product SEO Metadata */}
                      <div className="grid grid-cols-1 gap-2.5 pt-1 border-t border-dashed border-[#E8E2D9]/60">
                        <div>
                          <label className="font-semibold block mb-1 text-xs">
                            SEO Page Title <span className={`font-normal ${isDark ? 'text-stone-400' : 'text-[#78716C]'}`}>(Optional)</span>
                          </label>
                          <input
                            type="text"
                            maxLength={80}
                            placeholder={`${newProductForm.name || 'Jewellery Title'} — Rass by Riddhima`}
                            value={newProductForm.seoTitle}
                            onChange={(e) => setNewProductForm(prev => ({ ...prev, seoTitle: e.target.value }))}
                            className={`w-full px-3 py-2 rounded-xl border text-xs focus:outline-none focus:border-[#C5A880] ${
                              isDark ? 'border-white/[0.1] bg-[#141312] text-white placeholder:text-stone-500' : 'border-[#E8E2D9] bg-white text-[#1E1B18] placeholder:text-[#9C948C]'
                            }`}
                          />
                        </div>
                        <div>
                          <label className="font-semibold block mb-1 text-xs">
                            SEO Meta Description <span className={`font-normal ${isDark ? 'text-stone-400' : 'text-[#78716C]'}`}>(Optional)</span>
                          </label>
                          <textarea
                            rows={2}
                            maxLength={160}
                            placeholder="Concise search snippet (defaults to Artisan Description)"
                            value={newProductForm.seoDescription}
                            onChange={(e) => setNewProductForm(prev => ({ ...prev, seoDescription: e.target.value }))}
                            className={`w-full px-3 py-2 rounded-xl border text-xs focus:outline-none focus:border-[#C5A880] resize-none ${
                              isDark ? 'border-white/[0.1] bg-[#141312] text-white placeholder:text-stone-500' : 'border-[#E8E2D9] bg-white text-[#1E1B18] placeholder:text-[#9C948C]'
                            }`}
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </form>

              {/* RIGHT COLUMN: LIVE STOREFRONT CARD PREVIEW */}
              <div className={`p-6 md:col-span-5 flex flex-col items-center justify-center ${
                addProductMobileTab === 'form' ? 'hidden md:flex' : 'flex'
              } ${isDark ? 'bg-[#181716]' : 'bg-[#F5F2EC]'}`}>
                <span className={`text-[10px] uppercase font-bold tracking-widest block mb-3 ${
                  isDark ? 'text-stone-300' : 'text-[#78716C]'
                }`}>
                  Live Storefront Preview
                </span>

                {/* Replica Product Card */}
                <div className={`w-full max-w-[260px] rounded-2xl border shadow-card overflow-hidden ${
                  isDark ? 'bg-[#141312] border-white/[0.1]' : 'bg-white border-[#E8E2D9]'
                }`}>
                  <div className="relative aspect-[4/5] bg-[#F1F5F9] overflow-hidden">
                    <img
                      src={getOptimizedImageUrl(newProductForm.image)}
                      alt="Preview"
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute top-2.5 left-2.5 bg-[#18181B] text-white text-[8.5px] font-bold px-2 py-0.5 rounded-full shadow-xs">
                      NEW PIECE
                    </span>
                    {newProductForm.originalPrice > newProductForm.price && (
                      <span className="absolute top-2.5 right-2.5 bg-[#8E6D87] text-white text-[8.5px] font-bold px-2 py-0.5 rounded-full shadow-xs">
                        {Math.round(((newProductForm.originalPrice - newProductForm.price) / newProductForm.originalPrice) * 100)}% OFF
                      </span>
                    )}
                  </div>
                  <div className="p-3.5 space-y-1.5">
                    <span className="text-[9.5px] uppercase tracking-wider text-[#C5A880] font-bold block">
                      {categoryDisplayNames[newProductForm.category] || 'Jewellery'}
                    </span>
                    <h4 className={`font-semibold text-xs truncate ${isDark ? 'text-white' : 'text-[#1E1B18]'}`}>
                      {newProductForm.name || 'Your Jewellery Title Here'}
                    </h4>

                    {/* Specifications Chip in Live Card */}
                    <div className="pt-0.5 pb-1">
                      <span className={`text-[9.5px] font-medium px-1.5 py-0.5 rounded border block truncate ${
                        isDark ? 'text-stone-400 bg-[#181716] border-white/[0.1]' : 'text-[#5C5652] bg-[#FAF8F5] border-[#E8E2D9]'
                      }`}>
                        ✦ {newProductForm.metal} • {newProductForm.gemstones}
                      </span>
                    </div>

                    <div className="flex items-baseline justify-between pt-0.5">
                      <div className="flex items-baseline space-x-1.5">
                        <span className={`font-bold font-mono text-sm ${isDark ? 'text-white' : 'text-[#1E1B18]'}`}>
                          ₹{Number(newProductForm.price || 0).toLocaleString('en-IN')}
                        </span>
                        {newProductForm.originalPrice > newProductForm.price ? (
                          <span className="text-[10.5px] font-mono text-stone-500 line-through">
                            ₹{Number(newProductForm.originalPrice).toLocaleString('en-IN')}
                          </span>
                        ) : null}
                      </div>
                      <span className="text-[10px] font-mono text-emerald-500 font-semibold">
                        {newProductForm.initialStock} in stock
                      </span>
                    </div>
                  </div>
                </div>

                <p className={`text-[10.5px] text-center mt-3 max-w-[230px] ${
                  isDark ? 'text-stone-400' : 'text-[#78716C]'
                }`}>
                  Exact replica seen by patrons upon publication.
                </p>
              </div>
            </div>

            {/* Sticky Bottom Action Bar (Always reachable on Mobile & Desktop) */}
            <div className={`px-4 sm:px-6 py-3 border-t flex items-center justify-between gap-2 shrink-0 pb-[max(0.75rem,env(safe-area-inset-bottom))] ${
              isDark ? 'bg-[#141312] border-white/[0.08]' : 'bg-white border-[#E8E2D9]'
            }`}>
              <button
                type="button"
                onClick={handleCloseProductModal}
                className={`px-3.5 py-2.5 rounded-xl border text-xs font-medium cursor-pointer transition-colors ${
                  isDark
                    ? 'border-white/[0.1] bg-[#1A1918] text-stone-300 hover:text-white hover:bg-white/[0.08]'
                    : 'border-[#E8E2D9] bg-white text-[#5C5652] hover:text-[#1E1B18] hover:bg-[#F5F2EC]'
                }`}
              >
                Cancel
              </button>

              <div className="flex items-center space-x-2">
                {!editingProductId && (
                  <button
                    type="button"
                    disabled={isPublishingProduct || isOptimizingImage}
                    onClick={() => handleSaveNewProduct(undefined, true)}
                    className={`hidden sm:inline-flex items-center space-x-1.5 px-4 py-2.5 rounded-xl border text-xs font-semibold cursor-pointer transition-colors disabled:opacity-50 ${
                      isDark
                        ? 'border-[#C5A880]/40 bg-[#C5A880]/10 text-[#C5A880] hover:bg-[#C5A880]/20'
                        : 'border-[#181615]/20 bg-[#FAF8F5] text-[#1E1B18] hover:bg-[#F2EFEA]'
                    }`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Save &amp; Add Another</span>
                  </button>
                )}

                <button
                  type="submit"
                  form="new-product-form"
                  disabled={isPublishingProduct || isOptimizingImage}
                  className={`px-5 py-2.5 rounded-xl text-xs font-bold tracking-wide shadow-sm flex items-center space-x-1.5 cursor-pointer transition-all active:scale-95 disabled:opacity-50 ${
                    isDark
                      ? 'bg-gradient-to-r from-[#C5A880] to-[#B8986C] text-[#0C0B0A] hover:brightness-110'
                      : 'bg-[#181615] hover:bg-[#8E6D87] text-white'
                  }`}
                >
                  {isPublishingProduct ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className={`w-3.5 h-3.5 ${isDark ? 'text-[#0C0B0A]' : 'text-[#C5A880]'}`} />
                  )}
                  <span>
                    {isPublishingProduct
                      ? (editingProductId ? 'Saving...' : 'Publishing...')
                      : (editingProductId ? 'Save Changes' : 'Publish Creation')}
                  </span>
                </button>
              </div>
            </div>

          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MANAGE PRODUCT VARIANTS (SIZES / FINISHES / PER-VARIANT STOCK)         */}
      {/* ===================================================================== */}
      {managingVariantsProduct && (
        <div className="fixed inset-0 z-50 overflow-y-auto flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-xs">
          <div className={`relative rounded-2xl max-w-2xl w-full border shadow-modal p-4 sm:p-6 max-h-[90vh] flex flex-col ${
            isDark ? 'bg-[#141312] border-white/[0.08] text-stone-100' : 'bg-white border-[#E8E2D9] text-[#1E1B18]'
          }`}>
            <div className={`flex items-center justify-between pb-3 border-b mb-3 shrink-0 ${isDark ? 'border-white/[0.08]' : 'border-[#E8E2D9]'}`}>
              <div>
                <h3 className="font-semibold text-sm flex items-center gap-2">
                  <Layers className="w-4 h-4 text-[#C5A880]" />
                  <span>Manage Sizes &amp; Variants</span>
                </h3>
                <p className={`text-[11px] mt-0.5 ${isDark ? 'text-stone-400' : 'text-[#78716C]'}`}>
                  {managingVariantsProduct.name} • Base price ₹{managingVariantsProduct.price.toLocaleString('en-IN')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setManagingVariantsProduct(null)}
                className="p-1.5 rounded-full hover:bg-black/10 cursor-pointer"
                aria-label="Close variant manager"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveVariants} className="flex-1 flex flex-col min-h-0">
              <div className="flex-1 overflow-y-auto space-y-2.5 pr-1 text-xs">
                {variantDrafts.map((v, vIdx) => (
                  <div
                    key={v.id || `new-${vIdx}`}
                    className={`p-3 rounded-xl border space-y-2.5 ${
                      isDark ? 'border-white/[0.08] bg-[#181716]' : 'border-[#E8E2D9] bg-[#FAF8F5]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-[#C5A880]">
                        {v.id ? `Variant #${vIdx + 1}` : `New Variant #${vIdx + 1}`}
                      </span>
                      <div className="flex items-center gap-2">
                        <label className="inline-flex items-center gap-1.5 text-[11px] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={v.isActive}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setVariantDrafts((curr) =>
                                curr.map((item, idx) => (idx === vIdx ? { ...item, isActive: checked } : item))
                              );
                            }}
                          />
                          <span>{v.isActive ? 'Active' : 'Inactive'}</span>
                        </label>
                        {!v.id && variantDrafts.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setVariantDrafts((curr) => curr.filter((_, idx) => idx !== vIdx))}
                            className="p-1 text-rose-500 hover:bg-rose-500/10 rounded cursor-pointer"
                            title="Remove unsaved variant"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[10px] opacity-75 mb-0.5">SKU *</label>
                        <input
                          type="text"
                          required
                          value={v.sku}
                          onChange={(e) => {
                            const val = e.target.value.toUpperCase();
                            setVariantDrafts((curr) =>
                              curr.map((item, idx) => (idx === vIdx ? { ...item, sku: val } : item))
                            );
                          }}
                          className={`w-full px-2.5 py-1.5 rounded-lg border font-mono text-[11px] ${
                            isDark ? 'border-white/[0.1] bg-[#141312] text-white' : 'border-[#E8E2D9] bg-white'
                          }`}
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] opacity-75 mb-0.5">Option Type</label>
                        <input
                          type="text"
                          placeholder="Size / Finish"
                          value={v.optionType}
                          onChange={(e) => {
                            const val = e.target.value;
                            setVariantDrafts((curr) =>
                              curr.map((item, idx) => (idx === vIdx ? { ...item, optionType: val } : item))
                            );
                          }}
                          className={`w-full px-2.5 py-1.5 rounded-lg border text-[11px] ${
                            isDark ? 'border-white/[0.1] bg-[#141312] text-white' : 'border-[#E8E2D9] bg-white'
                          }`}
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] opacity-75 mb-0.5">Option Value / Label *</label>
                        <input
                          type="text"
                          required
                          placeholder="e.g. Size 7"
                          value={v.optionValue}
                          onChange={(e) => {
                            const val = e.target.value;
                            setVariantDrafts((curr) =>
                              curr.map((item, idx) =>
                                idx === vIdx ? { ...item, optionValue: val, variantName: val } : item
                              )
                            );
                          }}
                          className={`w-full px-2.5 py-1.5 rounded-lg border text-[11px] ${
                            isDark ? 'border-white/[0.1] bg-[#141312] text-white' : 'border-[#E8E2D9] bg-white'
                          }`}
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] opacity-75 mb-0.5">Available Stock *</label>
                        <input
                          type="number"
                          min={0}
                          required
                          value={v.stockQuantity}
                          onChange={(e) => {
                            const val = Math.max(0, Number(e.target.value) || 0);
                            setVariantDrafts((curr) =>
                              curr.map((item, idx) => (idx === vIdx ? { ...item, stockQuantity: val } : item))
                            );
                          }}
                          className={`w-full px-2.5 py-1.5 rounded-lg border font-mono text-[11px] ${
                            isDark ? 'border-white/[0.1] bg-[#141312] text-white' : 'border-[#E8E2D9] bg-white'
                          }`}
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] opacity-75 mb-0.5">Price Override ₹ (Opt.)</label>
                        <input
                          type="number"
                          min={0}
                          placeholder={`${managingVariantsProduct.price}`}
                          value={v.priceOverride}
                          onChange={(e) => {
                            const val = e.target.value;
                            setVariantDrafts((curr) =>
                              curr.map((item, idx) => (idx === vIdx ? { ...item, priceOverride: val } : item))
                            );
                          }}
                          className={`w-full px-2.5 py-1.5 rounded-lg border font-mono text-[11px] ${
                            isDark ? 'border-white/[0.1] bg-[#141312] text-white' : 'border-[#E8E2D9] bg-white'
                          }`}
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] opacity-75 mb-0.5">Low Stock Alert</label>
                        <input
                          type="number"
                          min={0}
                          value={v.lowStockThreshold}
                          onChange={(e) => {
                            const val = Math.max(0, Number(e.target.value) || 0);
                            setVariantDrafts((curr) =>
                              curr.map((item, idx) => (idx === vIdx ? { ...item, lowStockThreshold: val } : item))
                            );
                          }}
                          className={`w-full px-2.5 py-1.5 rounded-lg border font-mono text-[11px] ${
                            isDark ? 'border-white/[0.1] bg-[#141312] text-white' : 'border-[#E8E2D9] bg-white'
                          }`}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className={`pt-3 mt-3 border-t flex items-center justify-between gap-2 shrink-0 text-xs ${
                isDark ? 'border-white/[0.08]' : 'border-[#E8E2D9]'
              }`}>
                <button
                  type="button"
                  onClick={() => {
                    const idx = variantDrafts.length + 1;
                    const baseSku = (managingVariantsProduct.sku || managingVariantsProduct.id).replace(/[^A-Z0-9-]/gi, '').slice(0, 14).toUpperCase();
                    setVariantDrafts((curr) => [
                      ...curr,
                      {
                        sku: `${baseSku}-V${idx}`,
                        variantName: `Option ${idx}`,
                        optionType: curr[0]?.optionType && curr[0].optionType !== 'Standard' ? curr[0].optionType : 'Size',
                        optionValue: `Option ${idx}`,
                        priceOverride: '',
                        stockQuantity: 5,
                        lowStockThreshold: 2,
                        isActive: true,
                      },
                    ]);
                  }}
                  className={`px-3 py-2 rounded-xl border font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                    isDark ? 'border-white/[0.1] bg-[#1A1918] text-[#C5A880] hover:bg-white/[0.06]' : 'border-[#E8E2D9] bg-[#FAF8F5] text-[#1E1B18]'
                  }`}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Variant</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setManagingVariantsProduct(null)}
                    className={`px-3.5 py-2 rounded-xl border cursor-pointer ${
                      isDark ? 'border-white/[0.1] hover:bg-[#1A1918]' : 'border-[#E8E2D9] hover:bg-[#FAF8F5]'
                    }`}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingVariants}
                    className="px-4 py-2 rounded-xl bg-[#C5A880] hover:brightness-105 text-[#0C0B0A] font-bold cursor-pointer disabled:opacity-50"
                  >
                    {isSavingVariants ? 'Saving...' : 'Save Variants'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {quickAdjustVariant && (
        <div className="fixed inset-0 z-50 overflow-y-auto flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-xs">
          <div className="relative bg-[#141312] rounded-xl max-w-sm w-full border border-white/[0.08] shadow-modal p-4 sm:p-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.08] mb-3">
              <h3 className="font-semibold text-sm text-stone-100">Batch Adjust Stock</h3>
              <button onClick={() => setQuickAdjustVariant(null)} className="p-1 text-stone-400 hover:text-stone-100 cursor-pointer transition-colors">
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-stone-400 mb-3">
              SKU: <strong className="font-mono text-stone-100">{quickAdjustVariant.sku}</strong> (Current: {quickAdjustVariant.stockQuantity} units)
            </p>

            <form onSubmit={handleApplyQuickRestockModal} className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-stone-100 mb-1">Units Delta (+ / -)</label>
                <div className="flex items-center space-x-2">
                  {[-5, -1, 1, 5, 10, 25].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setQuickAdjustUnits(preset)}
                      className={`px-2 py-1 rounded text-xs font-medium border cursor-pointer transition-colors ${
                        quickAdjustUnits === preset ? 'bg-[#292624] text-white border-[#292624]' : 'bg-[#141312] border-white/[0.08] hover:bg-[#1A1918] text-stone-100'
                      }`}
                    >
                      {preset > 0 ? `+${preset}` : preset}
                    </button>
                  ))}
                </div>
                <input
                  type="number"
                  value={quickAdjustUnits}
                  onChange={(e) => setQuickAdjustUnits(Number(e.target.value))}
                  className="w-full mt-2 px-3 py-1.5 rounded border border-white/[0.08] bg-[#141312] text-xs font-bold text-stone-100 focus:outline-none focus:border-[#B49A6C]"
                />
              </div>

              <div>
                <label className="block font-medium text-stone-100 mb-1">Reason / Reference</label>
                <input
                  type="text"
                  required
                  value={quickAdjustReason}
                  onChange={(e) => setQuickAdjustReason(e.target.value)}
                  className="w-full px-3 py-1.5 rounded border border-white/[0.08] bg-[#141312] text-xs text-stone-100 focus:outline-none focus:border-[#B49A6C]"
                />
              </div>

              <div className="pt-2 border-t border-white/[0.08] flex justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setQuickAdjustVariant(null)}
                  className="px-3 py-1.5 rounded border border-white/[0.08] text-xs font-medium hover:bg-[#1A1918] text-stone-100 cursor-pointer transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded bg-[#292624] text-white text-xs font-medium hover:bg-[#1C1A18] cursor-pointer transition-colors"
                >
                  Apply Update
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 7. MODAL: ASSIGN TRACKING / COURIER AWB */}
      {/* ===================================================================== */}
      {trackingOrder && (
        <div className="fixed inset-0 z-50 overflow-y-auto flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-xs">
          <div className="relative bg-[#141312] rounded-xl max-w-sm w-full border border-white/[0.08] shadow-modal p-4 sm:p-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.08] mb-3">
              <h3 className="font-semibold text-sm text-stone-100">Assign Courier & Manifest</h3>
              <button onClick={() => setTrackingOrder(null)} className="p-1 text-stone-400 hover:text-stone-100 cursor-pointer transition-colors">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveTracking} className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-stone-100 mb-1">Courier Partner</label>
                <select
                  value={courierPartner}
                  onChange={(e) => setCourierPartner(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded border border-white/[0.08] bg-[#141312] text-xs text-stone-100 focus:outline-none focus:border-[#B49A6C]"
                >
                  <option value="Shiprocket Express">Shiprocket Express</option>
                  <option value="Delhivery Surface">Delhivery Surface</option>
                  <option value="BlueDart Air Insured">BlueDart Air Insured</option>
                  <option value="Direct Hand Delivery">Direct Hand Delivery</option>
                </select>
              </div>

              <div>
                <label className="block font-medium text-stone-100 mb-1">AWB Number</label>
                <input
                  type="text"
                  required
                  value={awbNumber}
                  onChange={(e) => setAwbNumber(e.target.value)}
                  className="w-full px-3 py-1.5 rounded border border-white/[0.08] bg-[#141312] text-xs font-mono uppercase text-stone-100 focus:outline-none focus:border-[#B49A6C]"
                />
              </div>

              <div className="pt-2 border-t border-white/[0.08] flex justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setTrackingOrder(null)}
                  className="px-3 py-1.5 rounded border border-white/[0.08] text-xs font-medium hover:bg-[#1A1918] text-stone-100 cursor-pointer transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded bg-[#292624] text-white text-xs font-medium hover:bg-[#1C1A18] cursor-pointer transition-colors"
                >
                  Save & Mark Shipped
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 8. MODAL: INTUITIVE PROMOTIONAL COUPON CREATION                      */}
      {/* ===================================================================== */}
      {isNewCouponModalOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs animate-fadeIn">
          <div className="relative bg-[#141312] rounded-2xl max-w-lg w-full border border-white/[0.08] shadow-modal p-6 sm:p-7 max-h-[92vh] overflow-y-auto space-y-5">
            
            {/* Header */}
            <div className="flex items-center justify-between pb-4 border-b border-white/[0.08]">
              <div className="flex items-center space-x-3">
                <div className="w-9 h-9 rounded-full bg-[#1A1619] border border-[#E2D5E5] flex items-center justify-center text-[#A783A2]">
                  <Tag className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-serif text-base font-bold text-stone-100">
                    Create Promotional Privilege
                  </h3>
                  <p className="text-[11px] text-stone-400">
                    Define storewide discount codes or client-specific celebrations.
                  </p>
                </div>
              </div>
              <button 
                onClick={() => setIsNewCouponModalOpen(false)} 
                className="w-7 h-7 rounded-full flex items-center justify-center text-stone-400 hover:text-stone-100 hover:bg-stone-100 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Quick Presets for Instant 1-Click Setup */}
            <div className="space-y-2">
              <span className="text-[11px] font-semibold text-stone-400 uppercase tracking-wider block">
                Quick Presets
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[
                  { label: 'Festive 20%', code: 'FESTIVE20', type: 'percentage', val: 20, min: 2999, cap: 10000 },
                  { label: 'Welcome 10%', code: 'WELCOME10', type: 'percentage', val: 10, min: 1999, cap: 3000 },
                  { label: 'Flat ₹500', code: 'RASS500', type: 'fixed_amount', val: 500, min: 2500, cap: 500 },
                  { label: 'VIP ₹5,000', code: 'HEIRLOOM5000', type: 'fixed_amount', val: 5000, min: 50000, cap: 5000 },
                ].map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => {
                      setCouponForm({
                        code: p.code,
                        discountType: p.type as any,
                        discountValue: p.val,
                        minOrderValue: p.min,
                        maxDiscountCap: p.cap,
                        maxRedemptions: 250,
                        maxPerCustomer: 1,
                      });
                    }}
                    className="p-2 rounded-lg border border-white/[0.08] hover:border-[#B49A6C] bg-[#1A1918] hover:bg-[#141312] text-center transition-all cursor-pointer group"
                  >
                    <span className="text-xs font-semibold text-stone-100 group-hover:text-[#C5A880] block">{p.label}</span>
                    <span className="text-[10px] text-stone-400 block mt-0.5">Min ₹{p.min.toLocaleString('en-IN')}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Form */}
            <form onSubmit={handleSaveCoupon} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-stone-100 mb-1">
                  Promotional Code
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. FESTIVE20"
                  value={couponForm.code}
                  onChange={(e) => setCouponForm({ ...couponForm, code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-white/[0.08] bg-[#141312] text-xs font-mono font-bold tracking-wider uppercase text-stone-100 focus:outline-none focus:border-[#B49A6C]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-stone-100 mb-1">Discount Type</label>
                  <select
                    value={couponForm.discountType}
                    onChange={(e) => setCouponForm({ ...couponForm, discountType: e.target.value as any })}
                    className="w-full px-3 py-2 rounded-lg border border-white/[0.08] bg-[#141312] text-xs text-stone-100 focus:outline-none focus:border-[#B49A6C] cursor-pointer"
                  >
                    <option value="percentage">Percentage (%)</option>
                    <option value="fixed_amount">Flat Amount (INR)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-stone-100 mb-1">
                    {couponForm.discountType === 'percentage' ? 'Rate (%)' : 'Amount (₹)'}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={couponForm.discountType === 'percentage' ? 100 : undefined}
                    required
                    value={couponForm.discountValue}
                    onChange={(e) => setCouponForm({ ...couponForm, discountValue: Number(e.target.value) })}
                    className="w-full px-3.5 py-2 rounded-lg border border-white/[0.08] bg-[#141312] text-xs font-bold text-stone-100 focus:outline-none focus:border-[#B49A6C]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-stone-100 mb-1">
                    Minimum Order Value (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={couponForm.minOrderValue}
                    onChange={(e) => setCouponForm({ ...couponForm, minOrderValue: Number(e.target.value) })}
                    className="w-full px-3.5 py-2 rounded-lg border border-white/[0.08] bg-[#141312] text-xs text-stone-100 focus:outline-none focus:border-[#B49A6C]"
                  />
                  <span className="text-[10px] text-stone-400 block mt-0.5">0 for no minimum</span>
                </div>

                <div>
                  <label className="block font-semibold text-stone-100 mb-1">
                    Maximum Discount Cap (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={couponForm.maxDiscountCap}
                    onChange={(e) => setCouponForm({ ...couponForm, maxDiscountCap: Number(e.target.value) })}
                    className="w-full px-3.5 py-2 rounded-lg border border-white/[0.08] bg-[#141312] text-xs text-stone-100 focus:outline-none focus:border-[#B49A6C]"
                  />
                  <span className="text-[10px] text-stone-400 block mt-0.5">Maximum deduction limit</span>
                </div>
              </div>

              {/* Live Commercial Rule Explanation Box */}
              <div className="p-3.5 rounded-xl bg-[#1A1918] border border-white/[0.08] space-y-1">
                <span className="text-[10.5px] uppercase font-bold tracking-wider text-[#C5A880] block">
                  Rule Summary
                </span>
                <p className="text-xs text-stone-100">
                  Patrons receive{' '}
                  <strong>
                    {couponForm.discountType === 'percentage'
                      ? `${couponForm.discountValue}% OFF`
                      : `₹${Number(couponForm.discountValue).toLocaleString('en-IN')} OFF`}
                  </strong>
                  {couponForm.minOrderValue > 0 ? (
                    <> whenever their cart reaches at least <strong>₹{Number(couponForm.minOrderValue).toLocaleString('en-IN')}</strong>.</>
                  ) : (
                    <> on all order totals.</>
                  )}
                  {couponForm.maxDiscountCap > 0 && couponForm.discountType === 'percentage' && (
                    <> Maximum benefit is capped at ₹{Number(couponForm.maxDiscountCap).toLocaleString('en-IN')}.</>
                  )}
                </p>
              </div>

              <div className="pt-3 border-t border-white/[0.08] flex items-center justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setIsNewCouponModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-white/[0.08] text-stone-400 hover:bg-white/[0.04] font-medium cursor-pointer transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-lg bg-gradient-to-r from-[#C5A880] to-[#B8986C] text-[#0C0B0A] font-semibold hover:brightness-110 cursor-pointer transition-colors shadow-xs"
                >
                  Create &amp; Activate Promotion
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 9. MODAL: EFFORTLESS MANUAL ORDER CREATION (CONCIERGE / WHATSAPP)   */}
      {/* CHARCOAL, BLACK & WHITE EYE-FRIENDLY LUXURY SUITE                   */}
      {/* ===================================================================== */}
      {isManualOrderModalOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs animate-fadeIn">
          <div className="relative bg-[#141312] rounded-2xl max-w-2xl w-full border border-white/[0.1] shadow-2xl p-6 sm:p-8 max-h-[92vh] overflow-y-auto space-y-6">
            
            {/* Header: Crisp Charcoal & White */}
            <div className="flex items-center justify-between pb-4 border-b border-white/[0.1]">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-xl bg-[#18181B] text-white flex items-center justify-center">
                  <ShoppingCart className="w-5 h-5 text-[#C5A880]" />
                </div>
                <div>
                  <h3 className="font-semibold text-base sm:text-lg text-white">
                    Create Client Order
                  </h3>
                  <p className="text-[11px] text-stone-400">
                    For WhatsApp, Instagram, or phone concierge clients. Issues official tax bill &amp; reserves stock.
                  </p>
                </div>
              </div>
              <button 
                onClick={() => setIsManualOrderModalOpen(false)} 
                className="w-8 h-8 rounded-full flex items-center justify-center text-stone-400 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateManualOrder} className="space-y-5 text-xs">
              
              {/* Section 1: Client Information */}
              <div className="space-y-3">
                <span className="text-[11px] font-bold text-white uppercase tracking-wider block">
                  1. Client Details &amp; Destination
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block font-semibold text-white mb-1">Client Full Name *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Radhika Goenka"
                      value={manualOrderForm.customerName}
                      onChange={(e) => setManualOrderForm({ ...manualOrderForm, customerName: e.target.value })}
                      className="w-full px-4 py-2.5 rounded-xl border border-white/[0.1] bg-[#1A1918] text-xs text-white placeholder:text-stone-500 focus:outline-none focus:border-[#C5A880] focus:ring-2 focus:ring-[#C5A880]/20"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-white mb-1">Contact Phone / WhatsApp *</label>
                    <input
                      type="tel"
                      required
                      placeholder="e.g. +91 98201 54321"
                      value={manualOrderForm.phone}
                      onChange={(e) => setManualOrderForm({ ...manualOrderForm, phone: e.target.value })}
                      className="w-full px-4 py-2.5 rounded-xl border border-white/[0.1] bg-[#1A1918] text-xs text-white placeholder:text-stone-500 focus:outline-none focus:border-[#C5A880] focus:ring-2 focus:ring-[#C5A880]/20"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div className="sm:col-span-2">
                    <label className="block font-semibold text-white mb-1">Shipping Address</label>
                    <input
                      type="text"
                      placeholder="e.g. 14 Jubilee Hills, Road No 36"
                      value={manualOrderForm.shippingAddress}
                      onChange={(e) => setManualOrderForm({ ...manualOrderForm, shippingAddress: e.target.value })}
                      className="w-full px-4 py-2.5 rounded-xl border border-white/[0.1] bg-[#1A1918] text-xs text-white placeholder:text-stone-500 focus:outline-none focus:border-[#C5A880] focus:ring-2 focus:ring-[#C5A880]/20"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-white mb-1">City</label>
                    <input
                      type="text"
                      placeholder="e.g. Hyderabad"
                      value={manualOrderForm.city}
                      onChange={(e) => setManualOrderForm({ ...manualOrderForm, city: e.target.value })}
                      className="w-full px-4 py-2.5 rounded-xl border border-white/[0.1] bg-[#1A1918] text-xs text-white placeholder:text-stone-500 focus:outline-none focus:border-[#C5A880] focus:ring-2 focus:ring-[#C5A880]/20"
                    />
                  </div>
                </div>
              </div>

              {/* Section 2: Jewellery Piece Selection */}
              <div className="space-y-3 pt-3 border-t border-white/[0.1]">
                <span className="text-[11px] font-bold text-white uppercase tracking-wider block">
                  2. Select Jewellery Piece
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5">
                  <div className="sm:col-span-8">
                    <label className="block font-semibold text-white mb-1">Piece Selection</label>
                    <select
                      value={manualOrderForm.productId}
                      onChange={(e) => setManualOrderForm({ ...manualOrderForm, productId: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-white/[0.1] bg-[#141312] text-xs text-white focus:outline-none focus:border-[#C5A880] focus:ring-2 focus:ring-[#C5A880]/20 cursor-pointer"
                    >
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} — ₹{p.price.toLocaleString('en-IN')} ({p.categoryDisplay})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-4">
                    <label className="block font-semibold text-white mb-1">Quantity</label>
                    <input
                      type="number"
                      min={1}
                      value={manualOrderForm.quantity}
                      onChange={(e) => setManualOrderForm({ ...manualOrderForm, quantity: Math.max(1, Number(e.target.value)) })}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-white/[0.1] bg-[#141312] text-xs font-bold font-mono text-white focus:outline-none focus:border-[#C5A880] focus:ring-2 focus:ring-[#C5A880]/20"
                    />
                  </div>
                </div>

                {/* Visual Confirmation Card for Selected Piece */}
                {(() => {
                  const selectedPiece = products.find(p => p.id === manualOrderForm.productId) || products[0];
                  if (!selectedPiece) return null;
                  return (
                    <div className="flex items-center space-x-3 p-3 rounded-xl bg-[#181716] border border-white/[0.1]">
                      <img
                        src={getOptimizedImageUrl(selectedPiece.image)}
                        alt={selectedPiece.name}
                        className="w-12 h-12 rounded-lg object-cover bg-[#141312] border border-white/[0.1] shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <span className="font-semibold text-xs text-white block truncate">
                          {selectedPiece.name}
                        </span>
                        <span className="text-[10.5px] text-stone-400 block truncate">
                          {selectedPiece.categoryDisplay} • SKU: {selectedPiece.sku}
                        </span>
                        <div className="flex items-center space-x-2 pt-0.5">
                          <span className="font-mono font-bold text-xs text-white">
                            ₹{selectedPiece.price.toLocaleString('en-IN')}
                          </span>
                          <span className="text-[10px] text-stone-400">
                            (Stock: {selectedPiece.stockCount} units available)
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* Commercial Terms */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-1">
                  <div>
                    <label className="block font-semibold text-white mb-1">Privilege Discount (₹)</label>
                    <input
                      type="number"
                      min={0}
                      placeholder="0"
                      value={manualOrderForm.discountAmount}
                      onChange={(e) => setManualOrderForm({ ...manualOrderForm, discountAmount: Number(e.target.value) })}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-white/[0.1] bg-[#141312] text-xs font-bold font-mono text-white focus:outline-none focus:border-[#C5A880] focus:ring-2 focus:ring-[#C5A880]/20"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-white mb-1">Payment Method</label>
                    <select
                      value={manualOrderForm.paymentMethod}
                      onChange={(e) => setManualOrderForm({ ...manualOrderForm, paymentMethod: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-white/[0.1] bg-[#141312] text-xs text-white focus:outline-none focus:border-[#C5A880] focus:ring-2 focus:ring-[#C5A880]/20 cursor-pointer"
                    >
                      <option value="Prepaid UPI / Bank Transfer">Prepaid UPI / Bank Transfer</option>
                      <option value="Cash on Delivery (Air Express)">Cash on Delivery (COD)</option>
                      <option value="Credit / Debit Card (Razorpay)">Credit / Debit Card</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-white mb-1">Payment Status</label>
                    <select
                      value={manualOrderForm.paymentStatus}
                      onChange={(e) => setManualOrderForm({ ...manualOrderForm, paymentStatus: e.target.value as any })}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-white/[0.1] bg-[#141312] text-xs text-white focus:outline-none focus:border-[#C5A880] focus:ring-2 focus:ring-[#C5A880]/20 cursor-pointer"
                    >
                      <option value="captured">Captured / Paid</option>
                      <option value="pending">Pending Payment</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Matte Charcoal Summary Box */}
              {(() => {
                const prod = products.find(p => p.id === manualOrderForm.productId) || products[0];
                const price = prod?.price || 0;
                const sub = price * (manualOrderForm.quantity || 1);
                const disc = Math.min(sub, Number(manualOrderForm.discountAmount || 0));
                const total = Math.max(0, sub - disc);
                return (
                  <div className="p-4.5 rounded-2xl bg-[#18181B] text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
                    <div>
                      <span className="text-[10px] uppercase font-bold tracking-widest text-[#C5A880] block">
                        Commercial Total Breakdown
                      </span>
                      <span className="font-medium text-xs text-stone-200">
                        {prod?.name || 'Selected Piece'} (x{manualOrderForm.quantity || 1})
                      </span>
                    </div>
                    <div className="text-right">
                      {disc > 0 && (
                        <span className="text-[11px] text-emerald-400 block font-mono">
                          Discount: -₹{disc.toLocaleString('en-IN')}
                        </span>
                      )}
                      <span className="text-xl font-bold font-mono text-white">
                        Total: ₹{total.toLocaleString('en-IN')}
                      </span>
                    </div>
                  </div>
                );
              })()}

              <div className="pt-3 border-t border-white/[0.1] flex items-center justify-end space-x-3">
                <button
                  type="button"
                  onClick={() => setIsManualOrderModalOpen(false)}
                  className="px-5 py-2.5 rounded-xl border border-white/[0.1] bg-[#141312] text-stone-400 hover:text-white hover:bg-neutral-50 font-medium cursor-pointer transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-6 py-2.5 rounded-xl bg-[#18181B] hover:bg-black text-white font-semibold cursor-pointer transition-colors shadow-sm"
                >
                  Confirm Order &amp; Open Invoice
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

      {/* Supabase Database Diagnostics Modal */}
      <DatabaseDiagnosticsModal
        isOpen={isDiagnosticsOpen}
        onClose={() => setIsDiagnosticsOpen(false)}
      />

      {/* Festive Campaign Storefront Popup Preview Dialog */}
      <WelcomeOfferModal
        isOpen={isPreviewFestiveOpen}
        onClose={() => setIsPreviewFestiveOpen(false)}
        onApplyAndShop={() => setIsPreviewFestiveOpen(false)}
        campaign={festiveCampaign}
      />

          {/* ===================================================================== */}
      {/* 4. MOBILE BOTTOM ACTION BAR (Sticky luxury quick navigation for mobile) */}
      {/* ===================================================================== */}
      <nav aria-label="Mobile Admin Navigation" className={`fixed bottom-0 left-0 right-0 z-40 md:hidden border-t backdrop-blur-xl transition-colors duration-200 px-3 py-2 ${
        isDark ? 'bg-[#100F0E]/95 border-white/[0.1] text-stone-300' : 'bg-white/95 border-[#E8E2D9] text-[#1E1B18]'
      }`}>
        <div className="flex items-center justify-around max-w-lg mx-auto">
          {/* 1. Overview */}
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className={`flex flex-col items-center justify-center py-1 px-2 rounded-xl transition-colors cursor-pointer ${
              activeTab === 'overview'
                ? isDark ? 'text-[#C5A880] font-bold' : 'text-[#8E6D87] font-bold'
                : 'text-stone-400 hover:text-stone-200'
            }`}
          >
            <LayoutDashboard className="w-5 h-5 mb-0.5" />
            <span className="text-[10px] tracking-tight">Overview</span>
          </button>

          {/* 2. Orders */}
          <button
            type="button"
            onClick={() => setActiveTab('orders')}
            className={`flex flex-col items-center justify-center py-1 px-2 rounded-xl transition-colors relative cursor-pointer ${
              activeTab === 'orders'
                ? isDark ? 'text-[#C5A880] font-bold' : 'text-[#8E6D87] font-bold'
                : 'text-stone-400 hover:text-stone-200'
            }`}
          >
            <ShoppingBag className="w-5 h-5 mb-0.5" />
            {orders.filter(o => o.status === 'Processing').length > 0 && (
              <span className="absolute -top-1 right-1 w-4 h-4 rounded-full bg-rose-500 text-white text-[9px] font-bold flex items-center justify-center">
                {orders.filter(o => o.status === 'Processing').length}
              </span>
            )}
            <span className="text-[10px] tracking-tight">Orders</span>
          </button>

          {/* 3. CENTER ELEVATED: + Add Product Button */}
          <button
            type="button"
            onClick={() => {
              setEditingProductId(null);
              setNewProductForm(getInitialProductForm());
              setIsNewProductModalOpen(true);
            }}
            className="flex flex-col items-center justify-center -mt-5 cursor-pointer group"
          >
            <div className={`w-12 h-12 rounded-full flex items-center justify-center shadow-lg transition-transform active:scale-95 border-2 ${
              isDark
                ? 'bg-gradient-to-r from-[#C5A880] to-[#B8986C] text-[#0C0B0A] border-[#100F0E] shadow-[#C5A880]/20'
                : 'bg-[#181615] text-[#C5A880] border-white shadow-stone-800/20'
            }`}>
              <Plus className="w-6 h-6 stroke-[2.5]" />
            </div>
            <span className={`text-[9.5px] font-bold mt-1 ${isDark ? 'text-[#C5A880]' : 'text-[#1E1B18]'}`}>
              + Product
            </span>
          </button>

          {/* 4. Stock / Products */}
          <button
            type="button"
            onClick={() => setActiveTab('products')}
            className={`flex flex-col items-center justify-center py-1 px-2 rounded-xl transition-colors cursor-pointer ${
              activeTab === 'products'
                ? isDark ? 'text-[#C5A880] font-bold' : 'text-[#8E6D87] font-bold'
                : 'text-stone-400 hover:text-stone-200'
            }`}
          >
            <Boxes className="w-5 h-5 mb-0.5" />
            <span className="text-[10px] tracking-tight">Stock</span>
          </button>

          {/* 5. Coupons / More */}
          <button
            type="button"
            onClick={() => setActiveTab('coupons')}
            className={`flex flex-col items-center justify-center py-1 px-2 rounded-xl transition-colors cursor-pointer ${
              activeTab === 'coupons'
                ? isDark ? 'text-[#C5A880] font-bold' : 'text-[#8E6D87] font-bold'
                : 'text-stone-400 hover:text-stone-200'
            }`}
          >
            <Tag className="w-5 h-5 mb-0.5" />
            <span className="text-[10px] tracking-tight">Coupons</span>
          </button>
        </div>
      </nav>
    </div>
  );
};
