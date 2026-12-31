import { signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Timestamp,
} from 'firebase/firestore';
import {
  firebaseAuth,
  firestoreDb,
  googleProvider,
  handleFirestoreError,
  OWNER_CLOUD_EMAIL,
  OperationType,
} from '../firebase';
import type {
  OrderPaymentMode,
  OrderPaymentStatus,
  OrderRecord,
  OrderStatus,
  PaymentMethodConfig,
  SellerSettings,
} from '../types/catalogue';

const STORE_CONFIG_PATH = 'store/public_config';
const ORDERS_COLLECTION = 'orders';
const ID_SAFE_REGEX = /^[a-zA-Z0-9_-]+$/;

function sanitizeId(raw: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  if (cleaned && ID_SAFE_REGEX.test(cleaned)) return cleaned;
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function clampStr(val: string | undefined, maxLen: number): string {
  return (val ?? '').trim().slice(0, maxLen);
}

function sanitizeCurrency(raw?: string): string {
  const up = (raw || 'INR').trim().toUpperCase().replace(/[^A-Z]/g, '');
  if (up.length >= 3 && up.length <= 6) return up;
  return 'INR';
}

function sanitizePaymentMethodsForCloud(list: PaymentMethodConfig[]): Record<string, unknown>[] {
  return list.slice(0, 20).map((m) => {
    const out: Record<string, unknown> = {
      id: sanitizeId(m.id),
      type: m.type === 'bank' ? 'bank' : 'upi',
      label: clampStr(m.label, 50),
      enabled: Boolean(m.enabled),
    };
    if (m.upiId?.trim()) out.upiId = clampStr(m.upiId, 80);
    if (m.accountHolder?.trim()) out.accountHolder = clampStr(m.accountHolder, 80);
    if (m.bankName?.trim()) out.bankName = clampStr(m.bankName, 80);
    if (m.accountNumber?.trim()) out.accountNumber = clampStr(m.accountNumber, 32);
    if (m.ifscCode?.trim()) out.ifscCode = clampStr(m.ifscCode, 16).toUpperCase();
    if (m.branch?.trim()) out.branch = clampStr(m.branch, 80);
    if (m.note?.trim()) out.note = clampStr(m.note, 140);
    return out;
  });
}

function timestampToIso(val: unknown): string {
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as Timestamp).toDate === 'function') {
    return (val as Timestamp).toDate().toISOString();
  }
  if (typeof val === 'string' && val.trim()) return val;
  return new Date().toISOString();
}

export function isOwnerCloudUser(user: User | null | undefined): boolean {
  if (!user) return false;
  return (
    Boolean(user.emailVerified) &&
    (user.email ?? '').trim().toLowerCase() === OWNER_CLOUD_EMAIL.toLowerCase()
  );
}

export async function signInOwnerCloud(): Promise<{ ok: boolean; error?: string; user?: User }> {
  try {
    const result = await signInWithPopup(firebaseAuth, googleProvider);
    if (!isOwnerCloudUser(result.user)) {
      const email = result.user.email || 'this account';
      await signOut(firebaseAuth);
      return {
        ok: false,
        error: `Only ${OWNER_CLOUD_EMAIL} is authorized as store owner (you selected ${email}).`,
      };
    }
    return { ok: true, user: result.user };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('popup-closed-by-user') || msg.includes('cancelled-popup-request')) {
      return { ok: false, error: 'Google sign-in popup was closed.' };
    }
    if (msg.includes('unauthorized-domain')) {
      return {
        ok: false,
        error:
          'Add this domain in Firebase Console → Authentication → Settings → Authorized domains, then try again.',
      };
    }
    return { ok: false, error: msg };
  }
}

export async function signOutOwnerCloud(): Promise<void> {
  await signOut(firebaseAuth);
}

export interface CloudPublicStoreConfig {
  businessName: string;
  whatsappNumber: string;
  currency: string;
  defaultShareMessage?: string;
  includeDesignNoInShare?: boolean;
  codEnabled: boolean;
  onlinePaymentEnabled: boolean;
  paymentMethods: PaymentMethodConfig[];
  customCategories?: string[];
}

