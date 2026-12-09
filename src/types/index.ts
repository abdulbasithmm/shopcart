export interface Product {
  id: string;
  name: string;
  brand: string;
  category: string;
  price: number;
  originalPrice: number;
  gstRate?: number | null;
  rating: number;
  reviewsCount: number;
  inStock: boolean;
  stockCount: number;
  isFeatured?: boolean;
  isBestSeller?: boolean;
  isSpecialOffer?: boolean;
  isNewArrival?: boolean;
  isActive?: boolean;
  sku?: string;
  claimedPercentage?: number;
  discountPercentage?: number;
  badge?: string;
  shortDescription: string;
  fullDescription: string;
  features: string[];
  specs: Record<string, string>;
  colors: { name: string; hex: string }[];
  sizes?: string[];
  visualType:
    | 'headphones'
    | 'smartwatch'
    | 'coat'
    | 'lamp'
    | 'serum'
    | 'chair'
    | 'speaker'
    | 'carafe'
    | 'backpack'
    | 'cream'
    | 'glasses'
    | 'shelf'
    | 'book'
    | 'coffee'
    | 'earbuds'
    | 'shoes'
    | 'cooker'
    | 'blender'
    | 'mobile'
    | 'laptop'
    | 'toys'
    | 'sports'
    | string;
  accentColor: string;
  tags: string[];
  images?: string[]; // 4 views: [Front/Main, Back, Left Side, Right Side]
  image?: string; // Main primary image URL
}

export type StorefrontSection = 'shop' | 'digital' | 'studio';

export interface CartItem {
  product: Product;
  quantity: number;
  selectedColor?: string;
  selectedSize?: string;
}

export interface DigitalCartItem {
  product: DigitalProduct;
  quantity: number;
}

export type SupportedLanguage = 'en' | 'ml' | 'hi';

export interface SavedAddress {
  id: string;
  isDefault?: boolean;
  label?: string; // 'Home' | 'Work' | 'Other'
  fullName: string;
  phone: string;
  email?: string;
  country: string;
  flatHouseNumber?: string;
  buildingApartment?: string;
  houseBuilding: string;
  streetArea: string;
  landmark?: string;
  city: string;
  district?: string;
  state: string;
  pinCode: string;
  deliveryInstructions?: string;
  apartment?: string;
  street?: string;
  postalCode?: string;
}

export interface User {
  id: string;
  name: string;
  email: string;
  avatar?: string;
  phone?: string;
  role?: 'customer' | 'admin';
  emailConfirmed?: boolean;
  address?: {
    street: string;
    city: string;
    state: string;
    zipCode: string;
    country: string;
  };
  shippingAddress?: SavedAddress;
  savedAddresses?: SavedAddress[];
  preferredLanguage?: SupportedLanguage;
}

export interface Review {
  id: string;
  productId: string;
  userId?: string;
  orderId?: string | null;
  author: string;
  avatar?: string;
  rating: number;
  date: string;
  title: string;
  comment: string;
  verified: boolean;
  helpful?: number;
  moderationStatus?: 'approved' | 'hidden' | 'pending' | 'rejected';
  updatedAt?: string;
}

export interface ReviewEligibility {
  canReview: boolean;
  hasPurchased: boolean;
  reason?: string;
  existingReview?: Review | null;
}

export interface VideoItem {
  id: string;
  title: string;
  description: string;
  videoUrl: string;
  thumbnailUrl?: string | null;
  productId?: string | null;
  displayOrder: number;
  likesCount: number;
  commentsCount?: number;
  sharesCount?: number;
  savesCount?: number;
  userHasLiked: boolean;
  userHasSaved?: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt?: string;
  product?: Product | null;
}

export interface VideoComment {
  id: string;
  videoId: string;
  userId: string;
  authorName: string;
  commentText: string;
  createdAt: string;
  isOwner?: boolean;
}

export type PromoPlacement = 'hero_banner' | 'ad_poster';

export interface StorefrontPromoItem {
  id: string;
  placement: PromoPlacement;
  title: string;
  imageUrl: string;
  productId?: string | null;
  category?: string | null;
  fit?: 'cover' | 'ambient-contain';
  bgClass?: string | null;
  displayOrder: number;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
  product?: {
    id: string;
    name: string;
    price: number;
    originalPrice?: number;
    image?: string | null;
    category?: string;
  } | null;
}

export type OrderStatus =
  | 'pending_confirmation'
  | 'order_placed'
  | 'confirmed'
  | 'processing'
  | 'shipped'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled'
  | 'refunded';

