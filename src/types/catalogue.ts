export type LanguageMode = 'en' | 'hi' | 'both';

export type NavTab = 'home' | 'categories' | 'designs' | 'search' | 'settings';

export type DesignsViewMode = 'numbers' | 'grouped';

export type SortOption =
  | 'newest'
  | 'oldest'
  | 'designNoAsc'
  | 'designNoDesc'
  | 'mainIdAsc'
  | 'priceAsc'
  | 'priceDesc';

export interface SizeChartColumn {
  key: string;
  label: string;
}

export interface SizeChartMeasurements {
  length?: string;
  chestBust?: string;
  waist?: string;
  hip?: string;
  [key: string]: string | undefined;
}

export interface SizeChartRow {
  size: string;
  length?: string;
  chestBust?: string;
  waist?: string;
  hip?: string;
  cm?: SizeChartMeasurements;
  [key: string]: string | SizeChartMeasurements | undefined;
}

export interface GarmentDetails {
  sizes?: string[];
  sizeChart?: SizeChartRow[];
  sizeChartColumns?: SizeChartColumn[];
  sizeChartUnit?: 'inch' | 'cm';
  fabric?: string;
  bottomFabric?: string;
  stitchType?: string;
  bottomColor?: string;
  fitShape?: string;
  bottomType?: string;
  length?: string;
  sleeveLength?: string;
  netQuantity?: string;
  dupattaFabric?: string;
  neck?: string;
  pattern?: string;
  dupattaColor?: string;
}

export interface ProductSeoData {
  metaTitle?: string;
  metaDescription?: string;
  focusKeyword?: string;
  secondaryKeywords?: string[];
  slug?: string;
  imageAlt?: string;
  tags?: string[];
  updatedAt?: string;
}

export interface MainDesign {
  id: string;
  mainDesignCode: string;
  title: string;
  description: string;
  category?: string;
  price?: number;
  coverVariantId?: string;
  details?: GarmentDetails;
  seo?: ProductSeoData;
  createdAt: string;
  updatedAt: string;
}