/** Public read (no login required) so customer order links always get live payment & WhatsApp settings. */
export async function fetchPublicStoreConfig(): Promise<CloudPublicStoreConfig | null> {
  try {
    const snap = await getDoc(doc(firestoreDb, 'store', 'public_config'));
    if (!snap.exists()) return null;
    const data = snap.data() as Record<string, unknown>;
    const rawMethods = Array.isArray(data.paymentMethods) ? data.paymentMethods : [];
    const paymentMethods: PaymentMethodConfig[] = [];
    for (const item of rawMethods.slice(0, 20)) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const type = obj.type === 'bank' ? 'bank' : obj.type === 'upi' ? 'upi' : null;
      if (!type) continue;
      paymentMethods.push({
        id: typeof obj.id === 'string' && obj.id.trim() ? obj.id : sanitizeId('pm'),
        type,
        label: typeof obj.label === 'string' ? obj.label : '',
        enabled: typeof obj.enabled === 'boolean' ? obj.enabled : true,
        upiId: typeof obj.upiId === 'string' ? obj.upiId : undefined,
        accountHolder: typeof obj.accountHolder === 'string' ? obj.accountHolder : undefined,
        bankName: typeof obj.bankName === 'string' ? obj.bankName : undefined,
        accountNumber: typeof obj.accountNumber === 'string' ? obj.accountNumber : undefined,
        ifscCode: typeof obj.ifscCode === 'string' ? obj.ifscCode : undefined,
        branch: typeof obj.branch === 'string' ? obj.branch : undefined,
        note: typeof obj.note === 'string' ? obj.note : undefined,
      });
    }
    const rawCats = Array.isArray(data.customCategories) ? data.customCategories : [];
    const customCategories = rawCats
      .filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
      .slice(0, 40);
    return {
      businessName: typeof data.businessName === 'string' ? data.businessName : '',
      whatsappNumber: typeof data.whatsappNumber === 'string' ? data.whatsappNumber : '',
      currency: sanitizeCurrency(typeof data.currency === 'string' ? data.currency : 'INR'),
      defaultShareMessage:
        typeof data.defaultShareMessage === 'string' ? data.defaultShareMessage : undefined,
      includeDesignNoInShare:
        typeof data.includeDesignNoInShare === 'boolean' ? data.includeDesignNoInShare : true,
      codEnabled: typeof data.codEnabled === 'boolean' ? data.codEnabled : true,
      onlinePaymentEnabled:
        typeof data.onlinePaymentEnabled === 'boolean' ? data.onlinePaymentEnabled : true,
      paymentMethods,
      customCategories,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, STORE_CONFIG_PATH);
  }
}

/** Owner-only write: updates the live store config read by all customer order links (even old ones). */
export async function pushPublicStoreConfig(
  settings: SellerSettings,
  customCategories?: string[],
): Promise<void> {
  const user = firebaseAuth.currentUser;
  if (!isOwnerCloudUser(user) || !user) {
    throw new Error('Connect owner Google account to sync settings to cloud.');
  }

  const payload: Record<string, unknown> = {
    businessName: clampStr(settings.businessName, 80),
    whatsappNumber: settings.whatsappNumber.replace(/\D/g, '').slice(0, 20),
    currency: sanitizeCurrency(settings.currency),
    defaultShareMessage: clampStr(settings.defaultShareMessage, 280),
    includeDesignNoInShare: Boolean(settings.includeDesignNoInShare),
    codEnabled: settings.codEnabled !== false,
    onlinePaymentEnabled: settings.onlinePaymentEnabled !== false,
    paymentMethods: sanitizePaymentMethodsForCloud(settings.paymentMethods ?? []),
    updatedAt: serverTimestamp(),
    updatedBy: user.uid,
  };
  if (Array.isArray(customCategories)) {
    payload.customCategories = customCategories
      .map((c) => c.trim().slice(0, 50))
      .filter(Boolean)
      .slice(0, 40);
  }

  try {
    await setDoc(doc(firestoreDb, 'store', 'public_config'), payload, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, STORE_CONFIG_PATH);
  }
}

export interface SubmitCloudOrderInput {
  id?: string;
  variantId?: string;
  mainDesignId?: string;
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
  whatsappNumber?: string;
  deliveryAddress: string;
  houseFlatNumber?: string;
  areaLocality?: string;
  city: string;
  state: string;
  pinCode: string;
  sellerWhatsappNumber?: string;
  paymentMode: OrderPaymentMode;
  paymentMethodType?: 'upi' | 'bank';
  paymentMethodLabel?: string;
  transactionId?: string;
  payerName?: string;
  paidAmount?: number;
  paymentDate?: string;
  messageText: string;
}