export interface ShipmentUpdate {
  id: string;
  orderId?: string;
  status: OrderStatus;
  title: string;
  description?: string;
  location?: string;
  timestamp: string;
}

export interface OrderItem {
  id?: string;
  order_id?: string;
  product_id?: string;
  product_name: string;
  product_image?: string | null;
  unit_price: number;
  quantity: number;
  total_price: number;
  line_total?: number;
  selected_color?: string | null;
  selected_size?: string | null;
  product?: Product;
}

export type PaymentStatus =
  | 'not_required_yet'
  | 'awaiting_payment'
  | 'screenshot_submitted'
  | 'ai_analyzed'
  | 'pending_admin_verification'
  | 'verified'
  | 'rejected'
  | 'failed'
  | 'refunded'
  | 'pending_verification'
  | 'pending';

export type UpiProvider =
  | 'whatsapp'
  | 'whatsapp_order'
  | 'upi'
  | 'all_upi'
  | 'gpay_upi'
  | 'phonepe_upi'
  | 'paytm_upi'
  | 'bhim_upi'
  | 'other_upi';

export interface AIScreenshotAnalysis {
  screenshot_status: 'valid_success' | 'payment_failed' | 'tampered' | 'unclear' | 'not_a_receipt';
  extracted_utr: string;
  extracted_amount: number | null;
  extracted_merchant: string;
  extracted_app: string;
  extracted_timestamp: string;
  amount_matches: boolean;
  merchant_matches: boolean;
  suspicious_indicators: string[];
  confidence_score: number; // 0 - 100
  recommended_action: 'DETAILS_MATCH' | 'REVIEW_REQUIRED' | 'POSSIBLE_FRAUD';
  ai_summary: string;
  analyzed_at?: string;
}

export interface MerchantPaymentSettings {
  merchant_upi_id: string;
  merchant_name: string;
  merchant_upi_number: string;
  qr_image_url: string;
  enable_dynamic_qr: boolean;
  instructions?: string;
  updated_at?: string;
}

export interface PaymentRecord {
  id?: string;
  order_id?: string;
  payment_method: string;
  amount: number;
  currency: string;
  payment_status: PaymentStatus;
  transaction_reference?: string | null;
  screenshot_url?: string | null;
  ai_analysis?: AIScreenshotAnalysis | null;
  ai_confidence_score?: number | null;
  ai_recommendation?: string | null;
  suspicious_indicators?: string[] | null;
  verified_at?: string | null;
  verified_by?: string | null;
  rejection_reason?: string | null;
  created_at?: string;
  raw_details?: Record<string, any>;
}

export interface OrderShippingAddress {
  fullName: string;
  phone: string;
  email?: string;
  flatHouseNumber?: string;
  buildingApartment?: string;
  houseBuilding?: string;
  streetArea?: string;
  street: string;
  apartment?: string;
  city: string;
  district?: string;
  state: string;
  postalCode: string;
  pinCode?: string;
  country: string;
  landmark?: string;
  deliveryInstructions?: string;
}

export interface StatusHistoryItem {
  status: OrderStatus;
  changedAt: string;
  changedBy: string;
  note?: string;
}

