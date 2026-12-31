import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  ImagePlus,
  MessageCircle,
  Minus,
  Pencil,
  Plus,
  ShoppingBag,
} from 'lucide-react';
import { db, getSellerSettings, saveOrderRecord } from '../db/catalogueDb';
import type { DesignPhoto, OrderPaymentMode, SellerSettings } from '../types/catalogue';
import {
  formatCurrencyPrice,
  getOriginalPhotoBlob,
  getPhotoBlob,
  getShareReadyPhotoFile,
} from '../utils/imageUtils';
import {
  copyTextSafe,
  shareFullPhotoNative,
  type PublicOrderLinkPayload,
} from '../utils/shareUtils';
import {
  fetchPublicStoreConfig,
  submitCloudOrder,
  type CloudPublicStoreConfig,
} from '../utils/cloudSync';
import { fetchCloudPhotoForOrderLink } from '../utils/catalogueCloudSync';
import { fetchDesignPhotoBlob, isSafeCloudinaryUrl } from '../utils/cloudinary';
import { generateOrderCode, isValidEmail } from '../utils/orderTracking';
import {
  buildOrderWhatsAppMessage,
  buildWhatsAppOrderUrl,
  digitsOnly,
  isValidMobileNumber,
  isValidPinCode,
  openExternalLinkSafe,
} from '../utils/whatsapp';
import { BlobImage } from './BlobImage';
import { ColorDot } from './ColorDot';
import { PaymentSelectionSection } from './PaymentSelectionSection';
import { SIZE_PRESETS } from './ProductDetailsSection';

interface PublicOrderPageProps {
  payload: PublicOrderLinkPayload;
  onExitToApp?: () => void;
  canExitToApp?: boolean;
}

