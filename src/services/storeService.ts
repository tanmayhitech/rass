import { broadcastCatalogChange } from './realtimeSync';
import { authService } from './authService';
import { 
  Product, 
  ProductGalleryImage,
  ProductVariant, 
  InventoryMovement, 
  ProductStatus, 
  ProductCategory,
  Order
} from '../types';
import { PRODUCTS } from '../data/products';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

const STORAGE_KEYS = {
  PRODUCTS: 'rass_db_products_v3',
  VARIANTS: 'rass_db_variants_v3',
  MOVEMENTS: 'rass_db_inventory_movements',
  ORDERS: 'rass_orders',
};

// Deprecated legacy non-client dummy products that must never be loaded
const DEPRECATED_LEGACY_IDS = new Set([
  'rass-ring-01',
  'rass-earring-01',
  'rass-kangan-01',
  'rass-kangna-01',
  'rass-kangna-02',
  'rass-necklace-01',
  'rass-bracelet-01',
]);

// Categories that have 0 client products (must remain empty unless new products are added via admin)
const ZERO_PRODUCT_CATEGORIES = new Set([
  'rings',
  'kangan-sets',
  'kangna',
  'bracelets',
  'necklaces',
  'earrings',
]);

// Initial Variants generated from PRODUCTS
const INITIAL_VARIANTS: ProductVariant[] = [
  {
    id: 'var-jhumka-01-std',
    productId: 'rass-jhumka-01',
    sku: 'RASS-JHM-01-STD',
    variantName: 'Standard Pair',
    optionType: 'Size',
    optionValue: 'Standard',
    isActive: true,
    stockQuantity: 25,
    reservedQuantity: 0,
    lowStockThreshold: 4,
  },
  {
    id: 'var-wst-01-std',
    productId: 'rass-wst-01',
    sku: 'RASS-WST-001',
    variantName: 'Standard (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-wst-02-std',
    productId: 'rass-wst-02',
    sku: 'RASS-WST-002',
    variantName: 'Standard (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-wst-03-std',
    productId: 'rass-wst-03',
    sku: 'RASS-WST-003',
    variantName: 'Standard (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-wst-04-std',
    productId: 'rass-wst-04',
    sku: 'RASS-WST-004',
    variantName: 'Standard (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-wst-05-std',
    productId: 'rass-wst-05',
    sku: 'RASS-WST-005',
    variantName: 'Standard (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-wst-06-std',
    productId: 'rass-wst-06',
    sku: 'RASS-WST-006',
    variantName: 'Standard (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-wst-07-std',
    productId: 'rass-wst-07',
    sku: 'RASS-WST-007',
    variantName: 'Standard (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-wst-08-std',
    productId: 'rass-wst-08',
    sku: 'RASS-WST-008',
    variantName: 'Standard (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-wst-09-std',
    productId: 'rass-wst-09',
    sku: 'RASS-WST-009',
    variantName: 'Standard (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-wst-10-std',
    productId: 'rass-wst-10',
    sku: 'RASS-WST-010',
    variantName: 'Standard (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-wst-11-std',
    productId: 'rass-wst-11',
    sku: 'RASS-WST-011',
    variantName: 'Standard (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-wst-12-std',
    productId: 'rass-wst-12',
    sku: 'RASS-WST-012',
    variantName: 'Standard (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-wst-13-std',
    productId: 'rass-wst-13',
    sku: 'RASS-WST-013',
    variantName: 'Standard (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-wst-14-std',
    productId: 'rass-wst-14',
    sku: 'RASS-WST-014',
    variantName: 'Standard (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-ear-01-std',
    productId: 'rass-ear-01',
    sku: 'RASS-EAR-001',
    variantName: 'Standard Pair (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-ear-02-std',
    productId: 'rass-ear-02',
    sku: 'RASS-EAR-002',
    variantName: 'Standard Pair (2 Pieces)',
    optionType: 'Edition',
    optionValue: '2 Pieces',
    isActive: true,
    stockQuantity: 2,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-ear-03-std',
    productId: 'rass-ear-03',
    sku: 'RASS-EAR-003',
    variantName: 'Standard Pair (2 Pieces)',
    optionType: 'Edition',
    optionValue: '2 Pieces',
    isActive: true,
    stockQuantity: 2,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-ear-04-std',
    productId: 'rass-ear-04',
    sku: 'RASS-EAR-004',
    variantName: 'Standard Pair (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-ear-05-std',
    productId: 'rass-ear-05',
    sku: 'RASS-EAR-005',
    variantName: 'Standard Pair (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-ear-06-std',
    productId: 'rass-ear-06',
    sku: 'RASS-EAR-006',
    variantName: 'Standard Pair (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-ear-07-std',
    productId: 'rass-ear-07',
    sku: 'RASS-EAR-007',
    variantName: 'Standard Pair (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-ear-08-std',
    productId: 'rass-ear-08',
    sku: 'RASS-EAR-008',
    variantName: 'Standard Pair (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-ear-09-std',
    productId: 'rass-ear-09',
    sku: 'RASS-EAR-009',
    variantName: 'Standard Pair (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-ear-10-std',
    productId: 'rass-ear-10',
    sku: 'RASS-EAR-010',
    variantName: 'Standard Pair (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-ear-11-std',
    productId: 'rass-ear-11',
    sku: 'RASS-EAR-011',
    variantName: 'Standard Pair (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-ear-12-std',
    productId: 'rass-ear-12',
    sku: 'RASS-EAR-012',
    variantName: 'Standard Pair (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-ear-13-std',
    productId: 'rass-ear-13',
    sku: 'RASS-EAR-013',
    variantName: 'Standard Pair (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-ear-14-std',
    productId: 'rass-ear-14',
    sku: 'RASS-EAR-014',
    variantName: 'Standard Pair (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-ear-15-std',
    productId: 'rass-ear-15',
    sku: 'RASS-EAR-015',
    variantName: 'Standard Pair (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-ear-16-std',
    productId: 'rass-ear-16',
    sku: 'RASS-EAR-016',
    variantName: 'Standard Pair (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-ear-17-std',
    productId: 'rass-ear-17',
    sku: 'RASS-EAR-017',
    variantName: 'Standard Pair (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },

  // --- Earpins & Bugadi Collection Initial Variants ---
  {
    id: 'var-pin-01-std',
    productId: 'rass-pin-01',
    sku: 'RASS-PIN-001',
    variantName: 'Single Piece',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-pin-02-std',
    productId: 'rass-pin-02',
    sku: 'RASS-PIN-002',
    variantName: 'Standard Pair (2 Pieces)',
    optionType: 'Edition',
    optionValue: '2 Pieces',
    isActive: true,
    stockQuantity: 2,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-pin-03-std',
    productId: 'rass-pin-03',
    sku: 'RASS-PIN-003',
    variantName: 'Standard Pair (2 Pieces)',
    optionType: 'Edition',
    optionValue: '2 Pieces',
    isActive: true,
    stockQuantity: 2,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-pin-04-std',
    productId: 'rass-pin-04',
    sku: 'RASS-PIN-004',
    variantName: 'Standard Pair (2 Pieces)',
    optionType: 'Edition',
    optionValue: '2 Pieces',
    isActive: true,
    stockQuantity: 2,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-pin-05-std',
    productId: 'rass-pin-05',
    sku: 'RASS-PIN-005',
    variantName: 'Collector Set (3 Pieces)',
    optionType: 'Edition',
    optionValue: '3 Pieces',
    isActive: true,
    stockQuantity: 3,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-pin-06-std',
    productId: 'rass-pin-06',
    sku: 'RASS-PIN-006',
    variantName: 'Single Piece',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-pin-07-std',
    productId: 'rass-pin-07',
    sku: 'RASS-PIN-007',
    variantName: 'Single Piece',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-pin-08-std',
    productId: 'rass-pin-08',
    sku: 'RASS-PIN-008',
    variantName: 'Single Piece',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-pin-09-std',
    productId: 'rass-pin-09',
    sku: 'RASS-PIN-009',
    variantName: 'Standard Pair (2 Pieces)',
    optionType: 'Edition',
    optionValue: '2 Pieces',
    isActive: true,
    stockQuantity: 2,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-pin-10-std',
    productId: 'rass-pin-10',
    sku: 'RASS-PIN-010',
    variantName: 'Collector Set (3 Pieces)',
    optionType: 'Edition',
    optionValue: '3 Pieces',
    isActive: true,
    stockQuantity: 3,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-pin-11-std',
    productId: 'rass-pin-11',
    sku: 'RASS-PIN-011',
    variantName: 'Single Piece',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-pin-12-std',
    productId: 'rass-pin-12',
    sku: 'RASS-PIN-012',
    variantName: 'Standard Pair (2 Pieces)',
    optionType: 'Edition',
    optionValue: '2 Pieces',
    isActive: true,
    stockQuantity: 2,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-pin-13-std',
    productId: 'rass-pin-13',
    sku: 'RASS-PIN-013',
    variantName: 'Collector Set (6 Pieces)',
    optionType: 'Edition',
    optionValue: '6 Pieces',
    isActive: true,
    stockQuantity: 6,
    reservedQuantity: 0,
    lowStockThreshold: 2,
  },
  {
    id: 'var-pin-14-std',
    productId: 'rass-pin-14',
    sku: 'RASS-PIN-014',
    variantName: 'Standard Pair (2 Pieces)',
    optionType: 'Edition',
    optionValue: '2 Pieces',
    isActive: true,
    stockQuantity: 2,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-pin-15-std',
    productId: 'rass-pin-15',
    sku: 'RASS-PIN-015',
    variantName: 'Standard Pair (2 Pieces)',
    optionType: 'Edition',
    optionValue: '2 Pieces',
    isActive: true,
    stockQuantity: 2,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-pin-16-std',
    productId: 'rass-pin-16',
    sku: 'RASS-PIN-016',
    variantName: 'Single Piece',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-pin-17-std',
    productId: 'rass-pin-17',
    sku: 'RASS-PIN-017',
    variantName: 'Collector Set (5 Pieces)',
    optionType: 'Edition',
    optionValue: '5 Pieces',
    isActive: true,
    stockQuantity: 5,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-pin-18-std',
    productId: 'rass-pin-18',
    sku: 'RASS-PIN-018',
    variantName: 'Collector Set (3 Pieces)',
    optionType: 'Edition',
    optionValue: '3 Pieces',
    isActive: true,
    stockQuantity: 3,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-pin-19-std',
    productId: 'rass-pin-19',
    sku: 'RASS-PIN-019',
    variantName: 'Collector Set (5 Pieces)',
    optionType: 'Edition',
    optionValue: '5 Pieces',
    isActive: true,
    stockQuantity: 5,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-pin-20-std',
    productId: 'rass-pin-20',
    sku: 'RASS-PIN-020',
    variantName: 'Standard Pair (2 Pieces)',
    optionType: 'Edition',
    optionValue: '2 Pieces',
    isActive: true,
    stockQuantity: 2,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-pin-21-std',
    productId: 'rass-pin-21',
    sku: 'RASS-PIN-021',
    variantName: 'Collector Set (3 Pieces)',
    optionType: 'Edition',
    optionValue: '3 Pieces',
    isActive: true,
    stockQuantity: 3,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-pin-22-std',
    productId: 'rass-pin-22',
    sku: 'RASS-PIN-022',
    variantName: 'Single Piece',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-pin-23-std',
    productId: 'rass-pin-23',
    sku: 'RASS-PIN-023',
    variantName: 'Collector Set (3 Pieces)',
    optionType: 'Edition',
    optionValue: '3 Pieces',
    isActive: true,
    stockQuantity: 3,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-pin-24-std',
    productId: 'rass-pin-24',
    sku: 'RASS-PIN-024',
    variantName: 'Collector Set (4 Pieces)',
    optionType: 'Edition',
    optionValue: '4 Pieces',
    isActive: true,
    stockQuantity: 4,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-rass-trb-01-std',
    productId: 'rass-trb-01',
    sku: 'RASS-TRB-001',
    variantName: 'Standard (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-rass-trb-02-std',
    productId: 'rass-trb-02',
    sku: 'RASS-TRB-002',
    variantName: 'Standard (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-rass-trb-03-std',
    productId: 'rass-trb-03',
    sku: 'RASS-TRB-003',
    variantName: 'Standard (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-rass-trb-04-std',
    productId: 'rass-trb-04',
    sku: 'RASS-TRB-004',
    variantName: 'Standard (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-rass-trb-05-std',
    productId: 'rass-trb-05',
    sku: 'RASS-TRB-005',
    variantName: 'Standard (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-rass-trb-06-std',
    productId: 'rass-trb-06',
    sku: 'RASS-TRB-006',
    variantName: 'Standard (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-rass-trb-07-std',
    productId: 'rass-trb-07',
    sku: 'RASS-TRB-007',
    variantName: 'Standard (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-rass-trb-08-std',
    productId: 'rass-trb-08',
    sku: 'RASS-TRB-008',
    variantName: 'Standard (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-rass-trb-09-std',
    productId: 'rass-trb-09',
    sku: 'RASS-TRB-009',
    variantName: 'Standard (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-rass-trb-10-std',
    productId: 'rass-trb-10',
    sku: 'RASS-TRB-010',
    variantName: 'Standard (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-rass-trb-11-std',
    productId: 'rass-trb-11',
    sku: 'RASS-TRB-011',
    variantName: 'Standard (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-rass-trb-12-std',
    productId: 'rass-trb-12',
    sku: 'RASS-TRB-012',
    variantName: 'Standard (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-rass-trb-13-std',
    productId: 'rass-trb-13',
    sku: 'RASS-TRB-013',
    variantName: 'Standard (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-rass-trb-14-std',
    productId: 'rass-trb-14',
    sku: 'RASS-TRB-014',
    variantName: 'Standard (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-rass-trb-15-std',
    productId: 'rass-trb-15',
    sku: 'RASS-TRB-015',
    variantName: 'Standard (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-rass-trb-16-std',
    productId: 'rass-trb-16',
    sku: 'RASS-TRB-016',
    variantName: 'Standard (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-rass-trb-17-std',
    productId: 'rass-trb-17',
    sku: 'RASS-TRB-017',
    variantName: 'Standard (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-rass-trb-18-std',
    productId: 'rass-trb-18',
    sku: 'RASS-TRB-018',
    variantName: 'Standard (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-rass-trb-19-std',
    productId: 'rass-trb-19',
    sku: 'RASS-TRB-019',
    variantName: 'Standard (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-rass-trb-20-std',
    productId: 'rass-trb-20',
    sku: 'RASS-TRB-020',
    variantName: 'Standard (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-rass-trb-21-std',
    productId: 'rass-trb-21',
    sku: 'RASS-TRB-021',
    variantName: 'Standard (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-rass-trb-22-std',
    productId: 'rass-trb-22',
    sku: 'RASS-TRB-022',
    variantName: 'Standard (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-rass-trb-23-std',
    productId: 'rass-trb-23',
    sku: 'RASS-TRB-023',
    variantName: 'Standard (1 Piece)',
    optionType: 'Edition',
    optionValue: '1 Piece',
    isActive: true,
    stockQuantity: 1,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },

  // --- Toran Collection Initial Variants ---
  {
    id: 'var-trn-01-std',
    productId: 'rass-trn-01',
    sku: 'RASS-TRN-001',
    variantName: 'Standard Doorway (36-40 in)',
    optionType: 'Size',
    optionValue: 'Standard',
    isActive: true,
    stockQuantity: 3,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-trn-02-std',
    productId: 'rass-trn-02',
    sku: 'RASS-TRN-002',
    variantName: 'Standard Doorway (36-40 in)',
    optionType: 'Size',
    optionValue: 'Standard',
    isActive: true,
    stockQuantity: 2,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-trn-03-std',
    productId: 'rass-trn-03',
    sku: 'RASS-TRN-003',
    variantName: 'Standard Doorway (36-40 in)',
    optionType: 'Size',
    optionValue: 'Standard',
    isActive: true,
    stockQuantity: 3,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-trn-04-std',
    productId: 'rass-trn-04',
    sku: 'RASS-TRN-004',
    variantName: 'Standard Doorway (36-40 in)',
    optionType: 'Size',
    optionValue: 'Standard',
    isActive: true,
    stockQuantity: 2,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-trn-05-std',
    productId: 'rass-trn-05',
    sku: 'RASS-TRN-005',
    variantName: 'Standard Doorway (36-40 in)',
    optionType: 'Size',
    optionValue: 'Standard',
    isActive: true,
    stockQuantity: 2,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
  {
    id: 'var-trn-06-std',
    productId: 'rass-trn-06',
    sku: 'RASS-TRN-006',
    variantName: 'Standard Doorway (36-40 in)',
    optionType: 'Size',
    optionValue: 'Standard',
    isActive: true,
    stockQuantity: 3,
    reservedQuantity: 0,
    lowStockThreshold: 1,
  },
];

// Initial movement ledger
const INITIAL_MOVEMENTS: InventoryMovement[] = INITIAL_VARIANTS.map((v) => ({
  id: `mov-${v.id}-init`,
  variantId: v.id,
  productTitle: PRODUCTS.find((p) => p.id === v.productId)?.name || 'Jewellery Design',
  sku: v.sku,
  movementType: 'purchase_receipt',
  quantityChange: v.stockQuantity,
  quantityAfter: v.stockQuantity,
  referenceId: 'PO-2026-INIT',
  notes: 'Opening inventory stock receipt',
  createdBy: 'riddhima@rassbyriddhima.com',
  createdAt: new Date(Date.now() - 7 * 86400000).toISOString(),
}));

// Hydrate initial products with variants and SKUs
const INITIAL_PRODUCTS: Product[] = PRODUCTS.map((p) => {
  const matchingVariants = INITIAL_VARIANTS.filter((v) => v.productId === p.id);
  const primaryVariant = matchingVariants[0];
  const totalStock = matchingVariants.reduce((sum, v) => sum + v.stockQuantity, 0);

  return {
    ...p,
    title: p.name,
    slug: p.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, ''),
    sku: primaryVariant?.sku || `RASS-SKU-${p.id.toUpperCase()}`,
    costPrice: Math.round(p.price * 0.46),
    status: 'published',
    variants: matchingVariants,
    stockCount: totalStock,
    lowStockThreshold: primaryVariant?.lowStockThreshold || 3,
    inStock: totalStock > 0,
    createdAt: new Date(Date.now() - 30 * 86400000).toISOString(),
    updatedAt: new Date().toISOString(),
  };
});


type StoreChangeListener = () => void;
class StoreService {
  private products: Product[] = [];
  private variants: ProductVariant[] = [];
  private movements: InventoryMovement[] = [];
  private listeners: Set<StoreChangeListener> = new Set();

  public subscribe(listener: StoreChangeListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public notifyListeners() {
    for (const listener of this.listeners) {
      try {
        listener();
      } catch (e) {
        console.error('[StoreService] Listener error:', e);
      }
    }
  }


  constructor() {
    this.loadState();
  }

  private loadState() {
    try {
      const storedProducts = localStorage.getItem(STORAGE_KEYS.PRODUCTS);
      const storedVariants = localStorage.getItem(STORAGE_KEYS.VARIANTS);
      const storedMovements = localStorage.getItem(STORAGE_KEYS.MOVEMENTS);

      if (storedProducts) {
        const parsed = JSON.parse(storedProducts) as Product[];
        // Strictly filter out legacy dummy non-client products (rings, bracelets, kangna, kangan-sets, necklaces, etc.)
        // Only accept canonical PRODUCTS or custom products created by admin (rass-prod-)
        const valid = parsed.filter((p) => {
          if (!p || !p.id) return false;
          if (DEPRECATED_LEGACY_IDS.has(p.id)) return false;
          if (p.id.startsWith('rass-seed-')) return false;
          if (ZERO_PRODUCT_CATEGORIES.has(p.category) && !p.id.startsWith('rass-prod-')) {
            return false;
          }
          return PRODUCTS.some((prod) => prod.id === p.id) || p.id.startsWith('rass-prod-');
        });

        if (valid.length > 0) {
          const validProductIds = new Set(valid.map((p) => p.id));
          const missingCanonical = INITIAL_PRODUCTS.filter((p) => !validProductIds.has(p.id));
          const combined = [
            ...valid.map((p) => {
              const canonical = PRODUCTS.find((prod) => prod.id === p.id);
              return canonical ? { 
                ...p, 
                name: canonical.name, 
                title: canonical.name, 
                price: canonical.price, 
                originalPrice: canonical.originalPrice, 
                image: canonical.image, 
                cleanImage: canonical.cleanImage,
                details: canonical.details,
                description: canonical.description,
                gemstones: canonical.gemstones,
                category: canonical.category,
                categoryDisplay: canonical.categoryDisplay
              } : p;
            }),
            ...missingCanonical,
          ];
          // Preserve the curated editorial order of canonical PRODUCTS, keeping custom products at the front
          this.products = combined
            .filter((p) => !DEPRECATED_LEGACY_IDS.has(p.id) && (PRODUCTS.some((cp) => cp.id === p.id) || p.id.startsWith('rass-prod-')))
            .sort((a, b) => {
              const isCustomA = a.id.startsWith('rass-prod-');
              const isCustomB = b.id.startsWith('rass-prod-');
              if (isCustomA && !isCustomB) return -1;
              if (!isCustomA && isCustomB) return 1;
              const indexA = PRODUCTS.findIndex((p) => p.id === a.id);
              const indexB = PRODUCTS.findIndex((p) => p.id === b.id);
              return (indexA === -1 ? 999 : indexA) - (indexB === -1 ? 999 : indexB);
            });
        } else {
          this.products = INITIAL_PRODUCTS;
        }
      } else {
        this.products = INITIAL_PRODUCTS;
      }

      const currentValidProdIds = new Set(this.products.map((p) => p.id));

      if (storedVariants) {
        const parsedV = JSON.parse(storedVariants) as ProductVariant[];
        const validV = parsedV.filter((v) => v && v.id && currentValidProdIds.has(v.productId));
        if (validV.length > 0) {
          const validVariantIds = new Set(validV.map((v) => v.id));
          const missingVariants = INITIAL_VARIANTS.filter((v) => currentValidProdIds.has(v.productId) && !validVariantIds.has(v.id));
          this.variants = [...validV, ...missingVariants];
        } else {
          this.variants = INITIAL_VARIANTS.filter((v) => currentValidProdIds.has(v.productId));
        }
      } else {
        this.variants = INITIAL_VARIANTS.filter((v) => currentValidProdIds.has(v.productId));
      }

      this.movements = storedMovements ? JSON.parse(storedMovements) : INITIAL_MOVEMENTS;
      // Immediately write back sanitized catalog to localStorage
      this.saveState();
    } catch (e) {
      this.products = INITIAL_PRODUCTS;
      this.variants = INITIAL_VARIANTS;
      this.movements = INITIAL_MOVEMENTS;
    }
  }

  private saveState() {
    try {
      localStorage.setItem(STORAGE_KEYS.PRODUCTS, JSON.stringify(this.products));
      localStorage.setItem(STORAGE_KEYS.VARIANTS, JSON.stringify(this.variants));
      localStorage.setItem(STORAGE_KEYS.MOVEMENTS, JSON.stringify(this.movements));
    } catch (e) {
      console.error('Error saving store state:', e);
    }
  }

  // --------------------------------------------------------------------------
  // PRODUCT MANAGEMENT (MODULE 1)
  // --------------------------------------------------------------------------

  public getProducts(includeInactive = false): Product[] {
    if (includeInactive) {
      return [...this.products];
    }
    // Public storefront only gets published products that are active and have inStock variants
    return this.products.filter((p) => p.status === 'published');
  }

  /**
   * Bi-directional synchronization with remote Supabase PostgreSQL catalog
   */
  public async syncWithSupabase(): Promise<void> {
    // 1. Primary: Pull authoritative catalog via serverless API (service-role backed)
    let apiUnavailableForLocalDev = false;
    if (typeof window !== 'undefined' && window.location?.host) {
      const headers = authService.isAuthenticated()
        ? await authService.getAuthHeaders()
        : { 'Content-Type': 'application/json' };
      const resp = await fetch('/api/catalog', {
        method: 'POST',
        headers,
        body: JSON.stringify({ action: 'get_catalog' }),
      });

      if (resp.status === 404) {
        apiUnavailableForLocalDev = true;
      } else {
        if (!resp.ok) {
          throw new Error(`Catalog sync failed (HTTP ${resp.status})`);
        }
        const result = await resp.json();
        if (!result.success || !Array.isArray(result.products)) {
          throw new Error(result.message || 'Catalog sync returned invalid payload');
        }
        const remoteProducts = result.products as Product[];
        const remoteVariants = (result.variants || []) as ProductVariant[];

        const validProducts = remoteProducts.filter(
          (p) => !DEPRECATED_LEGACY_IDS.has(p.id) && !p.id.startsWith('rass-seed-')
        );

        this.products = validProducts.map((p) => {
          const canonical = PRODUCTS.find((cp) => cp.id === p.id);
          if (canonical) {
            return {
              ...canonical,
              ...p,
              isBestseller: p.isBestseller !== undefined ? Boolean(p.isBestseller) : Boolean(canonical.isBestseller),
              isNew: p.isNew !== undefined ? Boolean(p.isNew) : Boolean(canonical.isNew),
              image: p.image && !p.image.includes('scarlet-bee-necklace') ? p.image : canonical.image,
              cleanImage: p.cleanImage && !p.cleanImage.includes('scarlet-bee-necklace') ? p.cleanImage : canonical.cleanImage,
              category: canonical.category,
              categoryDisplay: canonical.categoryDisplay,
            };
          }
          return p;
        });

        const remoteProductIds = new Set(this.products.map((p) => p.id));
        const missingCanonicalProducts = INITIAL_PRODUCTS.filter((p) => !remoteProductIds.has(p.id));
        if (missingCanonicalProducts.length > 0) {
          this.products = [...this.products, ...missingCanonicalProducts];
        }

        const remoteVariantIds = new Set(remoteVariants.map((v) => v.id));
        const missingCanonicalProductIds = new Set(missingCanonicalProducts.map((p) => p.id));
        const missingCanonicalVariants = INITIAL_VARIANTS.filter(
          (v) => missingCanonicalProductIds.has(v.productId) && !remoteVariantIds.has(v.id)
        );
        this.variants = [...remoteVariants, ...missingCanonicalVariants];

        if (authService.isAuthenticated()) {
          try {
            const headers = await authService.getAuthHeaders();
            const movResp = await fetch('/api/catalog', {
              method: 'POST',
              headers,
              body: JSON.stringify({ action: 'get_inventory_movements' }),
            });
            if (movResp.ok) {
              const movJson = await movResp.json().catch(() => null);
              if (movJson?.success && Array.isArray(movJson.movements)) {
                this.movements = movJson.movements;
              }
            }
          } catch {
            // defer movement sync on transient failure
          }
        }

        this.saveState();
        this.notifyListeners();
        return;
      }
    }

    // 2. Direct Supabase query fallback (e.g. local Vite dev without /api/catalog)
    if (!isSupabaseConfigured) {
      if (!apiUnavailableForLocalDev) throw new Error('Supabase is not configured');
      return;
    }
    const { data: remoteProducts, error } = await supabase.from('products').select('*');
    if (error) {
      throw new Error(`Supabase catalog sync failed: ${error.message}`);
    }
    if (!remoteProducts || !remoteProducts.length) return;

      const { data: remoteImages } = await supabase
        .from('product_images')
        .select('*')
        .order('is_primary', { ascending: false })
        .order('display_order', { ascending: true });
      const imageMap = new Map<string, { image_url: string; clean_image_url?: string }>();
      const galleryMap = new Map<string, ProductGalleryImage[]>();
      if (remoteImages) {
        for (const img of remoteImages) {
          if (!imageMap.has(img.product_id) || img.is_primary) {
            imageMap.set(img.product_id, { image_url: img.image_url, clean_image_url: img.clean_image_url });
          }
          if (!galleryMap.has(img.product_id)) galleryMap.set(img.product_id, []);
          const existingList = galleryMap.get(img.product_id)!;
          if (img.image_url && !existingList.some((g) => g.url === img.image_url)) {
            existingList.push({
              url: img.image_url,
              cleanUrl: img.clean_image_url || img.image_url,
              altText: String(img.alt_text || '').trim(),
              displayOrder: Number(img.display_order) || 0,
              isPrimary: Boolean(img.is_primary),
            });
          }
        }
      }

      const { data: remoteVariants, error: varErr } = await supabase.from('product_variants').select('*');
      if (varErr) throw new Error(`Variants sync failed: ${varErr.message}`);
      const { data: remoteInventory, error: invErr } = await supabase.from('inventory_items').select('*');
      if (invErr) throw new Error(`Inventory sync failed: ${invErr.message}`);

      const invMap = new Map<string, { available: number; reserved: number }>();
      if (remoteInventory) {
        for (const inv of remoteInventory) {
          const onHand = Number(inv.quantity_on_hand) || 0;
          const reserved = Math.max(0, Number(inv.quantity_reserved) || 0);
          invMap.set(inv.variant_id, {
            available: Math.max(0, onHand - reserved),
            reserved,
          });
        }
      }

      const variantMap = new Map<string, ProductVariant[]>();
      const syncedActiveVariants: ProductVariant[] = [];
      if (remoteVariants) {
        for (const v of remoteVariants) {
          const isVarActive = v.is_active !== false;
          if (!isVarActive) continue;
          if (!variantMap.has(v.product_id)) {
            variantMap.set(v.product_id, []);
          }
          const invInfo = invMap.get(v.id);
          const stock = invInfo?.available ?? 0;
          const parsedVar: ProductVariant = {
            id: v.id,
            productId: v.product_id,
            sku: v.sku,
            variantName: v.variant_name || 'Standard',
            optionType: v.option_type || 'Standard',
            optionValue: v.option_value || 'Standard',
            ...(v.price_override != null ? { priceOverride: Number(v.price_override) } : {}),
            isActive: isVarActive,
            stockQuantity: Math.min(stock, 25),
            reservedQuantity: 0,
            lowStockThreshold: 3,
          };
          variantMap.get(v.product_id)!.push(parsedVar);
          syncedActiveVariants.push(parsedVar);
        }
      }
      if (syncedActiveVariants.length > 0) {
        this.variants = syncedActiveVariants;
      }

      const remoteIds = new Set(remoteProducts.map((p) => p.id));
      let stateChanged = false;

      for (const remote of remoteProducts) {
        if (DEPRECATED_LEGACY_IDS.has(remote.id) || remote.id.startsWith('rass-seed-')) continue;

        const attachedVariants = (variantMap.get(remote.id) || []).filter((v) => v.isActive !== false);
        const totalStock = attachedVariants.length > 0
          ? attachedVariants.reduce((sum, v) => sum + v.stockQuantity, 0)
          : 0;
        const galleryItems = galleryMap.get(remote.id) || [];
        const imgInfo = imageMap.get(remote.id);
        const primaryUrl = imgInfo?.image_url || galleryItems[0]?.url;
        const extraUrls = primaryUrl ? galleryItems.map((g) => g.url).filter((u) => u && u !== primaryUrl) : [];

        const existingIdx = this.products.findIndex((p) => p.id === remote.id);
        if (existingIdx !== -1) {
          const current = this.products[existingIdx];
          const newPrice = Number(remote.base_price) || current.price;
          const newStatus = (remote.status || current.status) as ProductStatus;
          const newInStock = newStatus === 'published' && totalStock > 0;
          const exposedTotal = Math.min(totalStock, 25);

          this.products[existingIdx] = {
            ...current,
            price: newPrice,
            stockCount: exposedTotal,
            status: newStatus,
            inStock: newInStock,
            variants: attachedVariants,
            ...(primaryUrl ? { image: primaryUrl, cleanImage: imgInfo?.clean_image_url || primaryUrl } : {}),
            additionalImages: extraUrls.length > 0 ? extraUrls : undefined,
            galleryImages: galleryItems.length > 0 ? galleryItems : undefined,
            updatedAt: remote.updated_at || current.updatedAt,
          };
          stateChanged = true;
        } else if (remote.id.startsWith('rass-prod-')) {
          const category = (remote.category_id || 'western') as ProductCategory;
          const primarySku = attachedVariants[0]?.sku || `RASS-SKU-${remote.id.toUpperCase()}`;

          const newProduct: Product = {
            id: remote.id,
            name: remote.title,
            title: remote.title,
            slug: remote.slug,
            category,
            categoryDisplay: remote.category_id ? remote.category_id.replace('-', ' ') : 'Western Jewellery',
            price: Number(remote.base_price) || 0,
            originalPrice: remote.compare_at_price ? Number(remote.compare_at_price) : undefined,
            costPrice: remote.cost_price ? Number(remote.cost_price) : undefined,
            image: primaryUrl || '/images/western/scarlet-bee-necklace.png',
            cleanImage: imgInfo?.clean_image_url || primaryUrl || '/images/western/scarlet-bee-necklace.png',
            ...(extraUrls.length > 0 ? { additionalImages: extraUrls } : {}),
            ...(galleryItems.length > 0 ? { galleryImages: galleryItems } : {}),
            description: remote.short_description || remote.long_description || '',
            details: Array.isArray(remote.details) ? remote.details : [],
            metal: remote.metal_type || '18k Gold Vermeil',
            gemstones: remote.gemstones || '',
            dimensions: remote.dimensions || '',
            weight: remote.weight_grams ? `${remote.weight_grams}g` : '10g',
            sku: primarySku,
            inStock: remote.status === 'published' && totalStock > 0,
            status: (remote.status || 'published') as ProductStatus,
            variants: attachedVariants,
            stockCount: Math.min(totalStock, 25),
            lowStockThreshold: 3,
            createdAt: remote.created_at || new Date().toISOString(),
            updatedAt: remote.updated_at || new Date().toISOString(),
          };
          this.products.unshift(newProduct);
          stateChanged = true;
        }
      }

      const filtered = this.products.filter((p) => {
        if (p.id.startsWith('rass-prod-')) {
          return remoteIds.has(p.id);
        }
        return true;
      });
      if (filtered.length !== this.products.length) {
        this.products = filtered;
        stateChanged = true;
      }

      if (stateChanged) {
        this.saveState();
        this.notifyListeners();
      }
  }

  public getProductById(id: string): Product | undefined {
    return this.products.find((p) => p.id === id);
  }

  public getProductBySlug(slug: string): Product | undefined {
    return this.products.find((p) => p.slug === slug);
  }

  public async createProductAsync(data: {
    name: string;
    category: ProductCategory;
    categoryDisplay: string;
    price: number;
    originalPrice?: number;
    costPrice?: number;
    image: string;
    cleanImage?: string;
    additionalImages?: string[];
    galleryImages?: ProductGalleryImage[];
    newlyUploadedUrls?: string[];
    description: string;
    seoTitle?: string;
    seoDescription?: string;
    details: string[];
    metal: string;
    gemstones: string;
    dimensions?: string;
    weight?: string;
    sku: string;
    initialStock?: number;
    lowStockThreshold?: number;
    status?: ProductStatus;
    isBestseller?: boolean;
    isNew?: boolean;
  }): Promise<Product> {
    let resolveCloud!: () => void;
    let rejectCloud!: (err: Error) => void;
    const cloudPromise = new Promise<void>((res, rej) => {
      resolveCloud = res;
      rejectCloud = rej;
    });
    const prod = this.createProduct({
      ...data,
      onSyncSuccess: () => resolveCloud(),
      onSyncError: (msg) => rejectCloud(new Error(msg)),
    });
    await cloudPromise;
    return prod;
  }

  public createProduct(data: {
    name: string;
    category: ProductCategory;
    categoryDisplay: string;
    price: number;
    originalPrice?: number;
    costPrice?: number;
    image: string;
    cleanImage?: string;
    additionalImages?: string[];
    galleryImages?: ProductGalleryImage[];
    newlyUploadedUrls?: string[];
    description: string;
    seoTitle?: string;
    seoDescription?: string;
    details: string[];
    metal: string;
    gemstones: string;
    dimensions?: string;
    weight?: string;
    sku: string;
    initialStock?: number;
    lowStockThreshold?: number;
    status?: ProductStatus;
    isBestseller?: boolean;
    isNew?: boolean;
    onSyncSuccess?: () => void;
    onSyncError?: (msg: string) => void;
  }): Product {
    // Validate unique SKU
    const existingSku = this.variants.some((v) => v.sku.toUpperCase() === data.sku.trim().toUpperCase());
    if (existingSku) {
      throw new Error(`SKU "${data.sku}" is already in use by another variant.`);
    }

    if (!data.name.trim()) throw new Error('Product title is required.');
    if (data.price <= 0) throw new Error('Valid price greater than ₹0 is required.');

    const entropy = Math.random().toString(36).slice(2, 6);
    const newId = `rass-prod-${Date.now().toString(36)}-${entropy}`;
    const baseSlug = data.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || newId;
    const slugTaken = this.products.some((p) => p.slug === baseSlug);
    const slug = slugTaken ? `${baseSlug}-${newId.slice(-5).toLowerCase()}` : baseSlug;
    const stockQty = data.initialStock ?? 10;
    const threshold = data.lowStockThreshold ?? 3;

    // Create default variant
    const variantId = `var-${newId}-std`;
    const newVariant: ProductVariant = {
      id: variantId,
      productId: newId,
      sku: data.sku.trim().toUpperCase(),
      variantName: 'Standard',
      optionType: 'Standard',
      optionValue: 'Standard',
      isActive: true,
      stockQuantity: stockQty,
      reservedQuantity: 0,
      lowStockThreshold: threshold,
    };

    const primaryUrl = data.image || '/images/cat_rings.png';
    const galleryImages = Array.isArray(data.galleryImages) && data.galleryImages.length > 0
      ? data.galleryImages
      : undefined;
    const additionalImages = Array.isArray(data.additionalImages) && data.additionalImages.length > 0
      ? data.additionalImages.filter((u) => u && u !== primaryUrl)
      : (galleryImages ? galleryImages.map((g) => g.url).filter((u) => u && u !== primaryUrl) : undefined);

    const newProduct: Product = {
      id: newId,
      name: data.name.trim(),
      title: data.name.trim(),
      slug,
      category: data.category,
      categoryDisplay: data.categoryDisplay,
      price: data.price,
      originalPrice: data.originalPrice,
      costPrice: data.costPrice || Math.round(data.price * 0.45),
      image: primaryUrl,
      cleanImage: data.cleanImage || primaryUrl || '/images/clean_cat_rings.png',
      ...(additionalImages && additionalImages.length > 0 ? { additionalImages } : {}),
      ...(galleryImages ? { galleryImages } : {}),
      description: data.description,
      ...(data.seoTitle?.trim() ? { seoTitle: data.seoTitle.trim() } : {}),
      ...(data.seoDescription?.trim() ? { seoDescription: data.seoDescription.trim() } : {}),
      details: data.details,
      metal: data.metal,
      gemstones: data.gemstones,
      dimensions: data.dimensions,
      weight: data.weight,
      sku: data.sku.trim().toUpperCase(),
      inStock: (data.status || 'published') === 'published' && stockQty > 0,
      isBestseller: Boolean(data.isBestseller),
      isNew: Boolean(data.isNew),
      status: data.status || 'published',
      variants: [newVariant],
      stockCount: stockQty,
      lowStockThreshold: threshold,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    this.products.unshift(newProduct);
    this.variants.push(newVariant);

    // Initial movement
    if (stockQty > 0) {
      this.movements.unshift({
        id: `mov-${Date.now()}-${entropy}`,
        variantId,
        productTitle: newProduct.name,
        sku: newVariant.sku,
        movementType: 'purchase_receipt',
        quantityChange: stockQty,
        quantityAfter: stockQty,
        referenceId: 'INIT-CREATE',
        notes: 'Initial catalog creation stock',
        createdBy: 'admin',
        createdAt: new Date().toISOString(),
      });
    }

    this.saveState();

    if (typeof window !== 'undefined' && window.location?.host) {
      (async () => {
        try {
          const headers = await authService.getAuthHeaders();
          const apiResp = await fetch('/api/catalog', {
            method: 'POST',
            headers,
            body: JSON.stringify({
              action: 'create_product',
              product: {
                ...newProduct,
                ...(Array.isArray(data.newlyUploadedUrls) && data.newlyUploadedUrls.length > 0
                  ? { newlyUploadedUrls: data.newlyUploadedUrls }
                  : {}),
              },
            }),
          });
          const apiJson = await apiResp.json().catch(() => null);
          if (apiResp.ok && apiJson?.success) {
            if (apiJson.slug && apiJson.slug !== newProduct.slug) {
              newProduct.slug = apiJson.slug;
              this.saveState();
              this.notifyListeners();
            }
            console.log('[StoreService] Product successfully synced to Supabase via serverless API');
            await broadcastCatalogChange();
            data.onSyncSuccess?.();
            return;
          }
          throw new Error(apiJson?.message || `HTTP ${apiResp.status}`);
        } catch (apiErr: any) {
          // Roll back local product/variant/initial movement so UI does not falsely show unsaved cloud product
          this.products = this.products.filter((p) => p.id !== newId);
          this.variants = this.variants.filter((v) => v.id !== variantId);
          this.movements = this.movements.filter((m) => m.variantId !== variantId);
          this.saveState();
          this.notifyListeners();
          const msg = apiErr?.message || 'Cloud product creation failed';
          console.error('[StoreService] Cloud product creation failed & rolled back:', msg);
          data.onSyncError?.(msg);
        }
      })();
    } else {
      data.onSyncSuccess?.();
    }
    this.notifyListeners();

    return newProduct;
  }

  public updateProduct(
    id: string,
    updates: Partial<Product> & { _syncImages?: boolean; newlyUploadedUrls?: string[] },
    callbacks?: { onSyncSuccess?: (updated: Product) => void; onSyncError?: (msg: string) => void }
  ): Product {
    const index = this.products.findIndex((p) => p.id === id);
    if (index === -1) {
      throw new Error(`Product ${id} not found.`);
    }

    const current = this.products[index];
    const { newlyUploadedUrls, ...cleanUpdates } = updates;
    const updated: Product = {
      ...current,
      ...cleanUpdates,
      updatedAt: new Date().toISOString(),
    };

    // If title changed, update slug cleanly
    if (updates.name && updates.name !== current.name) {
      updated.title = updates.name;
      const baseSlug = updates.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || id;
      const slugTaken = this.products.some((p) => p.id !== id && p.slug === baseSlug);
      updated.slug = slugTaken ? `${baseSlug}-${id.slice(-5).toLowerCase()}` : baseSlug;
    }

    this.products[index] = updated;
    this.saveState();

    if (typeof window !== 'undefined' && window.location?.host) {
      authService.getAuthHeaders().then((headers) =>
        fetch('/api/catalog', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            action: 'update_product',
            product: {
              ...updated,
              ...(Array.isArray(newlyUploadedUrls) && newlyUploadedUrls.length > 0
                ? { newlyUploadedUrls }
                : {}),
            },
          }),
        })
      )
        .then(async (resp) => {
          const json = await resp.json().catch(() => null);
          if (!resp.ok || !json?.success) throw new Error(json?.message || `HTTP ${resp.status}`);
          if (json.slug && json.slug !== updated.slug) {
            const idx = this.products.findIndex((p) => p.id === id);
            if (idx !== -1) {
              this.products[idx] = { ...this.products[idx], slug: json.slug };
              updated.slug = json.slug;
              this.saveState();
              this.notifyListeners();
            }
          }
          broadcastCatalogChange();
          callbacks?.onSyncSuccess?.(updated);
        })
        .catch((err: any) => {
          // Restore previous local state when cloud update fails
          const revertIdx = this.products.findIndex((p) => p.id === id);
          if (revertIdx !== -1) {
            this.products[revertIdx] = current;
            this.saveState();
            this.notifyListeners();
          }
          const msg = err?.message || 'Cloud product update failed';
          console.error('[StoreService] Cloud product update failed & rolled back:', msg);
          callbacks?.onSyncError?.(msg);
        });
    } else {
      callbacks?.onSyncSuccess?.(updated);
    }

    this.notifyListeners();
    return updated;
  }

  public async updateProductAsync(
    id: string,
    updates: Partial<Product> & { _syncImages?: boolean; newlyUploadedUrls?: string[] }
  ): Promise<Product> {
    let resolveCloud!: (p: Product) => void;
    let rejectCloud!: (err: Error) => void;
    const cloudPromise = new Promise<Product>((res, rej) => {
      resolveCloud = res;
      rejectCloud = rej;
    });
    this.updateProduct(id, updates, {
      onSyncSuccess: (updated) => resolveCloud(updated),
      onSyncError: (msg) => rejectCloud(new Error(msg)),
    });
    return cloudPromise;
  }

  public async saveProductVariantsAsync(
    productId: string,
    variants: Array<{
      id?: string;
      sku: string;
      variantName: string;
      optionType: string;
      optionValue: string;
      priceOverride?: number | null;
      stockQuantity: number;
      lowStockThreshold: number;
      isActive: boolean;
    }>
  ): Promise<void> {
    if (typeof window === 'undefined' || !window.location?.host) {
      throw new Error('Variant management requires an active backend connection.');
    }
    const headers = await authService.getAuthHeaders();
    const resp = await fetch('/api/catalog', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        action: 'save_variants',
        productId,
        variants,
      }),
    });
    const json = await resp.json().catch(() => null);
    if (!resp.ok || !json?.success) {
      throw new Error(json?.message || `Failed to save variants (HTTP ${resp.status})`);
    }
    await this.syncWithSupabase();
    await broadcastCatalogChange();
  }

  public setProductStatus(
    id: string,
    status: ProductStatus,
    callbacks?: { onSyncSuccess?: (updated: Product) => void; onSyncError?: (msg: string) => void }
  ): Product {
    return this.updateProduct(
      id,
      {
        status,
        inStock: status === 'published' ? (this.getProductById(id)?.stockCount ?? 0) > 0 : false,
      },
      callbacks
    );
  }

  public archiveProduct(
    id: string,
    callbacks?: { onSyncSuccess?: (updated: Product) => void; onSyncError?: (msg: string) => void }
  ): Product {
    return this.updateProduct(
      id,
      {
        status: 'archived',
        inStock: false,
      },
      callbacks
    );
  }

  public deleteProductSafely(
    id: string,
    callbacks?: { onSyncSuccess?: () => void; onSyncError?: (msg: string) => void }
  ): { success: boolean; message: string } {
    // Check if historical orders reference this product
    let orders: Order[] = [];
    try {
      const storedOrders = localStorage.getItem(STORAGE_KEYS.ORDERS);
      if (storedOrders) orders = JSON.parse(storedOrders);
    } catch (e) {
      orders = [];
    }

    const hasOrderReferences = orders.some((order) =>
      order.items.some((item) => item.product.id === id) ||
      order.itemSnapshots?.some((snap) => snap.productId === id)
    );

    if (hasOrderReferences) {
      throw new Error(
        `Security Rule Violation: Cannot permanently delete "${this.getProductById(id)?.name}". ` +
        `This product has historical orders associated with it. To preserve financial and legal order integrity, ` +
        `archive or deactivate this product instead.`
      );
    }

    const prevProducts = [...this.products];
    const prevVariants = [...this.variants];
    this.products = this.products.filter((p) => p.id !== id);
    this.variants = this.variants.filter((v) => v.productId !== id);
    this.saveState();

    // Asynchronously delete from Supabase via serverless API & Broadcast Live
    if (typeof window !== 'undefined' && window.location?.host) {
      authService.getAuthHeaders().then((headers) =>
        fetch('/api/catalog', {
          method: 'POST',
          headers,
          body: JSON.stringify({ action: 'delete_product', productId: id }),
        })
      )
        .then(async (resp) => {
          const json = await resp.json().catch(() => null);
          if (!resp.ok || !json?.success) throw new Error(json?.message || `HTTP ${resp.status}`);
          broadcastCatalogChange();
          callbacks?.onSyncSuccess?.();
        })
        .catch((err: any) => {
          // Restore deleted product/variants locally when cloud deletion fails
          this.products = prevProducts;
          this.variants = prevVariants;
          this.saveState();
          this.notifyListeners();
          const msg = err?.message || 'Cloud product deletion failed';
          console.error('[StoreService] Cloud delete rejected & rolled back:', msg);
          callbacks?.onSyncError?.(msg);
        });
    } else {
      callbacks?.onSyncSuccess?.();
    }
    this.notifyListeners();

    return {
      success: true,
      message: 'Product deleted permanently with no historical references.',
    };
  }

  // --------------------------------------------------------------------------
  // INVENTORY & STOCK MANAGEMENT (MODULE 2)
  // --------------------------------------------------------------------------

  public getVariants(productId?: string): ProductVariant[] {
    if (productId) {
      return this.variants.filter((v) => v.productId === productId);
    }
    return [...this.variants];
  }

  public getInventoryMovements(variantId?: string): InventoryMovement[] {
    if (variantId) {
      return this.movements.filter((m) => m.variantId === variantId);
    }
    return [...this.movements];
  }

  public adjustStock(params: {
    variantId: string;
    quantityChange: number;
    movementType: InventoryMovement['movementType'];
    notes: string;
    referenceId?: string;
    createdBy?: string;
    skipCloud?: boolean;
    onSyncSuccess?: (newQuantity: number) => void;
    onSyncError?: (message: string) => void;
  }): { variant: ProductVariant; movement: InventoryMovement } {
    const vIndex = this.variants.findIndex((v) => v.id === params.variantId);
    if (vIndex === -1) {
      throw new Error(`Variant ${params.variantId} not found.`);
    }

    const variant = this.variants[vIndex];
    const previousQuantity = variant.stockQuantity;
    const newQuantity = previousQuantity + params.quantityChange;

    if (newQuantity < 0) {
      throw new Error(
        `Negative inventory prevented. Cannot deduct ${Math.abs(params.quantityChange)} units from available stock of ${previousQuantity}.`
      );
    }

    variant.stockQuantity = newQuantity;
    this.variants[vIndex] = variant;

    // Update parent product total stock and inStock status
    const product = this.products.find((p) => p.id === variant.productId);
    const previousProductStock = product?.stockCount;
    const previousProductInStock = product?.inStock;
    if (product) {
      const allProductVariants = this.variants.filter((v) => v.productId === product.id);
      const totalStock = allProductVariants
        .filter((v) => v.isActive !== false)
        .reduce((sum, v) => sum + Math.max(0, v.stockQuantity), 0);
      product.stockCount = totalStock;
      product.inStock = totalStock > 0 && product.status === 'published';
      product.variants = allProductVariants;
      product.updatedAt = new Date().toISOString();
    }

    // Record movement
    const movement: InventoryMovement = {
      id: `mov-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      variantId: variant.id,
      productTitle: product?.name || 'Jewellery Design',
      sku: variant.sku,
      movementType: params.movementType,
      quantityChange: params.quantityChange,
      quantityAfter: newQuantity,
      referenceId: params.referenceId || 'MANUAL-ADJ',
      notes: params.notes,
      createdBy: params.createdBy || 'riddhima@rassbyriddhima.com',
      createdAt: new Date().toISOString(),
    };

    this.movements.unshift(movement);
    this.saveState();

    // Sync stock adjustment to cloud; roll back local optimistic state if cloud rejects
    if (!params.skipCloud && typeof window !== 'undefined' && window.location?.host) {
      authService.getAuthHeaders().then((headers) =>
        fetch('/api/catalog', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            action: 'adjust_stock',
            variantId: params.variantId,
            quantityChange: params.quantityChange,
            movementType: params.movementType,
            orderId: params.referenceId,
            notes: params.notes,
          }),
        })
      )
        .then(async (resp) => {
          const json = await resp.json().catch(() => null);
          if (!resp.ok || !json?.success) {
            throw new Error(json?.message || `HTTP ${resp.status}`);
          }
          broadcastCatalogChange();
          params.onSyncSuccess?.(typeof json.newQuantity === 'number' ? json.newQuantity : newQuantity);
        })
        .catch((err: any) => {
          // Restore previous local state on cloud rejection
          const idx = this.variants.findIndex((v) => v.id === params.variantId);
          if (idx !== -1) {
            this.variants[idx].stockQuantity = previousQuantity;
          }
          if (product) {
            product.stockCount = previousProductStock;
            product.inStock = Boolean(previousProductInStock);
          }
          this.movements = this.movements.filter((m) => m.id !== movement.id);
          this.saveState();
          this.notifyListeners();
          const errMsg = err?.message || 'Cloud stock update rejected';
          console.error('[StoreService] Cloud stock sync rejected & rolled back:', errMsg);
          params.onSyncError?.(errMsg);
        });
    }

    this.notifyListeners();
    return { variant, movement };
  }

  public setExactStock(params: {
    variantId: string;
    exactQuantity: number;
    reason?: string;
    createdBy?: string;
  }): { variant: ProductVariant; movement: InventoryMovement } {
    if (params.exactQuantity < 0) {
      throw new Error('Stock quantity cannot be negative.');
    }
    const vIndex = this.variants.findIndex((v) => v.id === params.variantId);
    if (vIndex === -1) {
      throw new Error(`Variant ${params.variantId} not found.`);
    }

    const variant = this.variants[vIndex];
    const diff = params.exactQuantity - variant.stockQuantity;
    return this.adjustStock({
      variantId: params.variantId,
      quantityChange: diff,
      movementType: diff >= 0 ? 'purchase_receipt' : 'manual_adjustment',
      notes: params.reason || `Direct inventory update to ${params.exactQuantity} units`,
      createdBy: params.createdBy || 'admin@rassbyriddhima.com',
    });
  }

  public updateLowStockThreshold(
    variantId: string,
    threshold: number,
    callbacks?: { onSyncSuccess?: () => void; onSyncError?: (msg: string) => void }
  ): ProductVariant {
    if (threshold < 0) throw new Error('Threshold cannot be negative.');
    const variant = this.variants.find((v) => v.id === variantId);
    if (!variant) throw new Error('Variant not found.');
    const prevThreshold = variant.lowStockThreshold;
    const prod = this.products.find((p) => p.id === variant.productId);
    const prevProdThreshold = prod?.lowStockThreshold;

    variant.lowStockThreshold = threshold;
    if (prod) prod.lowStockThreshold = threshold;
    this.saveState();
    this.notifyListeners();

    if (typeof window !== 'undefined' && window.location?.host) {
      authService.getAuthHeaders().then((headers) =>
        fetch('/api/catalog', {
          method: 'POST',
          headers,
          body: JSON.stringify({ action: 'update_low_stock_threshold', variantId, threshold }),
        })
      )
        .then(async (resp) => {
          const json = await resp.json().catch(() => null);
          if (!resp.ok || !json?.success) {
            throw new Error(json?.message || `HTTP ${resp.status}`);
          }
          broadcastCatalogChange();
          callbacks?.onSyncSuccess?.();
        })
        .catch((err: any) => {
          variant.lowStockThreshold = prevThreshold;
          if (prod && prevProdThreshold !== undefined) prod.lowStockThreshold = prevProdThreshold;
          this.saveState();
          this.notifyListeners();
          const msg = err?.message || 'Cloud threshold update failed';
          console.error('[StoreService] Threshold cloud sync failed & rolled back:', msg);
          callbacks?.onSyncError?.(msg);
        });
    } else {
      callbacks?.onSyncSuccess?.();
    }

    return variant;
  }

  public getLowStockAlerts(): Array<{
    product: Product;
    variant: ProductVariant;
    available: number;
    threshold: number;
  }> {
    const alerts: Array<{
      product: Product;
      variant: ProductVariant;
      available: number;
      threshold: number;
    }> = [];

    for (const v of this.variants) {
      const available = v.stockQuantity - v.reservedQuantity;
      if (available <= v.lowStockThreshold) {
        const prod = this.products.find((p) => p.id === v.productId);
        if (prod && prod.status === 'published') {
          alerts.push({
            product: prod,
            variant: v,
            available,
            threshold: v.lowStockThreshold,
          });
        }
      }
    }

    return alerts;
  }

  public getStockValuation(): {
    totalUnits: number;
    retailValuation: number;
    costValuation: number;
    lowStockSKUs: number;
  } {
    let totalUnits = 0;
    let retailValuation = 0;
    let costValuation = 0;
    let lowStockSKUs = 0;

    for (const v of this.variants) {
      const prod = this.products.find((p) => p.id === v.productId);
      const units = v.stockQuantity;
      totalUnits += units;

      const price = v.priceOverride || prod?.price || 0;
      const cost = prod?.costPrice || Math.round(price * 0.45);

      retailValuation += units * price;
      costValuation += units * cost;

      if (v.stockQuantity - v.reservedQuantity <= v.lowStockThreshold) {
        lowStockSKUs++;
      }
    }

    return {
      totalUnits,
      retailValuation,
      costValuation,
      lowStockSKUs,
    };
  }
}

export const storeService = new StoreService();
