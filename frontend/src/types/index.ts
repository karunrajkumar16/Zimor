export interface ProductImage {
  url: string;
  publicId?: string;
  alt: string;
}

export type ReviewStatus = 'pending' | 'approved' | 'rejected';

export interface ReviewMediaItem {
  type: 'photo' | 'video';
  url: string;
  publicId?: string;
  thumbnailUrl?: string;
  caption?: string;
  width?: number;
  height?: number;
  format?: string;
  bytes?: number;
}

export interface ReviewRatingDistribution {
  5: number;
  4: number;
  3: number;
  2: number;
  1: number;
}

export interface ReviewStatsSummary {
  averageRating: number;
  numReviews: number;
  distribution: ReviewRatingDistribution;
}

export interface AdminReviewStats {
  totalReviews: number;
  approvedReviews: number;
  pendingReviews: number;
  rejectedReviews: number;
  averageRating: number;
  averageApprovedRating: number;
}

export interface CustomerReview {
  id: string;
  productId?: string;
  productSlug: string;
  productName: string;
  productImage?: string;
  customerId?: string;
  customerEmail?: string;
  orderId?: string;
  userName: string;
  userCity?: string;
  userAvatar?: string;
  rating: number;
  title: string;
  comment: string;
  verifiedPurchase: boolean;
  status?: ReviewStatus;
  featured?: boolean;
  moderationNote?: string;
  moderatedBy?: string;
  moderatedAt?: string;
  date: string;
  media?: ReviewMediaItem[];
  helpfulCount?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface Product {
  id: string;
  name: string;
  slug: string;
  tagline: string;
  description: string;
  price: number;
  compareAtPrice: number;
  category: 'tote-bags' | 'laptop-bags' | 'shoulder-bags' | string;
  categoryLabel: string;
  sku?: string;
  sizes: string[];
  stock: number;
  isPublished?: boolean;
  isFeatured: boolean;
  isComingSoon?: boolean;
  sortOrder?: number;
  createdAt?: string;
  updatedAt?: string;
  averageRating: number;
  numReviews: number;
  images: ProductImage[];
  features: string[];
  material: string[];
  careInstructions: string[];
  dimensions: {
    length: string;
    height: string;
    width: string;
    strapDrop: string;
    weight?: string;
  };
  suitableProfessions: string[];
  laptopCompatibility: string;
  whyYoullLoveIt?: string;
  strap?: string;
  netQuantity?: string;
  shippingPolicy?: string[];
  returnPolicy?: string[];
  moreInformation?: {
    importedAndMarketedBy?: string;
    customerCare?: string;
    countryOfOrigin?: string;
  };
}

export interface CartItem {
  id: string;
  productId: string;
  product: Product;
  quantity: number;
  selectedSize: string;
}

export interface OrderReturnItem {
  productId: string;
  name: string;
  slug?: string;
  color?: string;
  size?: string;
  quantityOrdered: number;
  quantityRequested: number;
  quantityReceived: number;
  quantityApproved: number;
  quantityRejected: number;
  inspectionStatus: 'pending' | 'passed' | 'failed' | 'partially_passed';
  inspectionNotes?: string;
  rejectionReason?: string;
  inventoryRestocked: boolean;
  restockedQuantity: number;
  restockedAt?: string;
  quarantined: boolean;
  quarantinedQuantity: number;
  quarantinedAt?: string;
  quarantineReason?: string;
  quarantineReleasedQuantity?: number;
}

export interface OrderReturnRequest {
  status: 'none' | 'requested' | 'approved' | 'rejected' | 'completed';
  type?: 'return' | 'exchange';
  reason?: string;
  details?: string;
  imageUrls?: string[];
  requestedAt?: string;
  adminNotes?: string;
  adminDecidedAt?: string;
  adminDecidedBy?: string;
  refundInitiated?: boolean;
  refundId?: string;
  refundAmount?: number;
  physicalItemReceived?: boolean;
  physicalItemReceivedAt?: string;
  inspectionStatus?: 'pending' | 'passed' | 'failed' | 'partially_passed' | 'not_applicable';
  inspectedAt?: string;
  inspectedBy?: string;
  inspectionNotes?: string;
  inventoryRestocked?: boolean;
  inventoryRestockedAt?: string;
  items?: OrderReturnItem[];
  totalRequestedQuantity?: number;
  totalRestockedQuantity?: number;
  totalQuarantinedQuantity?: number;
}

export interface Order {
  id: string;
  orderNumber: string;
  date: string;
  items: {
    productId: string;
    name: string;
    slug: string;
    image: string;
    color?: string;
    size: string;
    price: number;
    quantity: number;
  }[];
  shippingAddress: {
    fullName: string;
    addressLine1: string;
    addressLine2?: string;
    city: string;
    state: string;
    pincode: string;
    phone: string;
  };
  shippingMethod: string;
  paymentMethod: string;
  subtotal: number;
  discount: number;
  shippingFee: number;
  total: number;
  status: 'Order Received' | 'Pending' | 'Paid' | 'Processing' | 'Confirmed' | 'Dispatched' | 'In Transit' | 'Shipped' | 'Picked Up' | 'Out for Delivery' | 'Delivered' | 'Cancelled' | 'Failed' | 'Delayed' | 'RTO' | 'Returned';
  paymentStatus?: 'Pending' | 'Paid' | 'Failed' | 'Refunded';
  refundStatus?: 'None' | 'Refund Pending' | 'Refund Processing' | 'Refund Completed';
  paymentMode?: 'test' | 'live';
  fulfillmentStatus?: 'pending_payment' | 'eligible' | 'processing' | 'fulfilled' | 'partially_fulfilled' | 'failed' | 'held' | 'cancelled';
  amountPaid?: number;
  amountRefunded?: number;
  refundId?: string;
  cancelledAt?: string;
  cancelledBy?: string;
  cancellationReason?: string;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  razorpaySignature?: string;
  promoCode?: string;
  trackingNumber: string;
  courierName: string;
  estimatedDelivery: string;
  customerId?: string;
  customerEmail?: string;
  isDemo?: boolean;
  isDemoLogistics?: boolean;
  demoExpiresAt?: string;
  returnRequest?: OrderReturnRequest;
  // Shiprocket Logistics Integration Fields
  shiprocketOrderId?: string;
  shiprocketShipmentId?: number;
  shiprocketStatus?: string;
  shiprocketStatusCode?: number;
  awbCode?: string;
  courierPartner?: string;
  courierCompanyId?: number;
  shippingCharges?: number;
  shippingLabelUrl?: string;
  pickupLocation?: string;
  trackingHistory?: TrackingScan[];
  lastSyncedAt?: string;
  shiprocketError?: string;
  auditLogs?: OrderAuditLog[];
  shiprocketWebhookEventsProcessed?: string[];
}

export interface OrderAuditLog {
  timestamp: string;
  actor: string;
  action: string;
  message: string;
  metadata?: any;
}

export interface TrackingScan {
  date: string;
  status: string;
  activity: string;
  location: string;
}

export interface Address {
  id: string;
  fullName: string;
  line1: string;
  line2?: string;
  city: string;
  state: string;
  pincode: string;
  phone: string;
  isDefault: boolean;
}

export interface Customer {
  id: string;
  email: string;
  name: string;
  phone?: string;
  googleId?: string;
  avatar?: string;
  authProvider?: 'google' | 'local';
  totalSpent?: number;
  liveSpent?: number;
  testSpent?: number;
  orderCount?: number;
  liveOrderCount?: number;
  testOrderCount?: number;
  addresses: Address[];
  orders: string[];
  createdAt: string;
  updatedAt: string;
  isDemo?: boolean;
  isDemoLogistics?: boolean;
  demoExpiresAt?: string;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description?: string;
  parentId?: string;
  createdAt: string;
}

export interface MediaItem {
  id: string;
  filename: string;
  originalName: string;
  url: string;
  publicId?: string;
  mimeType: string;
  size: number;
  width?: number;
  height?: number;
  alt?: string;
  folder: string;
  productId?: string;
  createdAt: string;
}

export interface SiteContent {
  page: string;
  section: string;
  data: Record<string, unknown>;
  updatedAt: string;
}

export interface AboutMediaSection {
  id: string; // 'brandOverview' | 'brandStory' | 'brandVision' | 'brandMission' | 'brandValues'
  title: string;
  subtitle: string;
  description: string;
  recommendedAspect: string;
  recommendedResolution: string;
  url: string;
  publicId?: string;
  alt: string;
  width?: number;
  height?: number;
  updatedAt?: string;
  updatedBy?: string;
}

export type AboutMediaMapping = Record<string, AboutMediaSection>;

export interface VisualMediaItem {
  id: string;
  scope: 'homepage' | 'about';
  sectionGroup: string;
  title: string;
  label: string;
  description: string;
  recommendedAspect: string;
  recommendedResolution: string;
  url: string;
  publicId?: string;
  alt: string;
  cloudinaryFolder: string;
  mediaType?: 'image' | 'video';
  width?: number;
  height?: number;
  updatedAt?: string;
  updatedBy?: string;
}

export type VisualMediaMapping = Record<string, VisualMediaItem>;

export type ProfessionCardId = 'everyday' | 'work' | 'travel';

export interface ProfessionCardConfig {
  id: ProfessionCardId;
  name: string;
  subtitle: string;
  description: string;
  silhouette: string;
  linkText: string;
  href: string;
  desktopImage: string;
  desktopPublicId?: string;
  desktopWidth?: number;
  desktopHeight?: number;
  mobileImage: string;
  mobilePublicId?: string;
  mobileWidth?: number;
  mobileHeight?: number;
  objectPosition: string;
  alt: string;
  order: number;
  updatedAt?: string;
  updatedBy?: string;
}

export interface ShopByProfessionData {
  cards: ProfessionCardConfig[];
  updatedAt?: string;
  updatedBy?: string;
}

export interface ShopByProfessionAdminState {
  published: ShopByProfessionData;
  draft: ShopByProfessionData;
  hasDraftChanges: boolean;
  canRestorePrevious: boolean;
  publishedAt?: string;
  publishedBy?: string;
  draftUpdatedAt?: string;
  draftUpdatedBy?: string;
}


