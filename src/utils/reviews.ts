import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
} from 'firebase/firestore';
import {
  firebaseAuth,
  firestoreDb,
  handleFirestoreError,
  OWNER_CLOUD_EMAIL,
  OperationType,
} from '../firebase';
import type {
  OrderStatus,
  ProductRatingSummary,
  ProductReview,
} from '../types/catalogue';
import {
  normalizeMobileForHash,
  ORDER_STATUS_META,
  sha256Hex,
} from './orderTracking';

const REVIEWS_COLLECTION = 'product_reviews';
const TRACKING_COLLECTION = 'order_tracking';
const ID_SAFE_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

export const REVIEW_MAX_NAME = 60;
export const REVIEW_MAX_TITLE = 80;
export const REVIEW_MAX_COMMENT = 600;
export const REVIEW_MAX_COLOR = 80;
export const REVIEW_MAX_DESIGN_NO = 80;

const ELIGIBLE_REVIEW_STATUSES: ReadonlySet<string> = new Set([
  'delivered',
  'return_requested',
  'return_approved',
  'returned',
  'refunded',
]);

export interface VerifiedPurchaseOrder {
  orderId: string;
  orderCode: string;
  mobileHash: string;
  designNumber: string;
  variantId?: string;
  colorName?: string;
  status: OrderStatus;
}

export interface VerifyPurchaseInput {
  orderCode: string;
  mobileNumber: string;
  mainDesignId: string;
  designNumbers: string[];
  hi?: boolean;
}

export interface SubmitVerifiedReviewInput {
  verifiedOrder: VerifiedPurchaseOrder;
  mainDesignId: string;
  rating: number;
  reviewerName: string;
  title?: string;
  comment?: string;
}

function clamp(raw: string, maxLen: number): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function clampMultiline(raw: string, maxLen: number): string {
  return raw.trim().slice(0, maxLen);
}

function timestampToIso(raw: unknown): string {
  if (raw instanceof Timestamp) return raw.toDate().toISOString();
  if (typeof raw === 'string' && raw.trim()) return raw;
  return new Date().toISOString();
}

function parseReviewDoc(id: string, data: Record<string, unknown>): ProductReview | null {
  const mainDesignId = typeof data.mainDesignId === 'string' ? data.mainDesignId.trim() : '';
  const ratingRaw = typeof data.rating === 'number' ? Math.round(data.rating) : 0;
  const reviewerName = typeof data.reviewerName === 'string' ? data.reviewerName.trim() : '';
  if (!mainDesignId || !ID_SAFE_REGEX.test(mainDesignId)) return null;
  if (ratingRaw < 1 || ratingRaw > 5) return null;
  if (!reviewerName) return null;
  if (data.verifiedPurchase !== true) return null;

  const review: ProductReview = {
    id,
    mainDesignId,
    rating: ratingRaw,
    reviewerName: reviewerName.slice(0, REVIEW_MAX_NAME),
    verifiedPurchase: true,
    createdAt: timestampToIso(data.createdAt),
  };

  if (typeof data.variantId === 'string' && ID_SAFE_REGEX.test(data.variantId.trim())) {
    review.variantId = data.variantId.trim();
  }
  if (typeof data.designNumber === 'string' && data.designNumber.trim()) {
    review.designNumber = data.designNumber.trim().slice(0, REVIEW_MAX_DESIGN_NO);
  }
  if (typeof data.colorName === 'string' && data.colorName.trim()) {
    review.colorName = data.colorName.trim().slice(0, REVIEW_MAX_COLOR);
  }
  if (typeof data.title === 'string' && data.title.trim()) {
    review.title = data.title.trim().slice(0, REVIEW_MAX_TITLE);
  }
  if (typeof data.comment === 'string' && data.comment.trim()) {
    review.comment = data.comment.trim().slice(0, REVIEW_MAX_COMMENT);
  }

  return review;
}

export function isCloudAdminSignedIn(): boolean {
  const user = firebaseAuth.currentUser;
  return Boolean(
    user &&
      user.emailVerified &&
      user.email?.toLowerCase() === OWNER_CLOUD_EMAIL.toLowerCase(),
  );
}

export function computeRatingSummary(
  mainDesignId: string,
  reviews: ProductReview[],
): ProductRatingSummary {
  const distribution: [number, number, number, number, number] = [0, 0, 0, 0, 0];
  let sum = 0;
  let count = 0;

  for (const r of reviews) {
    if (r.mainDesignId !== mainDesignId) continue;
    const star = Math.round(r.rating);
    if (star < 1 || star > 5) continue;
    distribution[star - 1] += 1;
    sum += star;
    count += 1;
  }

  const average = count > 0 ? Math.round((sum / count) * 10) / 10 : 0;
  return {
    mainDesignId,
    average,
    count,
    distribution,
  };
}

