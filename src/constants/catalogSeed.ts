export const DEFAULT_BUSINESS_ID = 'usha_cement_main';
export const BOOT_ADMIN_EMAIL = 'thalluriusha06@gmail.com';
export const OWNER_EMAILS = [
  'thalluriusha06@gmail.com',
  'armuripradeepkumar@gmail.com',
] as const;

export function isOwnerEmail(email?: string | null): boolean {
  if (!email) return false;
  return (OWNER_EMAILS as readonly string[]).includes(email.trim().toLowerCase());
}

export const OWNER_NAME = 'Sri Hari';
export const COMPANY_NAME = 'Usha Cement Work';
export const COMPANY_TAGLINE = 'Precast Cement Products & Building Solutions';
export const COMPANY_LOGO_URL = '/src/assets/images/usha_venkateswara_logo_1795879832234.jpg';
export const APP_LOGO_URL = '/app-logo.png';
export const BACKGROUND_VIDEO_URL = '/bg-emblem-video.mp4';
export const WATERMARK_EMBLEM_URL = '/watermark-emblem.jpg';
export const INVOICE_MIXER_SCENE_URL = '/src/assets/images/invoice_mixer_scene_1797260143219.jpg';
export const INVOICE_CEMENT_BAGS_URL = '/src/assets/images/invoice_cement_bags_1797260142423.jpg';

export const LEGACY_SEED_CATEGORY_IDS = [
  'cat_darwaja',
  'cat_adjust_fan',
  'cat_slabs_ralu',
  'cat_well_rings',
  'cat_compound_wall',
  'cat_pavers_bricks',
  'cat_temple_garden',
  'cat_tanks_poles',
] as const;

export const LEGACY_SEED_PRODUCT_IDS = [
  'prod_darwaja_frame',
  'prod_adjust_fan',
  'prod_selupu_ralu',
  'prod_rcc_well_ring',
  'prod_septic_ring_cover',
  'prod_compound_slab',
  'prod_slotted_h_pillar',
  'prod_zigzag_paver',
  'prod_hollow_solid_block',
  'prod_cement_jali',
  'prod_cement_window_frame',
  'prod_tulasi_kota',
  'prod_flower_pot',
  'prod_cattle_water_tank',
  'prod_fencing_pole',
] as const;

export interface SeedCategory {
  id: string;
  name: string;
  nameTe: string;
}

export interface SeedProduct {
  id: string;
  productCode: string;
  name: string;
  nameTe: string;
  category: string;
  barcode: string;
  purchasePrice: number;
  sellingPrice: number;
  stock: number;
  lowStockThreshold: number;
  taxRate: number;
  unit: string;
  variantsSummary: string;
  imageUrl: string;
  description: string;
}

export const SEED_CATEGORIES: SeedCategory[] = [
  { id: 'cat_ucw_ventilators', name: 'Ventilators & Fans', nameTe: 'వెంటిలేటర్లు & ఫ్యాన్లు' },
  { id: 'cat_ucw_darwaja', name: 'Darwaja', nameTe: 'దర్వాజా' },
  { id: 'cat_ucw_ketikilu', name: 'Ketikelu Frames', nameTe: 'కెటికిలు ఫ్రేములు' },
  { id: 'cat_ucw_tulasikota', name: 'Tulasikota', nameTe: 'తులసికోట' },
  { id: 'cat_ucw_gajulu', name: 'Gajulu Bilalu', nameTe: 'గాజులు బిళ్ళలు' },
];

