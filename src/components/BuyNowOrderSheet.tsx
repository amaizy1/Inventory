import React, { useEffect, useMemo, useState } from 'react';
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
import {
  ensureVariantShareCode,
  getSellerWhatsappNumber,
  saveOrderRecord,
  setSellerWhatsappNumber,
  updateOrderRecord,
} from '../db/catalogueDb';
import type {
  OrderPaymentMode,
  OrderRecord,
  SellerSettings,
  VariantWithDetails,
} from '../types/catalogue';
import { fetchDesignPhotoBlob } from '../utils/cloudinary';
import {
  formatCurrencyPrice,
  getShareReadyPhotoFile,
} from '../utils/imageUtils';
import {
  copyTextSafe,
  formatDisplayPrintNumber,
  shareFullPhotoNative,
} from '../utils/shareUtils';
import { submitCloudOrder } from '../utils/cloudSync';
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

interface BuyNowOrderSheetProps {
  open: boolean;
  initialVariant: VariantWithDetails | null;
  siblingVariants: VariantWithDetails[];
  sellerWhatsapp: string;
  sellerSettings?: SellerSettings;
  onSellerWhatsappChanged: (num: string) => void;
  onClose: () => void;
  onNotify: (message: string) => void;
  onOrderSaved?: (order: OrderRecord) => void;
}