export function buildRatingSummaryMap(
  reviews: ProductReview[],
): Record<string, ProductRatingSummary> {
  const grouped = new Map<string, ProductReview[]>();
  for (const r of reviews) {
    const existing = grouped.get(r.mainDesignId);
    if (existing) existing.push(r);
    else grouped.set(r.mainDesignId, [r]);
  }
  const out: Record<string, ProductRatingSummary> = {};
  for (const [mainDesignId, list] of grouped.entries()) {
    const summary = computeRatingSummary(mainDesignId, list);
    if (summary.count > 0) {
      out[mainDesignId] = summary;
    }
  }
  return out;
}

export async function fetchAllProductReviews(): Promise<ProductReview[]> {
  try {
    const q = query(collection(firestoreDb, REVIEWS_COLLECTION), limit(200));
    const snap = await getDocs(q);
    const out: ProductReview[] = [];
    for (const d of snap.docs) {
      const parsed = parseReviewDoc(d.id, d.data() as Record<string, unknown>);
      if (parsed) out.push(parsed);
    }
    out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return out;
  } catch (err) {
    console.warn('Could not load product reviews:', err);
    return [];
  }
}

export async function fetchProductReviewsForDesign(
  mainDesignId: string,
): Promise<ProductReview[]> {
  if (!ID_SAFE_REGEX.test(mainDesignId)) return [];
  try {
    const q = query(
      collection(firestoreDb, REVIEWS_COLLECTION),
      where('mainDesignId', '==', mainDesignId),
      limit(50),
    );
    const snap = await getDocs(q);
    const out: ProductReview[] = [];
    for (const d of snap.docs) {
      const parsed = parseReviewDoc(d.id, d.data() as Record<string, unknown>);
      if (parsed) out.push(parsed);
    }
    out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return out;
  } catch (err) {
    console.warn('Could not load design reviews:', err);
    return [];
  }
}

/** Verifies buyer order against /order_tracking using Order ID + SHA-256 Mobile Number hash. */
export async function verifyPurchaseForProduct(
  input: VerifyPurchaseInput,
): Promise<VerifiedPurchaseOrder> {
  const hi = Boolean(input.hi);
  const orderCode = input.orderCode.trim().toUpperCase();
  if (!orderCode || orderCode.length < 4 || orderCode.length > 32) {
    throw new Error(
      hi
        ? 'कृपया सही Order ID डालें (जैसे ORD-123456)।'
        : 'Please enter a valid Order ID (e.g. ORD-123456).',
    );
  }

  const mobileNorm = normalizeMobileForHash(input.mobileNumber);
  if (mobileNorm.length < 10) {
    throw new Error(
      hi
        ? 'कृपया ऑर्डर करते समय दिया गया 10 अंकों का मोबाइल नंबर डालें।'
        : 'Please enter the 10-digit mobile number used when ordering.',
    );
  }

  const mobileHash = await sha256Hex(mobileNorm);

  const q = query(
    collection(firestoreDb, TRACKING_COLLECTION),
    where('orderCode', '==', orderCode),
    limit(5),
  );
  const snap = await getDocs(q);
  const match = snap.docs.find((docSnap) => {
    const data = docSnap.data() as Record<string, unknown>;
    return data.mobileHash === mobileHash;
  });

  if (!match) {
    throw new Error(
      hi
        ? 'इस Order ID और मोबाइल नंबर से कोई ऑर्डर नहीं मिला।'
        : 'No order found matching this Order ID and mobile number.',
    );
  }

  const data = match.data() as Record<string, unknown>;
  const orderId = match.id;
  const trackingDesignId =
    typeof data.mainDesignId === 'string' && data.mainDesignId.trim()
      ? data.mainDesignId.trim()
      : '';
  const trackingDesignNo =
    typeof data.designNumber === 'string' ? data.designNumber.trim() : '';

  const normalizedAllowedNumbers = new Set(
    input.designNumbers.map((n) => n.trim().toLowerCase()).filter(Boolean),
  );

  const productMatches = trackingDesignId
    ? trackingDesignId === input.mainDesignId
    : Boolean(trackingDesignNo && normalizedAllowedNumbers.has(trackingDesignNo.toLowerCase()));

  if (!productMatches) {
    throw new Error(
      hi
        ? 'यह ऑर्डर इस प्रोडक्ट के लिए नहीं है। कृपया वही प्रोडक्ट खोलें जिसे आपने खरीदा है।'
        : 'This order is for a different product. Please open the exact design you purchased.',
    );
  }

  const status = (typeof data.status === 'string' ? data.status : 'pending_confirmation') as OrderStatus;
  if (status === 'cancelled') {
    throw new Error(
      hi
        ? 'कैंसल किए गए ऑर्डर पर रेटिंग नहीं दी जा सकती।'
        : 'Cancelled orders cannot be rated.',
    );
  }

  if (!ELIGIBLE_REVIEW_STATUSES.has(status)) {
    const statusLabel = ORDER_STATUS_META[status]?.label ?? status;
    throw new Error(
      hi
        ? `डिलीवरी के बाद ही आप रेटिंग दे सकते हैं। अभी ऑर्डर स्टेटस: ${statusLabel}`
        : `You can rate this product once it is delivered. Current status: ${statusLabel}.`,
    );
  }

  // Prevent duplicate review for the same order
  const existingReviewSnap = await getDoc(doc(firestoreDb, REVIEWS_COLLECTION, orderId));
  if (existingReviewSnap.exists()) {
    throw new Error(
      hi
        ? 'आप इस ऑर्डर के लिए पहले ही रिव्यू दे चुके हैं।'
        : 'You have already submitted a review for this order.',
    );
  }

  return {
    orderId,
    orderCode: typeof data.orderCode === 'string' ? data.orderCode.trim() : orderCode,
    mobileHash,
    designNumber: trackingDesignNo,
    variantId:
      typeof data.variantId === 'string' && ID_SAFE_REGEX.test(data.variantId.trim())
        ? data.variantId.trim()
        : undefined,
    colorName: typeof data.color === 'string' && data.color.trim() ? data.color.trim() : undefined,
    status,
  };
}