export const SEED_PRODUCTS: SeedProduct[] = [
  {
    id: 'prod_ucw_adjust_fan',
    productCode: 'UCW-01',
    name: 'Adjust Fan',
    nameTe: 'అజస్ట్ ఫ్యాన్',
    category: 'Ventilators & Fans',
    barcode: '8901002000011',
    purchasePrice: 150,
    sellingPrice: 220,
    stock: 50,
    lowStockThreshold: 10,
    taxRate: 0,
    unit: 'Piece',
    variantsSummary: '4 inch|220|150; 9 inch|450|320',
    imageUrl: '/src/assets/images/product_cement_jali_1795879833747.jpg',
    description: 'Circular cement exhaust fan frame available in 4 inch and 9 inch sizes.',
  },
  {
    id: 'prod_ucw_darwaja',
    productCode: 'UCW-02',
    name: 'Darwaja',
    nameTe: 'దర్వాజా',
    category: 'Darwaja',
    barcode: '8901002000028',
    purchasePrice: 440,
    sellingPrice: 620,
    stock: 40,
    lowStockThreshold: 8,
    taxRate: 0,
    unit: 'Piece',
    variantsSummary: '6FT|620|440; 6½FT|620|440; 6⅛FT|620|440',
    imageUrl: '/src/assets/images/product_compound_wall_1795879833303.jpg',
    description: 'High-strength precast cement Darwaja door frame in 6FT, 6½FT, and 6⅛FT.',
  },
  {
    id: 'prod_ucw_kodada_darwaja',
    productCode: 'UCW-03',
    name: 'Kodada Darwaja',
    nameTe: 'కొడద దర్వాజా',
    category: 'Darwaja',
    barcode: '8901002000035',
    purchasePrice: 820,
    sellingPrice: 1150,
    stock: 30,
    lowStockThreshold: 6,
    taxRate: 0,
    unit: 'Piece',
    variantsSummary: '6FT|1150|820; 6½FT|1150|820; 6⅛FT|1150|820',
    imageUrl: '/src/assets/images/product_compound_wall_1795879833303.jpg',
    description: 'Heavy-duty Kodada Darwaja cement frame in 6FT, 6½FT, and 6⅛FT.',
  },
  {
    id: 'prod_ucw_kodada_ketikilu',
    productCode: 'UCW-04',
    name: 'Kodada Ketikilu',
    nameTe: 'కొడద కెటికిలు',
    category: 'Ketikelu Frames',
    barcode: '8901002000042',
    purchasePrice: 420,
    sellingPrice: 600,
    stock: 35,
    lowStockThreshold: 8,
    taxRate: 0,
    unit: 'Piece',
    variantsSummary:
      '2x2 FT|600|420; 2.5x3 FT|850|600; 3x3 FT|1000|720; 3x4 FT|1100|790; 4x3 FT|1450|1050; 4x4 FT|1600|1160',
    imageUrl: '/src/assets/images/product_cement_jali_1795879833747.jpg',
    description: 'Precast Kodada Ketikilu cement window frames from 2x2 FT to 4x4 FT.',
  },
  {
    id: 'prod_ucw_machine_ventilator',
    productCode: 'UCW-05',
    name: 'Machine Ventilator',
    nameTe: 'మెషిన్ వెంటిలేటర్',
    category: 'Ventilators & Fans',
    barcode: '8901002000059',
    purchasePrice: 220,
    sellingPrice: 320,
    stock: 45,
    lowStockThreshold: 10,
    taxRate: 0,
    unit: 'Piece',
    variantsSummary: '1 Door|320|220; 2 Doors|520|370; 3 Doors|700|500',
    imageUrl: '/src/assets/images/product_cement_jali_1795879833747.jpg',
    description: 'Precision molded Machine Ventilator in 1 Door, 2 Doors, and 3 Doors.',
  },
  {
    id: 'prod_ucw_tulasikota',
    productCode: 'UCW-06',
    name: 'Tulasikota',
    nameTe: 'తులసికోట',
    category: 'Tulasikota',
    barcode: '8901002000066',
    purchasePrice: 850,
    sellingPrice: 1250,
    stock: 20,
    lowStockThreshold: 5,
    taxRate: 0,
    unit: 'Piece',
    variantsSummary: 'Standard|1250|850; Big Model|1800|1250',
    imageUrl: '/src/assets/images/product_tulasi_kota_1795879834448.jpg',
    description: 'Traditional carved cement Tulasikota crafted in high-strength precast concrete.',
  },
  {
    id: 'prod_ucw_gajulu_bilalu',
    productCode: 'UCW-07',
    name: 'Gajulu Bilalu',
    nameTe: 'గాజులు బిళ్ళలు',
    category: 'Gajulu Bilalu',
    barcode: '8901002000073',
    purchasePrice: 240,
    sellingPrice: 350,
    stock: 60,
    lowStockThreshold: 10,
    taxRate: 0,
    unit: 'Piece',
    variantsSummary: 'Standard|350|240; Heavy|500|350',
    imageUrl: '/src/assets/images/product_rcc_rings_1795879833190.jpg',
    description: 'Precast cement Gajulu Bilalu rings and plates crafted for durability.',
  },
];