export const BuyNowOrderSheet: React.FC<BuyNowOrderSheetProps> = ({
  open,
  initialVariant,
  siblingVariants,
  sellerWhatsapp,
  sellerSettings,
  onSellerWhatsappChanged,
  onClose,
  onNotify,
  onOrderSaved,
}) => {
  const [selectedVariantId, setSelectedVariantId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [sameAsMobile, setSameAsMobile] = useState(true);
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [orderCode, setOrderCode] = useState('');
  const [houseFlatNumber, setHouseFlatNumber] = useState('');
  const [areaLocality, setAreaLocality] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [selectedSize, setSelectedSize] = useState('');
  const [selectedColor, setSelectedColor] = useState('');
  const [resolvedPrintNumber, setResolvedPrintNumber] = useState('');

  // Seller WA inline setup if not yet configured
  const [inlineSellerWa, setInlineSellerWa] = useState('');
  const [savingSellerWa, setSavingSellerWa] = useState(false);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submittingMode, setSubmittingMode] = useState<'app' | 'whatsapp' | null>(null);
  const [sharingPhoto, setSharingPhoto] = useState(false);
  const [savedOrder, setSavedOrder] = useState<OrderRecord | null>(null);
  const [savedOrderMode, setSavedOrderMode] = useState<'app' | 'whatsapp'>('app');
  const [savedCloudSynced, setSavedCloudSynced] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [copiedMsg, setCopiedMsg] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  // Payment mode & transaction verification fields
  const [paymentMode, setPaymentMode] = useState<OrderPaymentMode>('cod');
  const [selectedMethodId, setSelectedMethodId] = useState('');
  const [transactionId, setTransactionId] = useState('');
  const [payerName, setPayerName] = useState('');
  const [paidAmount, setPaidAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().slice(0, 10));

  useEffect(() => {
    if (!open || !initialVariant) return;
    setSelectedVariantId(initialVariant.id);
    setSelectedColor(initialVariant.colorName);
    const productSizes = initialVariant.mainDesign.details?.sizes ?? [];
    setSelectedSize(productSizes[0] ?? 'Free Size');
    setQuantity(1);
    setErrors({});
    setSavedOrder(null);
    setSavedOrderMode('app');
    setSavedCloudSynced(false);
    setSubmittingMode(null);
    setShowPreview(false);
    setPaymentMode(sellerSettings?.codEnabled === false ? 'online' : 'cod');
    setTransactionId('');
    setPayerName('');
    setPaidAmount('');
    setPaymentDate(new Date().toISOString().slice(0, 10));
    setOrderCode(generateOrderCode());
    setInlineSellerWa(sellerWhatsapp);
    setResolvedPrintNumber(formatDisplayPrintNumber(initialVariant.shareCode, initialVariant.designNumber));
    // Keep body scroll locked while sheet is open
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open, initialVariant?.id]);

  // Refresh seller WA if changed elsewhere
  useEffect(() => {
    if (!open) return;
    void getSellerWhatsappNumber().then((num) => {
      setInlineSellerWa(num);
    });
  }, [open, sellerWhatsapp]);

  const activeVariant = useMemo(() => {
    if (!initialVariant) return null;
    if (selectedVariantId && siblingVariants.length > 0) {
      const match = siblingVariants.find((v) => v.id === selectedVariantId);
      if (match) return match;
    }
    return initialVariant;
  }, [initialVariant, selectedVariantId, siblingVariants]);

  const availableSizes = useMemo(() => {
    const productSizes = activeVariant?.mainDesign.details?.sizes?.filter(Boolean) ?? [];
    return productSizes.length > 0 ? productSizes : [...SIZE_PRESETS];
  }, [activeVariant?.mainDesign.details?.sizes]);

  if (!open || !activeVariant) return null;

  const currency = sellerSettings?.currency || 'INR';
  const unitPrice = activeVariant.price ?? activeVariant.mainDesign.price ?? 0;
  const safeQty = Math.max(1, Number.isFinite(quantity) ? Math.floor(quantity) : 1);
  const totalAmount = unitPrice > 0 ? unitPrice * safeQty : 0;
  const productName = activeVariant.mainDesign.title?.trim() || activeVariant.mainDesign.mainDesignCode;
  const printNumber = formatDisplayPrintNumber(
    activeVariant.shareCode || resolvedPrintNumber,
    activeVariant.designNumber,
  );
  const effectiveWaNumber = sameAsMobile ? mobileNumber.trim() : whatsappNumber.trim();
  const activeSellerNumber = (sellerSettings?.whatsappNumber || sellerWhatsapp).trim();
  const fmtPrice = (val: number) => formatCurrencyPrice(val, currency);

  const codEnabled = sellerSettings?.codEnabled !== false;
  const onlinePaymentEnabled = sellerSettings?.onlinePaymentEnabled !== false;
  const activePaymentMethods = (sellerSettings?.paymentMethods ?? []).filter((m) => m.enabled);
  const activePaymentMethod =
    activePaymentMethods.find((m) => m.id === selectedMethodId) ?? activePaymentMethods[0] ?? null;
  const effectivePaymentMode: OrderPaymentMode =
    !codEnabled && onlinePaymentEnabled
      ? 'online'
      : !onlinePaymentEnabled && codEnabled
        ? 'cod'
        : paymentMode;
  const parsedPaidAmount = Number(paidAmount);
  const safePaidAmount =
    Number.isFinite(parsedPaidAmount) && parsedPaidAmount > 0 ? parsedPaidAmount : undefined;

  const messagePreview = buildOrderWhatsAppMessage({
    orderCode,
    customerName,
    mobileNumber,
    whatsappNumber: effectiveWaNumber,
    customerEmail: customerEmail.trim() || undefined,
    houseFlatNumber,
    areaLocality,
    deliveryAddress,
    city,
    state: stateName,
    pinCode,
    printNumber,
    designNumber:
      sellerSettings?.includeDesignNoInShare !== false ? activeVariant.designNumber : undefined,
    productName: activeVariant.mainDesign.title?.trim() || undefined,
    color: selectedColor || activeVariant.colorName,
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
  });

  const clearFieldError = (field: string) => {
    if (errors[field]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const handleSaveInlineSellerWa = async () => {
    if (!isValidMobileNumber(inlineSellerWa)) {
      onNotify('Enter a valid 10-digit seller WhatsApp number.');
      return;
    }
    setSavingSellerWa(true);
    try {
      const cleaned = digitsOnly(inlineSellerWa);
      await setSellerWhatsappNumber(cleaned);
      onSellerWhatsappChanged(cleaned);
      onNotify('Seller WhatsApp number saved.');
    } finally {
      setSavingSellerWa(false);
    }
  };

  const validateForm = (): boolean => {
    const next: Record<string, string> = {};
    if (!customerName.trim()) {
      next.customerName = 'Customer name is required.';
    }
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
      next.deliveryAddress = 'Full delivery address is mandatory.';
    }
    if (!city.trim()) {
      next.city = 'City is required.';
    }
    if (!stateName.trim()) {
      next.state = 'State is required.';
    }
    if (!pinCode.trim()) {
      next.pinCode = 'PIN code is required.';
    } else if (!isValidPinCode(pinCode)) {
      next.pinCode = 'Enter a valid 6-digit PIN code.';
    }
    if (safeQty < 1) {
      next.quantity = 'Quantity must be at least 1.';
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

  const handleSharePhotoWithOrder = async (targetOrderMessage: string, targetPrintNo: string) => {
    const photo = activeVariant.coverPhoto;
    if (!photo) {
      openExternalLinkSafe(buildWhatsAppOrderUrl(activeSellerNumber, targetOrderMessage));
      return;
    }
    setSharingPhoto(true);
    try {
      let prepared = await getShareReadyPhotoFile(
        photo,
        targetPrintNo,
        `${targetPrintNo}_${selectedColor || activeVariant.colorName}`,
        true,
      );
      if (!prepared && !photo.blob && photo.imageUrl) {
        const remoteBlob = await fetchDesignPhotoBlob(photo);
        if (remoteBlob) {
          prepared = await getShareReadyPhotoFile(
            { ...photo, blob: remoteBlob },
            targetPrintNo,
            `${targetPrintNo}_${selectedColor || activeVariant.colorName}`,
            true,
          );
        }
      }
      if (!prepared) {
        openExternalLinkSafe(buildWhatsAppOrderUrl(activeSellerNumber, targetOrderMessage));
        return;
      }
      void copyTextSafe(targetOrderMessage);
      const res = await shareFullPhotoNative({
        file: prepared.file,
        title: `Order ${targetPrintNo}`,
        text: targetOrderMessage,
      });
      if (res === 'shared') {
        onNotify('Choose WhatsApp and press Send to deliver full photo + order.');
      } else if (res === 'unsupported' || res === 'shared_text' || res === 'failed') {
        openExternalLinkSafe(buildWhatsAppOrderUrl(activeSellerNumber, targetOrderMessage));
        onNotify('Opened WhatsApp text order. Attach the full product photo in chat.');
      }
    } finally {
      setSharingPhoto(false);
    }
  };

  const submitOrder = async (mode: 'app' | 'whatsapp') => {
    if (submitting) return;
    if (!validateForm()) {
      onNotify('Please fix the highlighted order details.');
      return;
    }

    setSubmitting(true);
    setSubmittingMode(mode);
    try {
      let ensuredPrintNo = printNumber;
      if (!activeVariant.shareCode || !/^f-\d{6,}$/i.test(activeVariant.shareCode.trim())) {
        try {
          ensuredPrintNo = formatDisplayPrintNumber(await ensureVariantShareCode(activeVariant.id));
          setResolvedPrintNumber(ensuredPrintNo);
        } catch {
          // Keep existing printNumber
        }
      }

      const activeOrderCode = savedOrder?.orderCode || orderCode || generateOrderCode();
      const finalMessage = buildOrderWhatsAppMessage({
        orderCode: activeOrderCode,
        customerName,
        mobileNumber,
        whatsappNumber: effectiveWaNumber,
        customerEmail: customerEmail.trim() || undefined,
        houseFlatNumber,
        areaLocality,
        deliveryAddress,
        city,
        state: stateName,
        pinCode,
        printNumber: ensuredPrintNo,
        designNumber:
          sellerSettings?.includeDesignNoInShare !== false ? activeVariant.designNumber : undefined,
        productName: activeVariant.mainDesign.title?.trim() || undefined,
        color: selectedColor || activeVariant.colorName,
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
      });

      const payload = {
        orderCode: activeOrderCode,
        variantId: activeVariant.id,
        mainDesignId: activeVariant.mainDesign.id,
        designNumber: activeVariant.designNumber,
        shareCode: ensuredPrintNo,
        productName,
        color: (selectedColor || activeVariant.colorName).trim(),
        size: selectedSize.trim() || 'Free Size',
        quantity: safeQty,
        unitPrice,
        totalAmount,
        currency,
        customerName: customerName.trim(),
        mobileNumber: mobileNumber.trim(),
        whatsappNumber: effectiveWaNumber || mobileNumber.trim(),
        customerEmail: customerEmail.trim().toLowerCase() || undefined,
        deliveryAddress: deliveryAddress.trim(),
        houseFlatNumber: houseFlatNumber.trim(),
        areaLocality: areaLocality.trim(),
        city: city.trim(),
        state: stateName.trim(),
        pinCode: digitsOnly(pinCode),
        sellerWhatsappNumber: activeSellerNumber,
        paymentMode: effectivePaymentMode,
        paymentMethodType: effectivePaymentMode === 'online' ? activePaymentMethod?.type : undefined,
        paymentMethodLabel:
          effectivePaymentMode === 'online'
            ? activePaymentMethod?.label ||
              (activePaymentMethod?.type === 'bank' ? activePaymentMethod.bankName : 'UPI')
            : undefined,
        transactionId:
          effectivePaymentMode === 'online' ? transactionId.trim() || undefined : undefined,
        payerName: effectivePaymentMode === 'online' ? payerName.trim() || undefined : undefined,
        paidAmount: effectivePaymentMode === 'online' ? safePaidAmount : undefined,
        paymentDate: effectivePaymentMode === 'online' ? paymentDate || undefined : undefined,
        paymentStatus:
          effectivePaymentMode === 'online'
            ? ('awaiting_verification' as const)
            : ('cod_pending' as const),
        messageText: finalMessage,
      };

      const isNewOrder = !savedOrder;
      let record: OrderRecord;
      if (savedOrder) {
        await updateOrderRecord(savedOrder.id, {
          ...payload,
          status: 'pending_confirmation',
        });
        record = {
          ...savedOrder,
          ...payload,
          status: 'pending_confirmation',
          updatedAt: new Date().toISOString(),
        };
      } else {
        record = await saveOrderRecord(payload);
      }

      setSavedOrder(record);
      onOrderSaved?.(record);

      // Sync order to Admin's live Cloud Order History + Tracking (same ID so mergedOrders deduplicates cleanly)
      let syncedToCloud = false;
      if (isNewOrder || (mode === 'app' && !savedCloudSynced)) {
        try {
          const cloudTask = submitCloudOrder({
            id: record.id,
            orderCode: activeOrderCode,
            variantId: record.variantId,
            mainDesignId: record.mainDesignId,
            designNumber: record.designNumber,
            shareCode: record.shareCode,
            productName: record.productName,
            color: record.color,
            size: record.size,
            quantity: record.quantity,
            unitPrice: record.unitPrice,
            totalAmount: record.totalAmount,
            currency,
            customerName: record.customerName,
            mobileNumber: record.mobileNumber,
            whatsappNumber: record.whatsappNumber,
            customerEmail: record.customerEmail,
            deliveryAddress: record.deliveryAddress,
            houseFlatNumber: record.houseFlatNumber,
            areaLocality: record.areaLocality,
            city: record.city,
            state: record.state,
            pinCode: record.pinCode,
            sellerWhatsappNumber: record.sellerWhatsappNumber,
            paymentMode: record.paymentMode ?? 'cod',
            paymentMethodType: record.paymentMethodType,
            paymentMethodLabel: record.paymentMethodLabel,
            transactionId: record.transactionId,
            payerName: record.payerName,
            paidAmount: record.paidAmount,
            paymentDate: record.paymentDate,
            messageText: record.messageText,
          })
            .then(() => {
              syncedToCloud = true;
            })
            .catch(() => {
              // Offline or cloud unavailable — order stays saved locally
            });
          const timeoutMs = mode === 'app' ? 6000 : 2500;
          await Promise.race([
            cloudTask,
            new Promise<void>((resolve) => window.setTimeout(resolve, timeoutMs)),
          ]);
        } catch {
          // Non-blocking fallback
        }
      } else {
        syncedToCloud = savedCloudSynced;
      }

      setSavedOrderMode(mode);
      setSavedCloudSynced(syncedToCloud);

      if (mode === 'whatsapp') {
        // Prefer sharing full original product photo + order message via native share sheet when available
        if (activeVariant.coverPhoto) {
          await handleSharePhotoWithOrder(record.messageText, ensuredPrintNo);
        } else {
          openExternalLinkSafe(buildWhatsAppOrderUrl(activeSellerNumber, record.messageText));
        }
        onNotify(
          syncedToCloud
            ? 'Order saved & synced to Cloud (Awaiting Seller Confirmation).'
            : 'Order saved locally (Awaiting Seller Confirmation).',
        );
      } else {
        onNotify(
          syncedToCloud
            ? `Order ${activeOrderCode} placed in app! Awaiting seller confirmation.`
            : 'Saved on device — could not reach online server right now.',
        );
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save order.');
    } finally {
      setSubmitting(false);
      setSubmittingMode(null);
    }
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitOrder('app');
  };

  const handleCopyMessage = (text: string) => {
    void copyTextSafe(text).then((ok) => {
      if (ok) {
        setCopiedMsg(true);
        window.setTimeout(() => setCopiedMsg(false), 1800);
        onNotify('Order message copied.');
      } else {
        onNotify('Could not copy message.');
      }
    });
  };

  const whatsappUrl = buildWhatsAppOrderUrl(
    activeSellerNumber,
    savedOrder?.messageText ?? messagePreview,
  );

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#F8F8FA] overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Buy Now Order Form"
    >
      {/* Header */}
      <header className="flex items-center justify-between gap-2 px-3 sm:px-5 h-14 bg-white border-b border-[#E4E5EB] shrink-0">
        <div className="flex items-center gap-1 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="flex h-11 w-11 items-center justify-center rounded-full text-[#14161A] hover:bg-[#F1F2F6] transition-colors shrink-0"
            aria-label="Back"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-[#14161A] truncate">
              {savedOrder
                ? savedOrderMode === 'app'
                  ? 'Order Placed'
                  : 'Order Saved'
                : 'Order Details'}
            </h2>
          </div>
        </div>
        <span className="font-mono text-xs font-semibold text-[#555963] tabular-nums shrink-0 pr-1">
          {activeVariant.designNumber}
        </span>
      </header>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto pb-28">
        <div className="mx-auto max-w-xl px-2.5 py-3 space-y-3">
          {/* Product Summary Card */}
          <div className="rounded-2xl bg-white border border-[#E4E5EB] p-3.5 flex gap-3 items-start">
            <div className="h-24 w-[72px] shrink-0 overflow-hidden rounded-xl bg-[#EFEFF3] border border-[#E4E5EB]">
              <BlobImage
                blob={activeVariant.coverPhoto?.blob}
                src={activeVariant.coverPhoto?.imageUrl}
                maxWidth={240}
                alt={productName}
                colorHex={activeVariant.colorHex}
                className="h-full w-full"
              />
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <p className="text-sm font-bold text-[#14161A] line-clamp-2 leading-snug">
                {productName}
              </p>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#555963]">
                <span className="font-mono font-semibold text-[#1D2B4F]">
                  No. {activeVariant.designNumber}
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <ColorDot hex={activeVariant.colorHex} size="sm" />
                  {selectedColor || activeVariant.colorName}
                </span>
                {selectedSize ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-[#14161A]">{selectedSize}</span>
                  </>
                ) : null}
              </div>
              <div className="pt-1 flex items-baseline justify-between gap-2">
                <span className="text-xs font-medium text-[#7F8594] tabular-nums">
                  {unitPrice > 0
                    ? `${fmtPrice(unitPrice)} × ${safeQty}`
                    : `Qty: ${safeQty} (Price on request)`}
                </span>
                {totalAmount > 0 ? (
                  <span className="text-base font-bold text-[#14161A] tabular-nums">
                    {fmtPrice(totalAmount)}
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          {savedOrder ? (
            /* Post-submit Honest Pending Confirmation Screen */
            <div className="rounded-2xl bg-white border border-[#E4E5EB] p-5 space-y-4">
              <div className="flex items-start gap-3">
                <CheckCircle2
                  className={`h-6 w-6 shrink-0 mt-0.5 ${
                    savedOrderMode === 'app' && savedCloudSynced
                      ? 'text-[#059669]'
                      : 'text-[#D97706]'
                  }`}
                />
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-[#14161A]">
                    {savedOrderMode === 'app'
                      ? savedCloudSynced
                        ? 'Order Placed in App — Pending Confirmation'
                        : 'Order Saved Locally — Offline'
                      : 'Order Saved — Pending Seller Confirmation'}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[#555963]">
                    {savedOrderMode === 'app' ? (
                      savedCloudSynced ? (
                        <>
                          Your order has been sent directly to the store without WhatsApp. It is{' '}
                          <strong>Pending Confirmation</strong> until the seller reviews and accepts
                          it.
                        </>
                      ) : (
                        <>
                          Could not reach the online server right now, so this order was saved on
                          this device. Check your internet or send it on WhatsApp as a backup.
                        </>
                      )
                    ) : (
                      <>
                        Your order is <strong>not confirmed yet</strong>. Send the message on
                        WhatsApp so the seller can confirm availability and delivery.
                      </>
                    )}
                  </p>
                  {savedOrder.orderCode ? (
                    <div className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-[#EEF2FF] border border-[#C7D2FE] px-2.5 py-1">
                      <span className="font-mono text-xs font-bold text-[#1D2B4F]">
                        Order ID: {savedOrder.orderCode}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          void copyTextSafe(savedOrder.orderCode || '').then((ok) => {
                            if (ok) {
                              setCopiedCode(true);
                              window.setTimeout(() => setCopiedCode(false), 1600);
                              onNotify('Order ID copied.');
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
                  ) : null}
                  <p className="mt-1.5 text-[11px] text-[#7F8594]">
                    Track delivery &amp; return status anytime in <strong>Track Order</strong> using
                    your Mobile Number, Email, or Order ID.
                  </p>
                </div>
              </div>

              <div className="rounded-xl bg-[#F8F8FA] border border-[#E4E5EB] p-3.5">
                <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-[#14161A]">
                  {savedOrder.messageText}
                </pre>
              </div>

              <div className="space-y-2">
                {savedOrderMode === 'whatsapp' ? (
                  <>
                    {activeVariant.coverPhoto ? (
                      <button
                        type="button"
                        disabled={sharingPhoto}
                        onClick={() =>
                          void handleSharePhotoWithOrder(
                            savedOrder.messageText,
                            savedOrder.shareCode || printNumber,
                          )
                        }
                        className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#1D2B4F] px-4 text-sm font-bold text-white hover:bg-[#15203B] disabled:opacity-60 transition-colors"
                      >
                        <ImagePlus className="h-4.5 w-4.5" />
                        <span>
                          {sharingPhoto
                            ? 'Preparing Full Photo...'
                            : '1. Share Full Photo + Order Message'}
                        </span>
                      </button>
                    ) : null}

                    <a
                      href={whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-4 text-sm font-bold text-white hover:bg-[#15803D] transition-colors"
                    >
                      <MessageCircle className="h-5 w-5" />
                      <span>
                        {activeVariant.coverPhoto
                          ? '2. Open WhatsApp Order Message'
                          : 'Open WhatsApp to Send Order'}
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
                    onClick={() => handleCopyMessage(savedOrder.messageText)}
                    className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#D4D7DF] bg-white px-3 text-xs font-semibold text-[#14161A] hover:bg-[#F3F4F8]"
                  >
                    {copiedMsg ? <Check className="h-4 w-4 text-[#16A34A]" /> : <Copy className="h-4 w-4" />}
                    <span>{copiedMsg ? 'Copied' : 'Copy Message'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSavedOrder(null)}
                    className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#D4D7DF] bg-white px-3 text-xs font-semibold text-[#14161A] hover:bg-[#F3F4F8]"
                  >
                    <Pencil className="h-4 w-4" />
                    <span>Edit Details</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  className="w-full min-h-[44px] rounded-xl bg-[#1D2B4F] px-4 text-sm font-semibold text-white hover:bg-[#15203B]"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            /* Customer & Product Order Form */
            <form id="buy-now-order-form" onSubmit={(e) => void handleSubmitOrder(e)} className="space-y-3">
              {/* Seller WhatsApp Setup Warning (if not configured yet) */}
              {!activeSellerNumber ? (
                <div className="rounded-2xl border border-[#FCD34D] bg-[#FFFBEB] p-3.5 space-y-2.5">
                  <p className="text-xs font-semibold text-[#92400E]">
                    Seller WhatsApp number is not set in Settings yet. Enter it below to send orders directly to your WhatsApp:
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="tel"
                      inputMode="tel"
                      value={inlineSellerWa}
                      onChange={(e) => setInlineSellerWa(e.target.value)}
                      placeholder="10-digit seller WhatsApp"
                      className="flex-1 min-w-0 min-h-[40px] rounded-xl border border-[#F59E0B]/50 bg-white px-3 text-sm text-[#14161A] focus:outline-none focus:border-[#1D2B4F]"
                    />
                    <button
                      type="button"
                      disabled={savingSellerWa}
                      onClick={() => void handleSaveInlineSellerWa()}
                      className="min-h-[40px] shrink-0 rounded-xl bg-[#1D2B4F] px-3.5 text-xs font-semibold text-white"
                    >
                      Save
                    </button>
                  </div>
                </div>
              ) : null}

              {/* Color, Size & Quantity */}
              <div className="rounded-2xl bg-white border border-[#E4E5EB] p-4 space-y-3.5">
                <h3 className="text-sm font-bold text-[#14161A]">Product Options</h3>

                {/* Color Selection */}
                <div>
                  <label className="block text-xs font-semibold text-[#555963] mb-1.5">
                    Color
                  </label>
                  {siblingVariants.length > 1 ? (
                    <div className="flex flex-wrap gap-1.5 mb-2">
                      {siblingVariants.map((sib) => {
                        const active = sib.id === activeVariant.id;
                        return (
                          <button
                            key={sib.id}
                            type="button"
                            onClick={() => {
                              setSelectedVariantId(sib.id);
                              setSelectedColor(sib.colorName);
                            }}
                            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors ${
                              active
                                ? 'border-[#1D2B4F] bg-[#1D2B4F] text-white'
                                : 'border-[#D4D7DF] bg-white text-[#3A3E47]'
                            }`}
                          >
                            <ColorDot hex={sib.colorHex} size="sm" />
                            <span>{sib.colorName}</span>
                          </button>
                        );
                      })}
                    </div>
                  ) : null}
                  <input
                    type="text"
                    value={selectedColor}
                    onChange={(e) => setSelectedColor(e.target.value)}
                    placeholder="Color"
                    className="w-full min-h-[42px] rounded-xl border border-[#D4D7DF] px-3 text-sm font-medium text-[#14161A] focus:border-[#1D2B4F] focus:outline-none"
                  />
                </div>

                {/* Size Selection */}
                <div>
                  <label className="block text-xs font-semibold text-[#555963] mb-1.5">
                    Size
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {availableSizes.map((sz) => {
                      const active = selectedSize === sz;
                      return (
                        <button
                          key={sz}
                          type="button"
                          onClick={() => setSelectedSize(sz)}
                          className={`min-h-[36px] rounded-full border px-3.5 text-xs font-semibold transition-colors ${
                            active
                              ? 'border-[#1D2B4F] bg-[#1D2B4F] text-white'
                              : 'border-[#D4D7DF] bg-white text-[#3A3E47] hover:border-[#1D2B4F]'
                          }`}
                        >
                          {sz}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Quantity Stepper */}
                <div className="flex items-center justify-between gap-3 pt-1">
                  <label className="text-xs font-semibold text-[#555963]">Quantity</label>
                  <div className="inline-flex items-center rounded-xl border border-[#D4D7DF] bg-[#F8F8FA] overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                      className="flex h-10 w-10 items-center justify-center text-[#14161A] hover:bg-[#EAECEF]"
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
                      className="flex h-10 w-10 items-center justify-center text-[#14161A] hover:bg-[#EAECEF]"
                      aria-label="Increase quantity"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Customer Contact & Delivery Address */}
              <div className="rounded-2xl bg-white border border-[#E4E5EB] p-4 space-y-3">
                <h3 className="text-sm font-bold text-[#14161A]">Customer &amp; Delivery Details</h3>

                <div>
                  <label className="block text-xs font-semibold text-[#555963] mb-1">
                    Customer Name <span className="text-[#B91C1C]">*</span>
                  </label>
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => {
                      setCustomerName(e.target.value);
                      clearFieldError('customerName');
                    }}
                    placeholder="Enter full name"
                    className={`w-full min-h-[44px] rounded-xl border px-3 text-sm text-[#14161A] focus:outline-none ${
                      errors.customerName
                        ? 'border-[#B91C1C] bg-[#FEF2F2]'
                        : 'border-[#D4D7DF] focus:border-[#1D2B4F]'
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
                        clearFieldError('mobileNumber');
                      }}
                      placeholder="10-digit mobile number"
                      className={`w-full min-h-[44px] rounded-xl border px-3 text-sm text-[#14161A] focus:outline-none ${
                        errors.mobileNumber
                          ? 'border-[#B91C1C] bg-[#FEF2F2]'
                          : 'border-[#D4D7DF] focus:border-[#1D2B4F]'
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
                      <label className="text-xs font-semibold text-[#555963]">
                        WhatsApp Number
                      </label>
                      <label className="inline-flex items-center gap-1 text-[11px] font-medium text-[#555963] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={sameAsMobile}
                          onChange={(e) => {
                            setSameAsMobile(e.target.checked);
                            clearFieldError('whatsappNumber');
                          }}
                          className="rounded border-[#D4D7DF]"
                        />
                        Same as mobile
                      </label>
                    </div>
                    <input
                      type="tel"
                      inputMode="tel"
                      disabled={sameAsMobile}
                      value={sameAsMobile ? mobileNumber : whatsappNumber}
                      onChange={(e) => {
                        setWhatsappNumber(e.target.value);
                        clearFieldError('whatsappNumber');
                      }}
                      placeholder="10-digit WhatsApp number"
                      className={`w-full min-h-[44px] rounded-xl border px-3 text-sm text-[#14161A] disabled:bg-[#F3F4F8] disabled:text-[#7F8594] focus:outline-none ${
                        errors.whatsappNumber
                          ? 'border-[#B91C1C] bg-[#FEF2F2]'
                          : 'border-[#D4D7DF] focus:border-[#1D2B4F]'
                      }`}
                    />
                    {errors.whatsappNumber ? (
                      <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-[#B91C1C]">
                        <AlertCircle className="h-3.5 w-3.5 shrink-0" />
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
                      clearFieldError('customerEmail');
                    }}
                    placeholder="e.g. name@example.com"
                    className={`w-full min-h-[44px] rounded-xl border px-3 text-sm text-[#14161A] focus:outline-none ${
                      errors.customerEmail
                        ? 'border-[#B91C1C] bg-[#FEF2F2]'
                        : 'border-[#D4D7DF] focus:border-[#1D2B4F]'
                    }`}
                  />
                  {errors.customerEmail ? (
                    <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-[#B91C1C]">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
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
                      placeholder="e.g. B-12, 2nd Floor"
                      className="w-full min-h-[44px] rounded-xl border border-[#D4D7DF] px-3 text-sm text-[#14161A] focus:border-[#1D2B4F] focus:outline-none"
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
                      placeholder="e.g. Main Market"
                      className="w-full min-h-[44px] rounded-xl border border-[#D4D7DF] px-3 text-sm text-[#14161A] focus:border-[#1D2B4F] focus:outline-none"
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
                      clearFieldError('deliveryAddress');
                    }}
                    placeholder="Street, landmark, village/road details..."
                    className={`w-full rounded-xl border px-3 py-2 text-sm text-[#14161A] focus:outline-none resize-none ${
                      errors.deliveryAddress
                        ? 'border-[#B91C1C] bg-[#FEF2F2]'
                        : 'border-[#D4D7DF] focus:border-[#1D2B4F]'
                    }`}
                  />
                  {errors.deliveryAddress ? (
                    <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-[#B91C1C]">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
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
                        clearFieldError('city');
                      }}
                      placeholder="City"
                      className={`w-full min-h-[44px] rounded-xl border px-3 text-sm text-[#14161A] focus:outline-none ${
                        errors.city
                          ? 'border-[#B91C1C] bg-[#FEF2F2]'
                          : 'border-[#D4D7DF] focus:border-[#1D2B4F]'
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
                        clearFieldError('state');
                      }}
                      placeholder="State"
                      className={`w-full min-h-[44px] rounded-xl border px-3 text-sm text-[#14161A] focus:outline-none ${
                        errors.state
                          ? 'border-[#B91C1C] bg-[#FEF2F2]'
                          : 'border-[#D4D7DF] focus:border-[#1D2B4F]'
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
                      clearFieldError('pinCode');
                    }}
                    placeholder="6-digit PIN code"
                    className={`w-full min-h-[44px] rounded-xl border px-3 font-mono text-sm font-semibold text-[#14161A] focus:outline-none ${
                      errors.pinCode
                        ? 'border-[#B91C1C] bg-[#FEF2F2]'
                        : 'border-[#D4D7DF] focus:border-[#1D2B4F]'
                    }`}
                  />
                  {errors.pinCode ? (
                    <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-[#B91C1C]">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                      {errors.pinCode}
                    </p>
                  ) : null}
                </div>
              </div>

              {/* Payment Method: COD or Online Pay (UPI / Bank) + Transaction Proof */}
              <PaymentSelectionSection
                codEnabled={codEnabled}
                onlinePaymentEnabled={onlinePaymentEnabled}
                paymentMethods={activePaymentMethods}
                paymentMode={effectivePaymentMode}
                selectedMethodId={activePaymentMethod?.id ?? ''}
                transactionId={transactionId}
                payerName={payerName}
                paidAmount={paidAmount}
                paymentDate={paymentDate}
                totalAmount={totalAmount}
                currency={currency}
                printNumber={printNumber}
                onPaymentModeChange={(mode) => {
                  setPaymentMode(mode);
                  if (mode === 'cod') clearFieldError('transactionId');
                }}
                onSelectedMethodChange={setSelectedMethodId}
                onTransactionIdChange={(val) => {
                  setTransactionId(val);
                  clearFieldError('transactionId');
                }}
                transactionIdError={errors.transactionId}
                onPayerNameChange={setPayerName}
                onPaidAmountChange={setPaidAmount}
                onPaymentDateChange={setPaymentDate}
                onNotify={onNotify}
              />

              {/* Optional Message Preview */}
              <div className="rounded-2xl bg-white border border-[#E4E5EB] p-3.5 space-y-2">
                <button
                  type="button"
                  onClick={() => setShowPreview((p) => !p)}
                  className="w-full flex items-center justify-between text-xs font-bold text-[#1D2B4F]"
                >
                  <span>{showPreview ? 'Hide WhatsApp Message Preview' : 'Preview WhatsApp Message'}</span>
                  <span className="text-[11px] font-medium text-[#7F8594]">
                    {totalAmount > 0 ? `Total: ${fmtPrice(totalAmount)}` : ''}
                  </span>
                </button>
                {showPreview ? (
                  <pre className="whitespace-pre-wrap rounded-xl bg-[#F8F8FA] border border-[#EFEFF4] p-3 font-sans text-xs leading-relaxed text-[#3A3E47]">
                    {messagePreview}
                  </pre>
                ) : null}
                <p className="text-[11px] text-[#7F8594]">
                  Choose <strong>Place Order</strong> to order directly in the app (no WhatsApp
                  needed), or <strong>WhatsApp Order</strong> to send your order on WhatsApp. Both
                  stay <strong>Pending Confirmation</strong> until the seller confirms.
                </p>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* Sticky Bottom Action Bar */}
      {!savedOrder ? (
        <div className="border-t border-[#E4E5EB] bg-white px-3 sm:px-5 pt-2.5 pb-3 pb-safe shrink-0 shadow-[0_-4px_16px_rgba(20,22,26,0.06)]">
          <div className="mx-auto max-w-xl space-y-2">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <span className="text-xs font-medium text-[#7F8594]">Total Amount</span>
              <span className="text-base font-bold text-[#14161A] tabular-nums leading-tight">
                {totalAmount > 0 ? fmtPrice(totalAmount) : `Qty ${safeQty}`}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="submit"
                form="buy-now-order-form"
                disabled={submitting}
                className="min-h-[46px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#1D2B4F] px-3 text-xs sm:text-sm font-bold text-white hover:bg-[#15203B] active:scale-[0.99] disabled:opacity-60 transition-all whitespace-nowrap"
              >
                <ShoppingBag className="h-4 w-4 shrink-0" />
                <span>{submitting && submittingMode === 'app' ? 'Placing...' : 'PLACE ORDER'}</span>
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void submitOrder('whatsapp')}
                className="min-h-[46px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#16A34A] px-3 text-xs sm:text-sm font-bold text-white hover:bg-[#15803D] active:scale-[0.99] disabled:opacity-60 transition-all whitespace-nowrap"
              >
                <MessageCircle className="h-4 w-4 shrink-0" />
                <span>
                  {submitting && submittingMode === 'whatsapp' ? 'Opening...' : 'WHATSAPP ORDER'}
                </span>
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};
