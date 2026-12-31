import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  firebaseAuth,
  firestoreDb,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import type {
  CustomerInquiryRecord,
  InquiryStatus,
  InquiryTopic,
  PublicInquiryTrackingRecord,
} from '../types/catalogue';
import { isOwnerCloudUser } from './cloudSync';
import {
  isValidEmail,
  normalizeEmailForHash,
  normalizeMobileForHash,
  sha256Hex,
} from './orderTracking';

const INQUIRIES_COLLECTION = 'inquiries';
const INQUIRY_TRACKING_COLLECTION = 'inquiry_tracking';
const ID_SAFE_REGEX = /^[a-zA-Z0-9_-]+$/;

export const INQUIRY_TOPICS: { value: InquiryTopic; label: string; hi: string }[] = [
  { value: 'product', label: 'Product Info', hi: 'प्रोडक्ट' },
  { value: 'size_fit', label: 'Size & Fit', hi: 'साइज' },
  { value: 'price_bulk', label: 'Price / Bulk', hi: 'रेट / थोक' },
  { value: 'delivery', label: 'Delivery', hi: 'डिलीवरी' },
  { value: 'return_exchange', label: 'Return / Exchange', hi: 'रिटर्न' },
  { value: 'payment', label: 'Payment', hi: 'पेमेंट' },
  { value: 'other', label: 'Other', hi: 'अन्य' },
];

export const INQUIRY_TOPIC_LABELS: Record<InquiryTopic, string> = {
  product: 'Product Info',
  size_fit: 'Size & Fit',
  price_bulk: 'Price / Bulk',
  delivery: 'Delivery',
  return_exchange: 'Return / Exchange',
  payment: 'Payment',
  other: 'Other',
};

export const INQUIRY_STATUS_META: Record<
  InquiryStatus,
  { label: string; className: string }
> = {
  open: {
    label: 'Waiting for Reply',
    className: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]',
  },
  answered: {
    label: 'Answered',
    className: 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]',
  },
  closed: {
    label: 'Closed',
    className: 'bg-[#F3F4F6] text-[#374151] border-[#D1D5DB]',
  },
};

const VALID_TOPICS = new Set<string>(INQUIRY_TOPICS.map((t) => t.value));
const VALID_STATUSES = new Set<string>(['open', 'answered', 'closed']);

function parseTopic(raw: unknown): InquiryTopic {
  return typeof raw === 'string' && VALID_TOPICS.has(raw) ? (raw as InquiryTopic) : 'other';
}

function parseStatus(raw: unknown): InquiryStatus {
  return typeof raw === 'string' && VALID_STATUSES.has(raw) ? (raw as InquiryStatus) : 'open';
}

function clampStr(val: string | undefined, maxLen: number): string {
  return (val ?? '').trim().slice(0, maxLen);
}