export const PublicOrderPage: React.FC<PublicOrderPageProps> = ({
  payload,
  onExitToApp,
  canExitToApp = false,
}) => {
  const [selectedColorIdx, setSelectedColorIdx] = useState(0);
  const [selectedSize, setSelectedSize] = useState(payload.s[0] || 'Free Size');
  const [quantity, setQuantity] = useState(1);

  // Customer fields (kept strictly in local state — never written to URL)
  const [customerName, setCustomerName] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [sameAsMobile, setSameAsMobile] = useState(true);
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [orderCode] = useState(() => generateOrderCode());
  const [houseFlatNumber, setHouseFlatNumber] = useState('');
  const [areaLocality, setAreaLocality] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [pinCode, setPinCode] = useState('');

  // Optional local/cloud photo resolution (works on seller device AND any external customer phone)
  const [localPhoto, setLocalPhoto] = useState<DesignPhoto | null>(null);
  const [photoLoading, setPhotoLoading] = useState(true);
  const [matchedVariantIds, setMatchedVariantIds] = useState<{
    variantId: string;
    mainDesignId: string;
  } | null>(null);
  const [attachedPhotoFile, setAttachedPhotoFile] = useState<File | null>(null);
  const [attachedPreviewUrl, setAttachedPreviewUrl] = useState<string | null>(null);
  const [localSettings, setLocalSettings] = useState<SellerSettings | null>(null);
  const [cloudConfig, setCloudConfig] = useState<CloudPublicStoreConfig | null>(null);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submittedMessage, setSubmittedMessage] = useState<string | null>(null);
  const [submittedMode, setSubmittedMode] = useState<'app' | 'whatsapp'>('app');
  const [submittedCloudSynced, setSubmittedCloudSynced] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submittingMode, setSubmittingMode] = useState<'app' | 'whatsapp' | null>(null);
  const [copied, setCopied] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [sharingPhoto, setSharingPhoto] = useState(false);

  // Payment selection & transaction details (never written into public URL)
  const [paymentMode, setPaymentMode] = useState<OrderPaymentMode>(
    payload.cod === false ? 'online' : 'cod',
  );
  const [selectedMethodId, setSelectedMethodId] = useState('');
  const [transactionId, setTransactionId] = useState('');
  const [payerName, setPayerName] = useState('');
  const [paidAmount, setPaidAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().slice(0, 10));

  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const activeColor = payload.c[selectedColorIdx] ?? {
    n: 'Standard',
    h: '#1D2B4F',
    pn: payload.pn,
    dn: payload.dn,
    p: payload.p,
    vid: payload.vid,
  };

  // Load local business settings and live cloud store config (so old links reflect updated UPI/Bank/WhatsApp)
  useEffect(() => {
    void getSellerSettings()
      .then(setLocalSettings)
      .catch(() => {
        // External browser without IndexedDB data
      });
    let cancelled = false;
    void fetchPublicStoreConfig()
      .then((cfg) => {
        if (!cancelled && cfg) setCloudConfig(cfg);
      })
      .catch(() => {
        // Offline or cloud config not published yet — fall back to link/local settings
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Attempt to load full original product photo from local IndexedDB when same device opens the link
  useEffect(() => {
    let cancelled = false;
    const directVid = activeColor.vid || payload.vid;
    const targetPn = (activeColor.pn || payload.pn || '').trim().toLowerCase().replace(/^f-/, '');
    if (!directVid && !targetPn) {
      setLocalPhoto(null);
      setMatchedVariantIds(null);
      return;
    }
    void (async () => {
      try {
        if (!db.isOpen()) await db.open();
        let resolvedVid = directVid;
        let resolvedMainId = '';

        setPhotoLoading(true);
        if (!resolvedVid && targetPn) {
          const allVars = await db.variants.toArray();
          const match = allVars.find((v) => {
            const sc = (v.shareCode || '').trim().toLowerCase().replace(/^f-/, '');
            const dn = (v.designNumber || '').trim().toLowerCase().replace(/^f-/, '');
            return sc === targetPn || dn === targetPn;
          });
          if (match) {
            resolvedVid = match.id;
            resolvedMainId = match.mainDesignId;
          }
        } else if (resolvedVid) {
          const match = await db.variants.get(resolvedVid);
          if (match) resolvedMainId = match.mainDesignId;
        }

        if (resolvedVid) {
          const photos = await db.photos.where('variantId').equals(resolvedVid).sortBy('sortOrder');
          if (photos[0]) {
            if (!cancelled) {
              setLocalPhoto(photos[0]);
              setMatchedVariantIds({ variantId: resolvedVid, mainDesignId: resolvedMainId });
              setPhotoLoading(false);
            }
            return;
          }
        }

        // Always fetch live product photo from Firestore for external customer phones
        const cloudRes = await fetchCloudPhotoForOrderLink(
          resolvedVid || undefined,
          activeColor.pn || payload.pn,
        );
        if (!cancelled && cloudRes.photo) {
          setLocalPhoto(cloudRes.photo);
          setMatchedVariantIds({
            variantId: cloudRes.variantId || resolvedVid || '',
            mainDesignId: cloudRes.mainDesignId || resolvedMainId || '',
          });
        } else if (!cancelled) {
          setLocalPhoto(null);
          setMatchedVariantIds(
            resolvedVid ? { variantId: resolvedVid, mainDesignId: resolvedMainId } : null,
          );
        }
      } catch {
        // Still attempt live cloud photo even if IndexedDB is unavailable/empty
        const cloudRes = await fetchCloudPhotoForOrderLink(
          activeColor.vid || payload.vid,
          activeColor.pn || payload.pn,
        );
        if (!cancelled) {
          if (cloudRes.photo) {
            setLocalPhoto(cloudRes.photo);
            setMatchedVariantIds({
              variantId: cloudRes.variantId || activeColor.vid || payload.vid || '',
              mainDesignId: cloudRes.mainDesignId || '',
            });
          } else {
            setLocalPhoto(null);
            setMatchedVariantIds(null);
          }
        }
      } finally {
        if (!cancelled) setPhotoLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeColor.vid, payload.vid, activeColor.pn, payload.pn]);

  useEffect(() => {
    return () => {
      if (attachedPreviewUrl) URL.revokeObjectURL(attachedPreviewUrl);
    };
  }, [attachedPreviewUrl]);

  const localDisplayBlob = useMemo(() => {
    if (!localPhoto) return null;
    const orig = getOriginalPhotoBlob(localPhoto);
    return orig?.blob ?? getPhotoBlob(localPhoto);
  }, [localPhoto]);

  const localDisplayUrl = isSafeCloudinaryUrl(localPhoto?.imageUrl) ? localPhoto.imageUrl : undefined;

  const sizeOptions = payload.s.length > 0 ? payload.s : [...SIZE_PRESETS];
  const currency = cloudConfig?.currency || payload.cu || localSettings?.currency || 'INR';
  const unitPrice = activeColor.p ?? payload.p ?? 0;
  const safeQty = Math.max(1, Number.isFinite(quantity) ? Math.floor(quantity) : 1);
  const totalAmount = unitPrice > 0 ? unitPrice * safeQty : 0;
  const sellerWa = (cloudConfig?.whatsappNumber || payload.wa || localSettings?.whatsappNumber || '').trim();
  const businessName = (cloudConfig?.businessName || payload.bn || localSettings?.businessName || 'Garment Store').trim();
  const effectiveWa = sameAsMobile ? mobileNumber.trim() : whatsappNumber.trim();
  const displayPrintNumber = activeColor.pn || payload.pn;
  const displayDesignNumber = activeColor.dn || payload.dn;

  const codEnabled = cloudConfig
    ? cloudConfig.codEnabled
    : payload.cod !== false && (localSettings ? localSettings.codEnabled !== false || payload.cod === true : true);
  const onlinePaymentEnabled = cloudConfig
    ? cloudConfig.onlinePaymentEnabled
    : payload.on !== false && (localSettings ? localSettings.onlinePaymentEnabled !== false || payload.on === true : true);
  const resolvedPaymentMethods = useMemo(() => {
    if (cloudConfig !== null) {
      return cloudConfig.paymentMethods.filter((m) => m.enabled);
    }
    if (payload.pm && payload.pm.length > 0) return payload.pm;
    if (localSettings?.paymentMethods && localSettings.paymentMethods.length > 0) {
      return localSettings.paymentMethods.filter((m) => m.enabled);
    }
    return [];
  }, [cloudConfig, payload.pm, localSettings?.paymentMethods]);
  const activePaymentMethod =
    resolvedPaymentMethods.find((m) => m.id === selectedMethodId) ?? resolvedPaymentMethods[0] ?? null;
  const effectivePaymentMode: OrderPaymentMode =
    !codEnabled && onlinePaymentEnabled
      ? 'online'
      : !onlinePaymentEnabled && codEnabled
        ? 'cod'
        : paymentMode;
  const parsedPaidAmount = Number(paidAmount);
  const safePaidAmount =
    Number.isFinite(parsedPaidAmount) && parsedPaidAmount > 0 ? parsedPaidAmount : undefined;

  const orderMessage = useMemo(
    () =>
      buildOrderWhatsAppMessage({
        orderCode,
        customerName,
        mobileNumber,
        whatsappNumber: effectiveWa,
        customerEmail: customerEmail.trim() || undefined,
        houseFlatNumber,
        areaLocality,
        deliveryAddress,
        city,
        state: stateName,
        pinCode,
        printNumber: displayPrintNumber,
        designNumber: displayDesignNumber,
        productName: payload.n,
        color: activeColor.n,
        size: selectedSize,
        quantity: safeQty,
        unitPrice,
        totalAmount,
        currency,
        paymentMode: effectivePaymentMode,
        paymentMethodType: effectivePaymentMode === 'online' ? activePaymentMethod?.type : undefined,
        paymentMethodLabel:
          effectivePaymentMode === 'online'
            ? activePaymentMethod?.label ||
              (activePaymentMethod?.type === 'bank' ? activePaymentMethod.bankName : 'UPI')
            : undefined,
        transactionId: effectivePaymentMode === 'online' ? transactionId.trim() : undefined,
        payerName: effectivePaymentMode === 'online' ? payerName.trim() : undefined,
        paidAmount: effectivePaymentMode === 'online' ? safePaidAmount : undefined,
        paymentDate: effectivePaymentMode === 'online' ? paymentDate : undefined,
      }),
    [
      orderCode,
      customerName,
      mobileNumber,
      effectiveWa,
      customerEmail,
      houseFlatNumber,
      areaLocality,
      deliveryAddress,
      city,
      stateName,
      pinCode,
      displayPrintNumber,
      displayDesignNumber,
      payload.n,
      activeColor.n,
      selectedSize,
      safeQty,
      unitPrice,
      totalAmount,
      currency,
      effectivePaymentMode,
      activePaymentMethod?.type,
      activePaymentMethod?.label,
      activePaymentMethod?.bankName,
      transactionId,
      payerName,
      safePaidAmount,
      paymentDate,
    ],
  );

  const showNotice = (msg: string) => {
    setStatusNotice(msg);
    window.setTimeout(() => setStatusNotice((prev) => (prev === msg ? null : prev)), 3500);
  };

  const clearError = (field: string) => {
    if (errors[field]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const validate = (): boolean => {
    const next: Record<string, string> = {};
    if (!customerName.trim()) next.customerName = 'Customer name is required.';
    if (!mobileNumber.trim()) {
      next.mobileNumber = 'Mobile number is required.';
    } else if (!isValidMobileNumber(mobileNumber)) {
      next.mobileNumber = 'Enter a valid 10-digit mobile number.';
    }
    if (!sameAsMobile && whatsappNumber.trim() && !isValidMobileNumber(whatsappNumber)) {
      next.whatsappNumber = 'Enter a valid 10-digit WhatsApp number.';
    }
    if (customerEmail.trim() && !isValidEmail(customerEmail)) {
      next.customerEmail = 'Enter a valid email address.';
    }
    if (!deliveryAddress.trim()) {
      next.deliveryAddress = 'Full delivery address is required.';
    }
    if (!city.trim()) next.city = 'City is required.';
    if (!stateName.trim()) next.state = 'State is required.';
    if (!pinCode.trim()) {
      next.pinCode = 'PIN code is required.';
    } else if (!isValidPinCode(pinCode)) {
      next.pinCode = 'Enter a valid 6-digit PIN code.';
    }
    if (effectivePaymentMode === 'online') {
      const cleanUtr = transactionId.trim();
      if (!cleanUtr) {
        next.transactionId = 'UTR / Transaction ID is required for online payment.';
      } else if (cleanUtr.length < 6) {
        next.transactionId = 'Enter a valid UTR / Transaction ID (minimum 6 characters).';
      }
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleAttachPhoto = (file: File | undefined) => {
    if (!file || !file.type.startsWith('image/')) return;
    if (attachedPreviewUrl) URL.revokeObjectURL(attachedPreviewUrl);
    setAttachedPhotoFile(file);
    setAttachedPreviewUrl(URL.createObjectURL(file));
    showNotice('Product photo attached at original quality.');
  };

  const getOrderPhotoFile = async (): Promise<File | null> => {
    if (attachedPhotoFile) return attachedPhotoFile;
    if (localPhoto) {
      let prepared = await getShareReadyPhotoFile(
        localPhoto,
        displayPrintNumber,
        `${displayPrintNumber}_${activeColor.n}`,
        true,
      );
      if (!prepared && !localPhoto.blob && localPhoto.imageUrl) {
        const remoteBlob = await fetchDesignPhotoBlob(localPhoto);
        if (remoteBlob) {
          prepared = await getShareReadyPhotoFile(
            { ...localPhoto, blob: remoteBlob },
            displayPrintNumber,
            `${displayPrintNumber}_${activeColor.n}`,
            true,
          );
        }
      }
      return prepared?.file ?? null;
    }
    return null;
  };

  const handleSharePhotoToWhatsApp = async (messageText: string) => {
    setSharingPhoto(true);
    try {
      const file = await getOrderPhotoFile();
      if (!file) {
        openExternalLinkSafe(buildWhatsAppOrderUrl(sellerWa, messageText));
        return;
      }
      void copyTextSafe(messageText);
      const res = await shareFullPhotoNative({
        file,
        title: `Order ${displayPrintNumber}`,
        text: messageText,
      });
      if (res === 'shared') {
        showNotice('Choose WhatsApp and press Send to deliver photo + order.');
      } else if (res === 'unsupported' || res === 'shared_text' || res === 'failed') {
        openExternalLinkSafe(buildWhatsAppOrderUrl(sellerWa, messageText));
        showNotice('Opened WhatsApp text order. Attach the full product photo in chat.');
      }
    } finally {
      setSharingPhoto(false);
    }
  };

  const submitOrder = async (mode: 'app' | 'whatsapp') => {
    if (submitting) return;
    if (!validate()) {
      showNotice('Please complete all required details correctly.');
      return;
    }

    setSubmitting(true);
    setSubmittingMode(mode);
    try {
      const paymentMethodLabel =
        effectivePaymentMode === 'online'
          ? activePaymentMethod?.label ||
            (activePaymentMethod?.type === 'bank' ? activePaymentMethod.bankName : 'UPI')
          : undefined;
      const cleanTxnId =
        effectivePaymentMode === 'online' ? transactionId.trim() || undefined : undefined;
      const cleanPayerName =
        effectivePaymentMode === 'online' ? payerName.trim() || undefined : undefined;
      const cleanPayDate =
        effectivePaymentMode === 'online' ? paymentDate || undefined : undefined;
      const resolvedVid = activeColor.vid || payload.vid || matchedVariantIds?.variantId || '';

      // Save locally on seller's device if this variant exists locally
      let savedLocalId: string | undefined;
      try {
        if (resolvedVid) {
          const saved = await saveOrderRecord({
            orderCode,
            variantId: resolvedVid,
            mainDesignId: matchedVariantIds?.mainDesignId || '',
            designNumber: displayDesignNumber || displayPrintNumber,
            shareCode: displayPrintNumber,
            productName: payload.n,
            color: activeColor.n,
            size: selectedSize,
            quantity: safeQty,
            unitPrice,
            totalAmount,
            currency,
            customerName: customerName.trim(),
            mobileNumber: mobileNumber.trim(),
            whatsappNumber: effectiveWa || mobileNumber.trim(),
            customerEmail: customerEmail.trim().toLowerCase() || undefined,
            deliveryAddress: deliveryAddress.trim(),
            houseFlatNumber: houseFlatNumber.trim(),
            areaLocality: areaLocality.trim(),
            city: city.trim(),
            state: stateName.trim(),
            pinCode: digitsOnly(pinCode),
            sellerWhatsappNumber: sellerWa,
            paymentMode: effectivePaymentMode,
            paymentMethodType:
              effectivePaymentMode === 'online' ? activePaymentMethod?.type : undefined,
            paymentMethodLabel,
            transactionId: cleanTxnId,
            payerName: cleanPayerName,
            paidAmount: effectivePaymentMode === 'online' ? safePaidAmount : undefined,
            paymentDate: cleanPayDate,
            paymentStatus:
              effectivePaymentMode === 'online' ? 'awaiting_verification' : 'cod_pending',
            messageText: orderMessage,
          });
          savedLocalId = saved.id;
        }
      } catch {
        // Public customer browsers without local IndexedDB variant still submit to cloud & WhatsApp
      }

      // Sync customer order to Admin's live Cloud Order History + Tracking
      let syncedToCloud = false;
      try {
        const cloudTask = submitCloudOrder({
          id: savedLocalId,
          orderCode,
          variantId: resolvedVid || undefined,
          mainDesignId: matchedVariantIds?.mainDesignId || undefined,
          designNumber: displayDesignNumber || displayPrintNumber,
          shareCode: displayPrintNumber,
          productName: payload.n,
          color: activeColor.n,
          size: selectedSize,
          quantity: safeQty,
          unitPrice,
          totalAmount,
          currency,
          customerName: customerName.trim(),
          mobileNumber: mobileNumber.trim(),
          whatsappNumber: effectiveWa || mobileNumber.trim(),
          customerEmail: customerEmail.trim().toLowerCase() || undefined,
          deliveryAddress: deliveryAddress.trim(),
          houseFlatNumber: houseFlatNumber.trim(),
          areaLocality: areaLocality.trim(),
          city: city.trim(),
          state: stateName.trim(),
          pinCode: digitsOnly(pinCode),
          sellerWhatsappNumber: sellerWa,
          paymentMode: effectivePaymentMode,
          paymentMethodType:
            effectivePaymentMode === 'online' ? activePaymentMethod?.type : undefined,
          paymentMethodLabel,
          transactionId: cleanTxnId,
          payerName: cleanPayerName,
          paidAmount: effectivePaymentMode === 'online' ? safePaidAmount : undefined,
          paymentDate: cleanPayDate,
          messageText: orderMessage,
        })
          .then(() => {
            syncedToCloud = true;
          })
          .catch(() => {
            // Offline or unreachable
          });
        const timeoutMs = mode === 'app' ? 6000 : 2500;
        await Promise.race([
          cloudTask,
          new Promise<void>((resolve) => window.setTimeout(resolve, timeoutMs)),
        ]);
      } catch {
        // Non-blocking fallback
      }

      setSubmittedMode(mode);
      setSubmittedCloudSynced(syncedToCloud);
      setSubmittedMessage(orderMessage);

      if (mode === 'whatsapp') {
        if (syncedToCloud) {
          showNotice('Order sent to Seller Order History. Press Send in WhatsApp to confirm.');
        }
        const hasPhoto = Boolean(attachedPhotoFile || localPhoto);
        if (hasPhoto) {
          await handleSharePhotoToWhatsApp(orderMessage);
        } else {
          openExternalLinkSafe(buildWhatsAppOrderUrl(sellerWa, orderMessage));
        }
      } else {
        showNotice(
          syncedToCloud
            ? `Order ${orderCode} placed in app! Awaiting seller confirmation.`
            : 'Could not reach online server — please check internet or send on WhatsApp.',
        );
      }
    } finally {
      setSubmitting(false);
      setSubmittingMode(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitOrder('app');
  };

  const handleCopyMessage = async () => {
    const ok = await copyTextSafe(submittedMessage ?? orderMessage);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
      showNotice('Order message copied.');
    }
  };

  const whatsappUrl = buildWhatsAppOrderUrl(sellerWa, submittedMessage ?? orderMessage);
  const hasAnyPhoto = Boolean(attachedPreviewUrl || localDisplayBlob || localDisplayUrl);

  return (
    <div className="min-h-dvh bg-[#F4F5F8] text-[#14161A] pb-28">
      {/* Header */}
      <header className="sticky top-0 z-30 h-14 bg-white border-b border-[#E4E5EB] px-3 sm:px-5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {canExitToApp && onExitToApp ? (
            <button
              type="button"
              onClick={onExitToApp}
              className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-[#F1F2F6] shrink-0"
              aria-label="Back to Catalogue"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
          ) : null}
          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-bold text-[#14161A] truncate">
              {businessName}
            </h1>
            <p className="text-[10px] font-medium text-[#7F8594] leading-none">
              Direct App &amp; WhatsApp Order Form
            </p>
          </div>
        </div>
        <span className="font-mono text-xs font-bold text-[#1D2B4F] bg-[#EEF2FF] px-2.5 py-1 rounded-lg tabular-nums shrink-0">
          {displayPrintNumber}
        </span>
      </header>

      <main className="mx-auto max-w-xl px-2.5 py-3.5 space-y-3">
        {/* Full Product Photograph Section */}
        <section className="rounded-2xl bg-white border border-[#E4E5EB] overflow-hidden">
          {attachedPreviewUrl ? (
            <div className="bg-[#F1F2F6] flex items-center justify-center">
              <img
                src={attachedPreviewUrl}
                alt={payload.n}
                className="w-full max-h-[480px] object-contain"
              />
            </div>
          ) : localDisplayBlob || localDisplayUrl ? (
            <div className="bg-[#F1F2F6] flex items-center justify-center">
              <BlobImage
                blob={localDisplayBlob}
                src={localDisplayUrl}
                maxWidth={1200}
                alt={payload.n}
                colorHex={activeColor.h}
                className="w-full flex items-center justify-center"
                imgClassName="w-full max-h-[480px] object-contain"
              />
            </div>
          ) : photoLoading ? (
            <div className="p-8 text-center space-y-2.5 bg-[#F8F9FC]">
              <div className="mx-auto h-36 w-28 rounded-xl bg-[#E9EBF2] animate-pulse" />
              <p className="text-xs font-medium text-[#7F8594]">Loading product photo...</p>
            </div>
          ) : (
            <div className="p-6 text-center space-y-3 bg-gradient-to-b from-[#F8F9FC] to-white">
              <div
                className="mx-auto h-16 w-16 rounded-2xl border border-black/10 shadow-xs"
                style={{ backgroundColor: activeColor.h || '#1D2B4F' }}
              />
              <div>
                <p className="font-mono text-sm font-bold text-[#1D2B4F]">
                  Print No: {displayPrintNumber}
                </p>
                <p className="mt-1 text-xs text-[#555963] max-w-xs mx-auto">
                  Refer to the full original product photo shared on WhatsApp / Social Media. You
                  can also attach that photo below to forward it back with your order.
                </p>
              </div>
              <button
                type="button"
                onClick={() => photoInputRef.current?.click()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#D4D7DF] bg-white px-3.5 text-xs font-semibold text-[#1D2B4F] hover:bg-[#F3F4F8]"
              >
                <ImagePlus className="h-4 w-4" />
                <span>Attach Product Photo (Optional)</span>
              </button>
              <input
                ref={photoInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => {
                  handleAttachPhoto(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </div>
          )}

          <div className="p-4 space-y-1.5 border-t border-[#EFEFF4]">
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-base sm:text-lg font-bold text-[#14161A] leading-snug">
                {payload.n}
              </h2>
              {unitPrice > 0 ? (
                <span className="text-xl font-bold text-[#14161A] tabular-nums shrink-0">
                  {formatCurrencyPrice(unitPrice, currency)}
                </span>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#555963]">
              <span className="font-mono font-semibold text-[#1D2B4F]">
                Print No: {displayPrintNumber}
              </span>
              {displayDesignNumber ? (
                <span>Design No: {displayDesignNumber}</span>
              ) : null}
              <span className="inline-flex items-center gap-1">
                <ColorDot hex={activeColor.h} size="sm" />
                {activeColor.n}
              </span>
            </div>
            {payload.d ? (
              <p className="pt-1 text-xs leading-relaxed text-[#555963]">{payload.d}</p>
            ) : null}
          </div>
        </section>

        {submittedMessage ? (
          /* Post-Submit Honest Awaiting Confirmation View */
          <section className="rounded-2xl bg-white border border-[#E4E5EB] p-5 space-y-4">
            <div className="flex items-start gap-3">
              <CheckCircle2
                className={`h-6 w-6 shrink-0 mt-0.5 ${
                  submittedMode === 'app' && submittedCloudSynced
                    ? 'text-[#059669]'
                    : 'text-[#D97706]'
                }`}
              />
              <div className="min-w-0">
                <h3 className="text-base font-bold text-[#14161A]">
                  {submittedMode === 'app'
                    ? submittedCloudSynced
                      ? 'Order Placed in App — Pending Confirmation'
                      : 'Could Not Reach Online Server'
                    : 'Ready to Send — Awaiting Confirmation'}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[#555963]">
                  {submittedMode === 'app' ? (
                    submittedCloudSynced ? (
                      <>
                        Your order has been sent directly to the store without WhatsApp. It stays{' '}
                        <strong>Pending Confirmation</strong> until the seller reviews and accepts
                        it.
                      </>
                    ) : (
                      <>
                        Please check your internet connection and tap <strong>Edit Details</strong>{' '}
                        to retry, or send your order on WhatsApp below.
                      </>
                    )
                  ) : (
                    <>
                      Your order has <strong>not been delivered or confirmed yet</strong>. You must
                      press <strong>Send</strong> manually inside WhatsApp.
                    </>
                  )}
                </p>
                <div className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-[#EEF2FF] border border-[#C7D2FE] px-2.5 py-1">
                  <span className="font-mono text-xs font-bold text-[#1D2B4F]">
                    Order ID: {orderCode}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      void copyTextSafe(orderCode).then((ok) => {
                        if (ok) {
                          setCopiedCode(true);
                          window.setTimeout(() => setCopiedCode(false), 1600);
                          showNotice('Order ID copied.');
                        }
                      });
                    }}
                    className="text-[#1D2B4F] hover:opacity-75"
                    aria-label="Copy Order ID"
                  >
                    {copiedCode ? (
                      <Check className="h-3.5 w-3.5 text-[#059669]" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
                <p className="mt-1.5 text-[11px] text-[#7F8594]">
                  You can track delivery &amp; return status anytime on the store using your
                  Mobile Number, Email, or Order ID.
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-[#F8F8FA] border border-[#E4E5EB] p-3.5">
              <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-[#14161A]">
                {submittedMessage}
              </pre>
            </div>

            <div className="space-y-2">
              {submittedMode === 'whatsapp' ? (
                <>
                  {hasAnyPhoto ? (
                    <button
                      type="button"
                      disabled={sharingPhoto}
                      onClick={() => void handleSharePhotoToWhatsApp(submittedMessage)}
                      className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#1D2B4F] px-4 text-sm font-bold text-white hover:bg-[#15203B] disabled:opacity-60"
                    >
                      <ImagePlus className="h-4.5 w-4.5" />
                      <span>
                        {sharingPhoto ? 'Preparing Photo...' : '1. Share Full Photo + Order Message'}
                      </span>
                    </button>
                  ) : null}

                  <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-4 text-sm font-bold text-white hover:bg-[#15803D]"
                  >
                    <MessageCircle className="h-5 w-5" />
                    <span>
                      {hasAnyPhoto ? '2. Open WhatsApp Order Message' : 'Open WhatsApp to Send Order'}
                    </span>
                    <ExternalLink className="h-4 w-4 opacity-80" />
                  </a>
                </>
              ) : (
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] px-4 text-xs font-bold text-[#15803D] hover:bg-[#DCFCE7] transition-colors"
                >
                  <MessageCircle className="h-4 w-4" />
                  <span>Also Send on WhatsApp (Optional)</span>
                  <ExternalLink className="h-3.5 w-3.5 opacity-80" />
                </a>
              )}

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyMessage()}
                  className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#D4D7DF] bg-white px-3 text-xs font-bold text-[#14161A]"
                >
                  {copied ? <Check className="h-4 w-4 text-[#16A34A]" /> : <Copy className="h-4 w-4" />}
                  <span>{copied ? 'Copied' : 'Copy Message'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSubmittedMessage(null)}
                  className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#D4D7DF] bg-white px-3 text-xs font-bold text-[#14161A]"
                >
                  <Pencil className="h-4 w-4" />
                  <span>Edit Details</span>
                </button>
              </div>
            </div>
          </section>
        ) : (
          <form id="public-order-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
            {/* Color, Size & Quantity */}
            <section className="rounded-2xl bg-white border border-[#E4E5EB] p-4 space-y-3.5">
              <h3 className="text-sm font-bold text-[#14161A]">Select Options</h3>

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-xl bg-[#F8F8FA] border border-[#EFEFF4] px-3 py-2">
                  <div className="text-[#7F8594]">Print Number</div>
                  <div className="font-mono font-bold text-[#14161A]">{displayPrintNumber}</div>
                </div>
                <div className="rounded-xl bg-[#F8F8FA] border border-[#EFEFF4] px-3 py-2">
                  <div className="text-[#7F8594]">Product Price</div>
                  <div className="font-bold text-[#14161A] tabular-nums">
                    {unitPrice > 0 ? formatCurrencyPrice(unitPrice, currency) : 'On Request'}
                  </div>
                </div>
              </div>

              {payload.c.length > 0 ? (
                <div>
                  <label className="block text-xs font-semibold text-[#555963] mb-1.5">Color</label>
                  <div className="flex flex-wrap gap-1.5">
                    {payload.c.map((c, idx) => {
                      const active = idx === selectedColorIdx;
                      return (
                        <button
                          key={`${c.pn}-${c.n}-${idx}`}
                          type="button"
                          onClick={() => setSelectedColorIdx(idx)}
                          className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors ${
                            active
                              ? 'border-[#1D2B4F] bg-[#1D2B4F] text-white'
                              : 'border-[#D4D7DF] bg-white text-[#3A3E47]'
                          }`}
                        >
                          <ColorDot hex={c.h} size="sm" />
                          <span>{c.n}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              <div>
                <label className="block text-xs font-semibold text-[#555963] mb-1.5">Size</label>
                <div className="flex flex-wrap gap-1.5">
                  {sizeOptions.map((sz) => {
                    const active = selectedSize === sz;
                    return (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => setSelectedSize(sz)}
                        className={`min-h-[36px] rounded-full border px-3.5 text-xs font-semibold transition-colors ${
                          active
                            ? 'border-[#1D2B4F] bg-[#1D2B4F] text-white'
                            : 'border-[#D4D7DF] bg-white text-[#3A3E47]'
                        }`}
                      >
                        {sz}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 pt-1">
                <label className="text-xs font-semibold text-[#555963]">Quantity</label>
                <div className="inline-flex items-center rounded-xl border border-[#D4D7DF] bg-[#F8F8FA] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    className="flex h-10 w-10 items-center justify-center text-[#14161A]"
                    aria-label="Decrease quantity"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <input
                    type="number"
                    min={1}
                    max={999}
                    inputMode="numeric"
                    value={quantity}
                    onChange={(e) => {
                      const val = parseInt(e.target.value, 10);
                      setQuantity(Number.isNaN(val) ? 1 : Math.max(1, Math.min(999, val)));
                    }}
                    className="w-12 h-10 bg-white text-center font-mono text-sm font-bold text-[#14161A] focus:outline-none tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.min(999, q + 1))}
                    className="flex h-10 w-10 items-center justify-center text-[#14161A]"
                    aria-label="Increase quantity"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </section>

            {/* Customer Details */}
            <section className="rounded-2xl bg-white border border-[#E4E5EB] p-4 space-y-3">
              <h3 className="text-sm font-bold text-[#14161A]">Customer &amp; Delivery Address</h3>

              <div>
                <label className="block text-xs font-semibold text-[#555963] mb-1">
                  Customer Name <span className="text-[#B91C1C]">*</span>
                </label>
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => {
                    setCustomerName(e.target.value);
                    clearError('customerName');
                  }}
                  placeholder="Enter full name"
                  className={`w-full min-h-[44px] rounded-xl border px-3 text-sm focus:outline-none ${
                    errors.customerName ? 'border-[#B91C1C] bg-[#FEF2F2]' : 'border-[#D4D7DF] focus:border-[#1D2B4F]'
                  }`}
                />
                {errors.customerName ? (
                  <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-[#B91C1C]">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    {errors.customerName}
                  </p>
                ) : null}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#555963] mb-1">
                    Mobile Number <span className="text-[#B91C1C]">*</span>
                  </label>
                  <input
                    type="tel"
                    inputMode="tel"
                    value={mobileNumber}
                    onChange={(e) => {
                      setMobileNumber(e.target.value);
                      clearError('mobileNumber');
                    }}
                    placeholder="10-digit mobile number"
                    className={`w-full min-h-[44px] rounded-xl border px-3 text-sm focus:outline-none ${
                      errors.mobileNumber ? 'border-[#B91C1C] bg-[#FEF2F2]' : 'border-[#D4D7DF] focus:border-[#1D2B4F]'
                    }`}
                  />
                  {errors.mobileNumber ? (
                    <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-[#B91C1C]">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                      {errors.mobileNumber}
                    </p>
                  ) : null}
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-[#555963]">WhatsApp Number</label>
                    <label className="inline-flex items-center gap-1 text-[11px] font-medium text-[#555963]">
                      <input
                        type="checkbox"
                        checked={sameAsMobile}
                        onChange={(e) => setSameAsMobile(e.target.checked)}
                      />
                      Same
                    </label>
                  </div>
                  <input
                    type="tel"
                    inputMode="tel"
                    disabled={sameAsMobile}
                    value={sameAsMobile ? mobileNumber : whatsappNumber}
                    onChange={(e) => {
                      setWhatsappNumber(e.target.value);
                      clearError('whatsappNumber');
                    }}
                    placeholder="10-digit WhatsApp"
                    className="w-full min-h-[44px] rounded-xl border border-[#D4D7DF] px-3 text-sm disabled:bg-[#F3F4F8] disabled:text-[#7F8594] focus:outline-none focus:border-[#1D2B4F]"
                  />
                  {errors.whatsappNumber ? (
                    <p className="mt-1 text-[11px] font-medium text-[#B91C1C]">
                      {errors.whatsappNumber}
                    </p>
                  ) : null}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#555963] mb-1">
                  Email Address <span className="text-[#7F8594] font-normal">(Optional — for tracking)</span>
                </label>
                <input
                  type="email"
                  inputMode="email"
                  value={customerEmail}
                  onChange={(e) => {
                    setCustomerEmail(e.target.value);
                    clearError('customerEmail');
                  }}
                  placeholder="e.g. name@example.com"
                  className={`w-full min-h-[44px] rounded-xl border px-3 text-sm focus:outline-none ${
                    errors.customerEmail ? 'border-[#B91C1C] bg-[#FEF2F2]' : 'border-[#D4D7DF] focus:border-[#1D2B4F]'
                  }`}
                />
                {errors.customerEmail ? (
                  <p className="mt-1 text-[11px] font-medium text-[#B91C1C]">
                    {errors.customerEmail}
                  </p>
                ) : null}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-[#555963] mb-1">
                    House / Flat No.
                  </label>
                  <input
                    type="text"
                    value={houseFlatNumber}
                    onChange={(e) => setHouseFlatNumber(e.target.value)}
                    placeholder="e.g. A-102"
                    className="w-full min-h-[44px] rounded-xl border border-[#D4D7DF] px-3 text-sm focus:outline-none focus:border-[#1D2B4F]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#555963] mb-1">
                    Area / Locality
                  </label>
                  <input
                    type="text"
                    value={areaLocality}
                    onChange={(e) => setAreaLocality(e.target.value)}
                    placeholder="Area / Market"
                    className="w-full min-h-[44px] rounded-xl border border-[#D4D7DF] px-3 text-sm focus:outline-none focus:border-[#1D2B4F]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#555963] mb-1">
                  Full Delivery Address <span className="text-[#B91C1C]">*</span>
                </label>
                <textarea
                  rows={2}
                  value={deliveryAddress}
                  onChange={(e) => {
                    setDeliveryAddress(e.target.value);
                    clearError('deliveryAddress');
                  }}
                  placeholder="Street, landmark, village/road details..."
                  className={`w-full rounded-xl border px-3 py-2 text-sm resize-none focus:outline-none ${
                    errors.deliveryAddress ? 'border-[#B91C1C] bg-[#FEF2F2]' : 'border-[#D4D7DF] focus:border-[#1D2B4F]'
                  }`}
                />
                {errors.deliveryAddress ? (
                  <p className="mt-1 text-[11px] font-medium text-[#B91C1C]">
                    {errors.deliveryAddress}
                  </p>
                ) : null}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-[#555963] mb-1">
                    City <span className="text-[#B91C1C]">*</span>
                  </label>
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => {
                      setCity(e.target.value);
                      clearError('city');
                    }}
                    placeholder="City"
                    className={`w-full min-h-[44px] rounded-xl border px-3 text-sm focus:outline-none ${
                      errors.city ? 'border-[#B91C1C] bg-[#FEF2F2]' : 'border-[#D4D7DF] focus:border-[#1D2B4F]'
                    }`}
                  />
                  {errors.city ? (
                    <p className="mt-1 text-[11px] font-medium text-[#B91C1C]">{errors.city}</p>
                  ) : null}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#555963] mb-1">
                    State <span className="text-[#B91C1C]">*</span>
                  </label>
                  <input
                    type="text"
                    value={stateName}
                    onChange={(e) => {
                      setStateName(e.target.value);
                      clearError('state');
                    }}
                    placeholder="State"
                    className={`w-full min-h-[44px] rounded-xl border px-3 text-sm focus:outline-none ${
                      errors.state ? 'border-[#B91C1C] bg-[#FEF2F2]' : 'border-[#D4D7DF] focus:border-[#1D2B4F]'
                    }`}
                  />
                  {errors.state ? (
                    <p className="mt-1 text-[11px] font-medium text-[#B91C1C]">{errors.state}</p>
                  ) : null}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#555963] mb-1">
                  PIN Code <span className="text-[#B91C1C]">*</span>
                </label>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={6}
                  value={pinCode}
                  onChange={(e) => {
                    setPinCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                    clearError('pinCode');
                  }}
                  placeholder="6-digit PIN code"
                  className={`w-full min-h-[44px] rounded-xl border px-3 font-mono text-sm font-semibold focus:outline-none ${
                    errors.pinCode ? 'border-[#B91C1C] bg-[#FEF2F2]' : 'border-[#D4D7DF] focus:border-[#1D2B4F]'
                  }`}
                />
                {errors.pinCode ? (
                  <p className="mt-1 text-[11px] font-medium text-[#B91C1C]">{errors.pinCode}</p>
                ) : null}
              </div>

              <p className="text-[11px] text-[#7F8594]">
                Privacy: Your personal address and transaction details are never stored in any
                public URL — only shared privately with the store owner when you place the order.
              </p>
            </section>

            {/* Payment Method: COD or Online Pay (UPI / Bank) + Transaction Proof */}
            <PaymentSelectionSection
              codEnabled={codEnabled}
              onlinePaymentEnabled={onlinePaymentEnabled}
              paymentMethods={resolvedPaymentMethods}
              paymentMode={effectivePaymentMode}
              selectedMethodId={activePaymentMethod?.id ?? ''}
              transactionId={transactionId}
              payerName={payerName}
              paidAmount={paidAmount}
              paymentDate={paymentDate}
              totalAmount={totalAmount}
              currency={currency}
              printNumber={displayPrintNumber}
              onPaymentModeChange={(mode) => {
                setPaymentMode(mode);
                if (mode === 'cod') clearError('transactionId');
              }}
              onSelectedMethodChange={setSelectedMethodId}
              onTransactionIdChange={(val) => {
                setTransactionId(val);
                clearError('transactionId');
              }}
              transactionIdError={errors.transactionId}
              onPayerNameChange={setPayerName}
              onPaidAmountChange={setPaidAmount}
              onPaymentDateChange={setPaymentDate}
              onNotify={showNotice}
            />
          </form>
        )}
      </main>

      {/* Sticky Bottom Action Bar */}
      {!submittedMessage ? (
        <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-[#E4E5EB] bg-white px-3 sm:px-5 pt-2.5 pb-3 pb-safe shadow-[0_-4px_16px_rgba(20,22,26,0.06)]">
          <div className="mx-auto max-w-xl space-y-2">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <span className="text-xs font-medium text-[#7F8594]">Total Amount</span>
              <span className="text-base font-bold text-[#14161A] tabular-nums leading-tight">
                {totalAmount > 0 ? formatCurrencyPrice(totalAmount, currency) : `Qty ${safeQty}`}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="submit"
                form="public-order-form"
                disabled={submitting}
                className="min-h-[46px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#1D2B4F] px-3 text-xs sm:text-sm font-bold text-white hover:bg-[#15203B] active:scale-[0.99] disabled:opacity-60 transition-all whitespace-nowrap"
              >
                <ShoppingBag className="h-4 w-4 shrink-0" />
                <span>{submitting && submittingMode === 'app' ? 'PLACING...' : 'PLACE ORDER'}</span>
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void submitOrder('whatsapp')}
                className="min-h-[46px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#16A34A] px-3 text-xs sm:text-sm font-bold text-white hover:bg-[#15803D] active:scale-[0.99] disabled:opacity-60 transition-all whitespace-nowrap"
              >
                <MessageCircle className="h-4 w-4 shrink-0" />
                <span>
                  {submitting && submittingMode === 'whatsapp' ? 'OPENING...' : 'WHATSAPP ORDER'}
                </span>
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {statusNotice ? (
        <div
          role="status"
          className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 max-w-[90vw] rounded-xl bg-[#14161A] px-4 py-2.5 text-xs font-medium text-white shadow-lg text-center"
        >
          {statusNotice}
        </div>
      ) : null}
    </div>
  );
};