export async function submitProductReview(
  input: SubmitVerifiedReviewInput,
): Promise<ProductReview> {
  const { verifiedOrder } = input;
  const mainDesignId = input.mainDesignId.trim();
  if (!ID_SAFE_REGEX.test(mainDesignId)) {
    throw new Error('Invalid product reference.');
  }
  if (!ID_SAFE_REGEX.test(verifiedOrder.orderId)) {
    throw new Error('Invalid verified order reference.');
  }

  const rating = Math.round(input.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    throw new Error('Please choose a star rating from 1 to 5.');
  }

  const reviewerName = clamp(input.reviewerName, REVIEW_MAX_NAME);
  if (!reviewerName) {
    throw new Error('Please enter your name.');
  }

  const reviewId = verifiedOrder.orderId;
  const payload: Record<string, unknown> = {
    mainDesignId,
    rating,
    reviewerName,
    verifiedPurchase: true,
    buyerOrderCode: verifiedOrder.orderCode,
    buyerMobileHash: verifiedOrder.mobileHash,
    createdAt: serverTimestamp(),
  };

  if (verifiedOrder.variantId && ID_SAFE_REGEX.test(verifiedOrder.variantId)) {
    payload.variantId = verifiedOrder.variantId;
  }

  const cleanDesignNo = verifiedOrder.designNumber
    ? clamp(verifiedOrder.designNumber, REVIEW_MAX_DESIGN_NO)
    : '';
  if (cleanDesignNo) {
    payload.designNumber = cleanDesignNo;
  }

  const cleanColor = verifiedOrder.colorName ? clamp(verifiedOrder.colorName, REVIEW_MAX_COLOR) : '';
  if (cleanColor) {
    payload.colorName = cleanColor;
  }

  const cleanTitle = input.title ? clamp(input.title, REVIEW_MAX_TITLE) : '';
  if (cleanTitle) {
    payload.title = cleanTitle;
  }

  const cleanComment = input.comment ? clampMultiline(input.comment, REVIEW_MAX_COMMENT) : '';
  if (cleanComment) {
    payload.comment = cleanComment;
  }

  try {
    await setDoc(doc(firestoreDb, REVIEWS_COLLECTION, reviewId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${REVIEWS_COLLECTION}/${reviewId}`);
  }

  return {
    id: reviewId,
    mainDesignId,
    variantId: verifiedOrder.variantId,
    designNumber: cleanDesignNo || undefined,
    colorName: cleanColor || undefined,
    rating,
    reviewerName,
    title: cleanTitle || undefined,
    comment: cleanComment || undefined,
    verifiedPurchase: true,
    createdAt: new Date().toISOString(),
  };
}

export async function deleteProductReview(reviewId: string): Promise<void> {
  if (!ID_SAFE_REGEX.test(reviewId)) {
    throw new Error('Invalid review ID.');
  }
  if (!isCloudAdminSignedIn()) {
    throw new Error('Please connect your Google Store Sync account in Settings to delete reviews.');
  }
  try {
    await deleteDoc(doc(firestoreDb, REVIEWS_COLLECTION, reviewId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${REVIEWS_COLLECTION}/${reviewId}`);
  }
}