export interface Order {
  id: string;
  order_number: string;
  user_id?: string | null;
  guest_email?: string | null;
  customer_name?: string | null;
  customer_email?: string | null;
  customer_phone?: string | null;
  status: OrderStatus;
  cancellation_reason?: string | null;
  cancelled_at?: string | null;
  cancelled_by?: 'admin' | 'customer' | null;
  admin_notes?: string | null;
  status_history?: StatusHistoryItem[];
  is_archived_by_admin?: boolean;
  is_hidden_by_customer?: boolean;
  subtotal: number;
  discount_amount: number;
  shipping_fee: number;
  tax_amount: number;
  total_amount: number;
  coupon_code?: string | null;
  shipping_address: OrderShippingAddress;
  customer_notes?: string | null;
  tracking_number?: string | null;
  carrier?: string | null;
  estimated_delivery_date?: string | null;
  shipment_updates?: ShipmentUpdate[];
  order_items?: OrderItem[];
  payment_records?: PaymentRecord[];
  paymentMethod?: string;
  paymentStatus?: PaymentStatus;
  transactionReference?: string | null;
  screenshotUrl?: string | null;
  aiAnalysis?: AIScreenshotAnalysis | null;
  screenshot_url?: string | null;
  ai_analysis?: AIScreenshotAnalysis | null;
  ai_confidence_score?: number | null;
  ai_recommendation?: string | null;
  suspicious_indicators?: string[] | null;
  verified_at?: string | null;
  verified_by?: string | null;
  rejection_reason?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface DigitalCategory {
  id: string;
  name: string;
  slug: string;
  description?: string;
  displayOrder: number;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface DigitalProduct {
  id: string;
  title: string;
  slug: string;
  categoryId: string;
  categoryName: string;
  tagline: string;
  shortDescription: string;
  fullDescription: string;
  price: number;
  originalPrice: number;
  coverImage: string;
  previewImages: string[];
  fileFormat: string;
  fileSize: string;
  version: string;
  compatibility: string;
  licenseType: string;
  deliveryNote: string;
  purchaseUrl?: string;
  previewSummary: string;
  includedFiles: string[];
  previewHighlights: string[];
  isFeatured: boolean;
  isActive: boolean;
  displayOrder: number;
  createdAt?: string;
  updatedAt?: string;
}

export type StudioServiceCategory = 'website' | 'app';

export interface StudioService {
  id: string;
  slug: string;
  category: StudioServiceCategory;
  title: string;
  shortDescription: string;
  deliverables: string[];
  whatsappMessage: string;
  isFeatured: boolean;
  isActive: boolean;
  displayOrder: number;
  createdAt?: string;
  updatedAt?: string;
}

export type StudioTemplateCategory =
  | 'E-commerce Website'
  | 'Business Website'
  | 'Portfolio Website'
  | 'Personal Website'
  | 'Landing Page'
  | 'Agency Website'
  | 'SaaS Website'
  | 'Restaurant Website';

export type StudioTemplateTier = 'free' | 'premium';

export interface StudioLinkedDigitalProductSummary {
  id: string;
  title: string;
  price: number;
  originalPrice: number;
  coverImage: string;
  purchaseUrl?: string;
  isActive: boolean;
}

export interface StudioTemplate {
  id: string;
  slug: string;
  title: string;
  category: StudioTemplateCategory;
  shortDescription: string;
  previewImage: string;
  previewUrl?: string;
  previewHtml?: string;
  pricingTier: StudioTemplateTier;
  promptContent: string;
  downloadUrl?: string;
  digitalProductId?: string;
  linkedDigitalProduct?: StudioLinkedDigitalProductSummary | null;
  isFeatured: boolean;
  isActive: boolean;
  displayOrder: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface StudioAiBuilder {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  description: string;
  launchUrl: string;
  usageNote: string;
  displayOrder: number;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export type StudioProjectType =
  | 'Website Development'
  | 'App Development'
  | 'E-commerce Website'
  | 'Custom AI Project';

export type StudioBuilderProjectType = 'website' | 'web_app' | 'android_app';

export type AiWorkspaceMode = 'assistant' | 'builder';

export interface GeneratedProjectBundle {
  projectTitle: string;
  projectType: StudioBuilderProjectType;
  summary: string;
  pages: string[];
  designNotes: string;
  html: string;
  css: string;
  js: string;
  androidStarterCode?: string;
  androidBuildNote?: string;
  readme?: string;
  generatedAt: string;
  version: number;
}

export interface StudioBuilderChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  stage?: 'welcome' | 'clarifying' | 'generated' | 'error';
  suggestedQuestions?: string[];
  projectSnapshot?: GeneratedProjectBundle | null;
  provider?: string;
  model?: string | null;
  timestamp: string;
}

export interface StudioPromptMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  generatedPrompt?: string | null;
  suggestedQuestions?: string[];
  provider?: string;
}

export type PageView =
  | 'home'
  | 'ai'
  | 'digital'
  | 'digital-product'
  | 'studio'
  | 'studio-services'
  | 'studio-builder'
  | 'studio-templates'
  | 'shop'
  | 'categories'
  | 'play'
  | 'product'
  | 'cart'
  | 'checkout'
  | 'contact'
  | 'track-order'
  | 'login'
  | 'register'
  | 'account'
  | 'forgot-password'
  | 'reset-password'
  | 'admin'
  | 'admin-login'
  | 'access-denied';

export interface FilterOptions {
  category: string;
  minPrice: number;
  maxPrice: number;
  sortBy: 'featured' | 'price-low' | 'price-high' | 'rating' | 'newest';
  searchQuery: string;
  inStockOnly: boolean;
  minRating: number;
}