export interface DesignVariant {
  id: string;
  mainDesignId: string;
  designNumber: string;
  shareCode?: string;
  colorName: string;
  colorHex: string;
  price?: number;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface DesignPhoto {
  id: string;
  variantId: string;
  mainDesignId: string;
  blob?: Blob;
  bytes?: ArrayBuffer;
  imageUrl?: string;
  cloudinaryPublicId?: string;
  mimeType: string;
  originalBytes?: ArrayBuffer;
  originalMimeType?: string;
  originalWidth?: number;
  originalHeight?: number;
  fileName: string;
  sizeBytes: number;
  width: number;
  height: number;
  sortOrder: number;
  watermarkedCode?: string;
  createdAt: string;
}

export interface AppMeta {
  key: string;
  value: string;
}

export interface VariantWithDetails extends DesignVariant {
  mainDesign: MainDesign;
  photos: DesignPhoto[];
  coverPhoto: DesignPhoto | null;
}

export interface MainDesignWithDetails extends MainDesign {
  variants: VariantWithDetails[];
  totalPhotos: number;
}

export interface BackupManifestPhoto {
  id: string;
  variantId: string;
  mainDesignId: string;
  mimeType: string;
  fileName: string;
  sizeBytes: number;
  width: number;
  height: number;
  sortOrder: number;
  watermarkedCode?: string;
  createdAt: string;
  path?: string;
  dataUrl?: string;
}

export type OrderStatus =
  | 'pending_confirmation'
  | 'confirmed'
  | 'processing'
  | 'shipped'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled'
  | 'return_requested'
  | 'return_approved'
  | 'returned'
  | 'refunded';

export interface OrderTimelineEvent {
  status: OrderStatus;
  note?: string;
  at: string;
}

export type PaymentMethodType = 'upi' | 'bank';

export type OrderPaymentMode = 'cod' | 'online';

export type OrderPaymentStatus = 'cod_pending' | 'awaiting_verification' | 'verified';

export interface PaymentMethodConfig {
  id: string;
  type: PaymentMethodType;
  label: string;
  enabled: boolean;
  upiId?: string;
  accountHolder?: string;
  bankName?: string;
  accountNumber?: string;
  ifscCode?: string;
  branch?: string;
  note?: string;
}

export interface OrderRecord {
  id: string;
  orderCode?: string;
  variantId: string;
  mainDesignId: string;
  designNumber: string;
  shareCode?: string;
  productName: string;
  color: string;
  size: string;
  quantity: number;
  unitPrice: number;
  totalAmount: number;
  currency?: string;
  customerName: string;
  mobileNumber: string;
  whatsappNumber: string;
  customerEmail?: string;
  deliveryAddress: string;
  houseFlatNumber: string;
  areaLocality: string;
  city: string;
  state: string;
  pinCode: string;
  sellerWhatsappNumber: string;
  paymentMode?: OrderPaymentMode;
  paymentMethodType?: PaymentMethodType;
  paymentMethodLabel?: string;
  transactionId?: string;
  payerName?: string;
  paidAmount?: number;
  paymentDate?: string;
  paymentStatus?: OrderPaymentStatus;
  messageText: string;
  status: OrderStatus;
  courierName?: string;
  trackingNumber?: string;
  estimatedDelivery?: string;
  statusNote?: string;
  returnReason?: string;
  timeline?: OrderTimelineEvent[];
  createdAt: string;
  updatedAt: string;
}

export interface PublicOrderTrackingRecord {
  id: string;
  orderCode: string;
  mainDesignId?: string;
  variantId?: string;
  designNumber: string;
  shareCode?: string;
  productName: string;
  color: string;
  size: string;
  quantity: number;
  totalAmount: number;
  currency: string;
  city: string;
  state: string;
  paymentMode: OrderPaymentMode;
  paymentStatus: OrderPaymentStatus;
  status: OrderStatus;
  courierName?: string;
  trackingNumber?: string;
  estimatedDelivery?: string;
  statusNote?: string;
  returnReason?: string;
  timeline: OrderTimelineEvent[];
  createdAt: string;
  updatedAt: string;
}

export type InquiryTopic =
  | 'product'
  | 'size_fit'
  | 'price_bulk'
  | 'delivery'
  | 'return_exchange'
  | 'payment'
  | 'other';

export type InquiryStatus = 'open' | 'answered' | 'closed';

export interface CustomerInquiryRecord {
  id: string;
  ticketCode: string;
  customerName: string;
  mobileNumber: string;
  customerEmail?: string;
  topic: InquiryTopic;
  referenceCode?: string;
  question: string;
  status: InquiryStatus;
  sellerReply?: string;
  repliedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PublicInquiryTrackingRecord {
  id: string;
  ticketCode: string;
  topic: InquiryTopic;
  referenceCode?: string;
  question: string;
  status: InquiryStatus;
  sellerReply?: string;
  repliedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SellerSettings {
  whatsappNumber: string;
  businessName: string;
  currency: string;
  defaultShareMessage: string;
  includeDesignNoInShare: boolean;
  codEnabled: boolean;
  onlinePaymentEnabled: boolean;
  includePaymentsInLink: boolean;
  paymentMethods: PaymentMethodConfig[];
}

export interface HeroPosterConfig {
  enabled: boolean;
  kicker: string;
  headline: string;
  accentLine: string;
  subtitle: string;
  calloutLabel: string;
  calloutValue: string;
  calloutSub: string;
  buttonLabel: string;
  imageDataUrl?: string;
  updatedAt?: string;
}

export interface BackupPayload {
  format: 'garment-design-catalogue-backup';
  version: 1;
  exportedAt: string;
  categories?: string[];
  sellerWhatsapp?: string;
  sellerSettings?: SellerSettings;
  orders?: OrderRecord[];
  mainDesigns: MainDesign[];
  variants: DesignVariant[];
  photos: BackupManifestPhoto[];
}

export interface RestoreSummary {
  mainDesignsAdded: number;
  variantsAdded: number;
  variantsSkipped: number;
  photosAdded: number;
  mode: 'merge' | 'replace';
}

export interface ColorPreset {
  name: string;
  hi: string;
  hex: string;
}

export interface ProductReview {
  id: string;
  mainDesignId: string;
  variantId?: string;
  designNumber?: string;
  colorName?: string;
  rating: number;
  reviewerName: string;
  title?: string;
  comment?: string;
  verifiedPurchase: boolean;
  createdAt: string;
}

export interface ProductRatingSummary {
  mainDesignId: string;
  average: number;
  count: number;
  distribution: [number, number, number, number, number];
}