function sanitizeId(raw: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  if (cleaned && ID_SAFE_REGEX.test(cleaned)) return cleaned;
  return `inq-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function timestampToIso(val: unknown): string {
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as Timestamp).toDate === 'function') {
    return (val as Timestamp).toDate().toISOString();
  }
  if (typeof val === 'string' && val.trim()) return val;
  return new Date().toISOString();
}

export function generateTicketCode(): string {
  const num = Math.floor(100000 + Math.random() * 900000);
  return `ASK-${num}`;
}

export interface SubmitInquiryInput {
  customerName: string;
  mobileNumber: string;
  customerEmail?: string;
  topic: InquiryTopic;
  referenceCode?: string;
  question: string;
}

/** Public create: writes private ticket to /inquiries and zero-PII tracker to /inquiry_tracking. */
export async function submitCloudInquiry(input: SubmitInquiryInput): Promise<{
  inquiryId: string;
  ticketCode: string;
}> {
  const inquiryId = sanitizeId(`inq-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  const ticketCode = generateTicketCode();
  const mobileClean = clampStr(input.mobileNumber, 20);
  const emailRaw = input.customerEmail?.trim().toLowerCase();
  const validEmail = emailRaw && isValidEmail(emailRaw) ? clampStr(emailRaw, 160) : undefined;
  const refClean = clampStr(input.referenceCode, 60);
  const questionClean = clampStr(input.question, 1000);
  const topic = parseTopic(input.topic);

  const privatePayload: Record<string, unknown> = {
    ticketCode,
    customerName: clampStr(input.customerName, 120),
    mobileNumber: mobileClean,
    topic,
    question: questionClean,
    status: 'open',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (validEmail) privatePayload.customerEmail = validEmail;
  if (refClean) privatePayload.referenceCode = refClean;

  try {
    await setDoc(doc(firestoreDb, INQUIRIES_COLLECTION, inquiryId), privatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${INQUIRIES_COLLECTION}/${inquiryId}`);
  }

  try {
    const mobileHash = await sha256Hex(normalizeMobileForHash(mobileClean));
    const trackingPayload: Record<string, unknown> = {
      ticketCode,
      mobileHash,
      topic,
      question: questionClean,
      status: 'open',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (validEmail) {
      trackingPayload.emailHash = await sha256Hex(normalizeEmailForHash(validEmail));
    }
    if (refClean) trackingPayload.referenceCode = refClean;
    await setDoc(doc(firestoreDb, INQUIRY_TRACKING_COLLECTION, inquiryId), trackingPayload);
  } catch {
    // Non-fatal: private ticket already reached seller
  }

  return { inquiryId, ticketCode };
}

/** Public zero-login lookup: tracks answers by Mobile Number, Email, or Ticket ID (ASK-XXXXXX). */
export async function trackInquiriesByLookup(
  rawInput: string,
): Promise<PublicInquiryTrackingRecord[]> {
  const input = rawInput.trim();
  if (!input) return [];

  let field: 'mobileHash' | 'emailHash' | 'ticketCode';
  let value: string;

  if (/^ask-[a-z0-9-]+$/i.test(input)) {
    field = 'ticketCode';
    value = input.toUpperCase();
  } else if (input.includes('@')) {
    if (!isValidEmail(input)) {
      throw new Error('Enter a valid email address.');
    }
    field = 'emailHash';
    value = await sha256Hex(normalizeEmailForHash(input));
  } else {
    const mobileNorm = normalizeMobileForHash(input);
    if (mobileNorm.length < 10) {
      throw new Error('Enter a valid 10-digit mobile number, email, or Ticket ID (e.g. ASK-123456).');
    }
    field = 'mobileHash';
    value = await sha256Hex(mobileNorm);
  }

  const q = query(
    collection(firestoreDb, INQUIRY_TRACKING_COLLECTION),
    where(field, '==', value),
    limit(20),
  );
  const snap = await getDocs(q);
  const list: PublicInquiryTrackingRecord[] = snap.docs.map((docSnap) => {
    const d = docSnap.data() as Record<string, unknown>;
    return {
      id: docSnap.id,
      ticketCode: typeof d.ticketCode === 'string' ? d.ticketCode : docSnap.id.slice(0, 8).toUpperCase(),
      topic: parseTopic(d.topic),
      referenceCode:
        typeof d.referenceCode === 'string' && d.referenceCode.trim() ? d.referenceCode : undefined,
      question: typeof d.question === 'string' ? d.question : '',
      status: parseStatus(d.status),
      sellerReply:
        typeof d.sellerReply === 'string' && d.sellerReply.trim() ? d.sellerReply : undefined,
      repliedAt: d.repliedAt ? timestampToIso(d.repliedAt) : undefined,
      createdAt: timestampToIso(d.createdAt),
      updatedAt: timestampToIso(d.updatedAt),
    };
  });

  return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Owner-only real-time listener for incoming customer questions. */
export function subscribeCloudInquiries(
  onInquiries: (list: CustomerInquiryRecord[]) => void,
  onError?: (err: unknown) => void,
): () => void {
  if (!isOwnerCloudUser(firebaseAuth.currentUser)) {
    return () => {};
  }
  const q = query(
    collection(firestoreDb, INQUIRIES_COLLECTION),
    orderBy('createdAt', 'desc'),
    limit(100),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: CustomerInquiryRecord[] = snapshot.docs.map((snap) => {
        const d = snap.data() as Record<string, unknown>;
        return {
          id: snap.id,
          ticketCode: typeof d.ticketCode === 'string' ? d.ticketCode : snap.id.slice(0, 8).toUpperCase(),
          customerName: typeof d.customerName === 'string' ? d.customerName : '',
          mobileNumber: typeof d.mobileNumber === 'string' ? d.mobileNumber : '',
          customerEmail:
            typeof d.customerEmail === 'string' && d.customerEmail.trim()
              ? d.customerEmail
              : undefined,
          topic: parseTopic(d.topic),
          referenceCode:
            typeof d.referenceCode === 'string' && d.referenceCode.trim()
              ? d.referenceCode
              : undefined,
          question: typeof d.question === 'string' ? d.question : '',
          status: parseStatus(d.status),
          sellerReply:
            typeof d.sellerReply === 'string' && d.sellerReply.trim() ? d.sellerReply : undefined,
          repliedAt: d.repliedAt ? timestampToIso(d.repliedAt) : undefined,
          createdAt: timestampToIso(d.createdAt),
          updatedAt: timestampToIso(d.updatedAt),
        };
      });
      onInquiries(list);
    },
    (error) => {
      onError?.(error);
      try {
        handleFirestoreError(error, OperationType.LIST, INQUIRIES_COLLECTION);
      } catch {
        // Logged via handleFirestoreError
      }
    },
  );
}

/** Owner action: saves reply & status in BOTH /inquiries and /inquiry_tracking so customer sees the answer live. */
export async function replyToCloudInquiry(
  inquiry: CustomerInquiryRecord,
  patch: { status: InquiryStatus; sellerReply?: string },
): Promise<void> {
  if (!isOwnerCloudUser(firebaseAuth.currentUser)) {
    throw new Error('Connect owner Google account to reply to inquiries.');
  }
  const id = sanitizeId(inquiry.id);
  const replyClean = clampStr(patch.sellerReply, 1200);
  const updatePayload: Record<string, unknown> = {
    status: parseStatus(patch.status),
    updatedAt: serverTimestamp(),
  };
  if (replyClean) {
    updatePayload.sellerReply = replyClean;
    updatePayload.repliedAt = serverTimestamp();
  }

  try {
    await updateDoc(doc(firestoreDb, INQUIRIES_COLLECTION, id), updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${INQUIRIES_COLLECTION}/${id}`);
  }

  try {
    const mobileHash = await sha256Hex(normalizeMobileForHash(inquiry.mobileNumber));
    let createdTs: Timestamp;
    try {
      const parsed = new Date(inquiry.createdAt);
      createdTs = Number.isNaN(parsed.getTime()) ? Timestamp.now() : Timestamp.fromDate(parsed);
    } catch {
      createdTs = Timestamp.now();
    }
    const trackingPayload: Record<string, unknown> = {
      ticketCode: clampStr(inquiry.ticketCode, 24),
      mobileHash,
      topic: parseTopic(inquiry.topic),
      question: clampStr(inquiry.question, 1000),
      status: parseStatus(patch.status),
      createdAt: createdTs,
      updatedAt: serverTimestamp(),
    };
    if (inquiry.customerEmail && isValidEmail(inquiry.customerEmail)) {
      trackingPayload.emailHash = await sha256Hex(normalizeEmailForHash(inquiry.customerEmail));
    }
    if (inquiry.referenceCode?.trim()) {
      trackingPayload.referenceCode = clampStr(inquiry.referenceCode, 60);
    }
    if (replyClean) {
      trackingPayload.sellerReply = replyClean;
      trackingPayload.repliedAt = serverTimestamp();
    } else if (inquiry.sellerReply?.trim()) {
      trackingPayload.sellerReply = clampStr(inquiry.sellerReply, 1200);
      if (inquiry.repliedAt) {
        const repDate = new Date(inquiry.repliedAt);
        trackingPayload.repliedAt = Number.isNaN(repDate.getTime())
          ? Timestamp.now()
          : Timestamp.fromDate(repDate);
      }
    }
    await setDoc(doc(firestoreDb, INQUIRY_TRACKING_COLLECTION, id), trackingPayload);
  } catch {
    // Non-fatal
  }
}

export async function deleteCloudInquiry(inquiryId: string): Promise<void> {
  if (!isOwnerCloudUser(firebaseAuth.currentUser)) return;
  const id = sanitizeId(inquiryId);
  try {
    await deleteDoc(doc(firestoreDb, INQUIRIES_COLLECTION, id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${INQUIRIES_COLLECTION}/${id}`);
  }
  await deleteDoc(doc(firestoreDb, INQUIRY_TRACKING_COLLECTION, id)).catch(() => {});
}

export function buildInquiryReplyWhatsAppMessage(params: {
  ticketCode: string;
  topic: InquiryTopic;
  question: string;
  reply: string;
  businessName?: string;
}): string {
  const lines = [
    params.businessName?.trim() ? `${params.businessName.trim()} — Support Reply` : 'Store Support Reply',
    '',
    `Ticket ID: ${params.ticketCode}`,
    `Topic: ${INQUIRY_TOPIC_LABELS[params.topic] || params.topic}`,
    `Your Question: ${params.question}`,
    '',
    `Answer: ${params.reply}`,
    '',
    'You can also track your answers anytime under "Ask Seller → Track Answer" on our store.',
  ];
  return lines.join('\n');
}

export function buildCustomerInquiryWhatsAppMessage(params: {
  ticketCode?: string;
  topic: InquiryTopic;
  referenceCode?: string;
  customerName?: string;
  question: string;
}): string {
  const lines = [
    'CUSTOMER QUESTION',
    '',
    params.ticketCode ? `Ticket ID: ${params.ticketCode}` : '',
    params.customerName?.trim() ? `Name: ${params.customerName.trim()}` : '',
    `Topic: ${INQUIRY_TOPIC_LABELS[params.topic] || params.topic}`,
    params.referenceCode?.trim() ? `Ref (Order / Design): ${params.referenceCode.trim()}` : '',
    `Question: ${params.question.trim()}`,
  ];
  return lines.filter((l, idx, arr) => l !== '' || (idx > 0 && arr[idx - 1] !== '')).join('\n');
}