/** Public create-only write so any customer's order lands immediately in Admin's Cloud Order History. */
export async function submitCloudOrder(input: SubmitCloudOrderInput): Promise<string> {
  const orderId = sanitizeId(input.id || `ord-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  const paymentMode: OrderPaymentMode = input.paymentMode === 'online' ? 'online' : 'cod';
  const paymentStatus: OrderPaymentStatus =
    paymentMode === 'online' ? 'awaiting_verification' : 'cod_pending';

  const pinClean = input.pinCode.replace(/\D/g, '').slice(0, 6);
  const mobileClean = clampStr(input.mobileNumber, 20);

  const payload: Record<string, unknown> = {
    designNumber: clampStr(input.designNumber || input.shareCode || 'N/A', 80),
    productName: clampStr(input.productName || input.designNumber || 'Garment', 160),
    color: clampStr(input.color || 'Standard', 80),
    size: clampStr(input.size || 'Free Size', 40),
    quantity: Math.max(1, Math.min(999, Math.floor(Number(input.quantity) || 1))),
    unitPrice: Math.max(0, Math.min(10000000, Number(input.unitPrice) || 0)),
    totalAmount: Math.max(0, Math.min(100000000, Number(input.totalAmount) || 0)),
    currency: sanitizeCurrency(input.currency),
    customerName: clampStr(input.customerName, 120),
    mobileNumber: mobileClean,
    deliveryAddress: clampStr(input.deliveryAddress, 400),
    city: clampStr(input.city, 100),
    state: clampStr(input.state, 100),
    pinCode: pinClean,
    paymentMode,
    paymentStatus,
    messageText: clampStr(input.messageText, 2500),
    status: 'pending_confirmation',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (input.variantId?.trim()) payload.variantId = clampStr(input.variantId, 128);
  if (input.mainDesignId?.trim()) payload.mainDesignId = clampStr(input.mainDesignId, 128);
  if (input.shareCode?.trim()) payload.shareCode = clampStr(input.shareCode, 40);
  if (input.whatsappNumber?.trim()) payload.whatsappNumber = clampStr(input.whatsappNumber, 20);
  if (input.houseFlatNumber?.trim()) payload.houseFlatNumber = clampStr(input.houseFlatNumber, 120);
  if (input.areaLocality?.trim()) payload.areaLocality = clampStr(input.areaLocality, 160);
  if (input.sellerWhatsappNumber?.trim()) {
    payload.sellerWhatsappNumber = clampStr(input.sellerWhatsappNumber, 20);
  }
  if (paymentMode === 'online') {
    if (input.paymentMethodType === 'upi' || input.paymentMethodType === 'bank') {
      payload.paymentMethodType = input.paymentMethodType;
    }
    if (input.paymentMethodLabel?.trim()) {
      payload.paymentMethodLabel = clampStr(input.paymentMethodLabel, 80);
    }
    if (input.transactionId?.trim()) {
      payload.transactionId = clampStr(input.transactionId, 100);
    }
    if (input.payerName?.trim()) {
      payload.payerName = clampStr(input.payerName, 120);
    }
    if (input.paidAmount && Number.isFinite(input.paidAmount) && input.paidAmount > 0) {
      payload.paidAmount = Math.min(100000000, Number(input.paidAmount));
    }
    if (input.paymentDate?.trim()) {
      payload.paymentDate = clampStr(input.paymentDate, 20);
    }
  }

  try {
    await setDoc(doc(firestoreDb, ORDERS_COLLECTION, orderId), payload);
    return orderId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${ORDERS_COLLECTION}/${orderId}`);
  }
}

export function subscribeCloudOrders(
  onOrders: (orders: OrderRecord[]) => void,
  onError?: (err: unknown) => void,
): () => void {
  if (!isOwnerCloudUser(firebaseAuth.currentUser)) {
    return () => {};
  }
  const q = query(
    collection(firestoreDb, ORDERS_COLLECTION),
    orderBy('createdAt', 'desc'),
    limit(100),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: OrderRecord[] = snapshot.docs.map((snap) => {
        const d = snap.data() as Record<string, unknown>;
        return {
          id: snap.id,
          variantId: typeof d.variantId === 'string' ? d.variantId : '',
          mainDesignId: typeof d.mainDesignId === 'string' ? d.mainDesignId : '',
          designNumber: typeof d.designNumber === 'string' ? d.designNumber : '',
          shareCode: typeof d.shareCode === 'string' ? d.shareCode : undefined,
          productName: typeof d.productName === 'string' ? d.productName : '',
          color: typeof d.color === 'string' ? d.color : '',
          size: typeof d.size === 'string' ? d.size : '',
          quantity: typeof d.quantity === 'number' ? d.quantity : 1,
          unitPrice: typeof d.unitPrice === 'number' ? d.unitPrice : 0,
          totalAmount: typeof d.totalAmount === 'number' ? d.totalAmount : 0,
          customerName: typeof d.customerName === 'string' ? d.customerName : '',
          mobileNumber: typeof d.mobileNumber === 'string' ? d.mobileNumber : '',
          whatsappNumber:
            typeof d.whatsappNumber === 'string'
              ? d.whatsappNumber
              : typeof d.mobileNumber === 'string'
                ? d.mobileNumber
                : '',
          deliveryAddress: typeof d.deliveryAddress === 'string' ? d.deliveryAddress : '',
          houseFlatNumber: typeof d.houseFlatNumber === 'string' ? d.houseFlatNumber : '',
          areaLocality: typeof d.areaLocality === 'string' ? d.areaLocality : '',
          city: typeof d.city === 'string' ? d.city : '',
          state: typeof d.state === 'string' ? d.state : '',
          pinCode: typeof d.pinCode === 'string' ? d.pinCode : '',
          sellerWhatsappNumber:
            typeof d.sellerWhatsappNumber === 'string' ? d.sellerWhatsappNumber : '',
          paymentMode: d.paymentMode === 'online' ? 'online' : 'cod',
          paymentMethodType:
            d.paymentMethodType === 'bank'
              ? 'bank'
              : d.paymentMethodType === 'upi'
                ? 'upi'
                : undefined,
          paymentMethodLabel:
            typeof d.paymentMethodLabel === 'string' ? d.paymentMethodLabel : undefined,
          transactionId: typeof d.transactionId === 'string' ? d.transactionId : undefined,
          payerName: typeof d.payerName === 'string' ? d.payerName : undefined,
          paidAmount: typeof d.paidAmount === 'number' ? d.paidAmount : undefined,
          paymentDate: typeof d.paymentDate === 'string' ? d.paymentDate : undefined,
          paymentStatus:
            d.paymentStatus === 'verified'
              ? 'verified'
              : d.paymentStatus === 'awaiting_verification'
                ? 'awaiting_verification'
                : 'cod_pending',
          messageText: typeof d.messageText === 'string' ? d.messageText : '',
          status:
            d.status === 'confirmed'
              ? 'confirmed'
              : d.status === 'cancelled'
                ? 'cancelled'
                : 'pending_confirmation',
          createdAt: timestampToIso(d.createdAt),
          updatedAt: timestampToIso(d.updatedAt),
        };
      });
      onOrders(list);
    },
    (error) => {
      onError?.(error);
      try {
        handleFirestoreError(error, OperationType.LIST, ORDERS_COLLECTION);
      } catch {
        // Logged via handleFirestoreError; avoid unhandled snapshot crash
      }
    },
  );
}

export async function updateCloudOrderStatus(
  orderId: string,
  patch: { status?: OrderStatus; paymentStatus?: OrderPaymentStatus },
): Promise<void> {
  if (!isOwnerCloudUser(firebaseAuth.currentUser)) return;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.status) payload.status = patch.status;
  if (patch.paymentStatus) payload.paymentStatus = patch.paymentStatus;
  try {
    await updateDoc(doc(firestoreDb, ORDERS_COLLECTION, orderId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${ORDERS_COLLECTION}/${orderId}`);
  }
}

export async function deleteCloudOrder(orderId: string): Promise<void> {
  if (!isOwnerCloudUser(firebaseAuth.currentUser)) return;
  try {
    await deleteDoc(doc(firestoreDb, ORDERS_COLLECTION, orderId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${ORDERS_COLLECTION}/${orderId}`);
  }
}
