import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  ExternalLink,
  Image as ImageIcon,
  Link2,
  MessageCircle,
  Send,
  Share2,
  Sparkles,
} from 'lucide-react';
import { ensureVariantShareCode } from '../db/catalogueDb';
import type { SellerSettings, VariantWithDetails } from '../types/catalogue';
import { fetchDesignPhotoBlob } from '../utils/cloudinary';
import {
  formatBytes,
  formatCurrencyPrice,
  getOriginalPhotoBlob,
  getShareReadyPhotoFile,
  triggerBlobDownload,
} from '../utils/imageUtils';
import {
  buildPlatformShareUrls,
  buildProductOrderUrl,
  buildPublicOrderPayload,
  buildShortProductUrl,
  buildSocialCaption,
  copyTextSafe,
  formatDisplayPrintNumber,
  shareFullPhotoNative,
} from '../utils/shareUtils';
import { openExternalLinkSafe } from '../utils/whatsapp';
import { BlobImage } from './BlobImage';

interface ShareProductSheetProps {
  open: boolean;
  variant: VariantWithDetails | null;
  siblingVariants: VariantWithDetails[];
  sellerSettings: SellerSettings;
  onClose: () => void;
  onNotify: (message: string) => void;
  onOpenOrderPreview?: (orderUrl: string) => void;
}

export const ShareProductSheet: React.FC<ShareProductSheetProps> = ({
  open,
  variant,
  siblingVariants,
  sellerSettings,
  onClose,
  onNotify,
  onOpenOrderPreview,
}) => {
  const [selectedPhotoIdx, setSelectedPhotoIdx] = useState(0);
  const [includePrintStamp, setIncludePrintStamp] = useState(true);
  const [resolvedShareCode, setResolvedShareCode] = useState('');
  const [caption, setCaption] = useState('');
  const [captionEdited, setCaptionEdited] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showCustomShort, setShowCustomShort] = useState(false);
  const [customShortUrl, setCustomShortUrl] = useState('');

  useEffect(() => {
    if (!open || !variant) return;
    setSelectedPhotoIdx(0);
    setCaptionEdited(false);
    setCopiedKey(null);
    setBusyAction(null);
    setShowCustomShort(false);
    setCustomShortUrl('');

    const existing = variant.shareCode?.trim() || '';
    if (/^f-\d{6,}$/i.test(existing)) {
      setResolvedShareCode(formatDisplayPrintNumber(existing));
    } else {
      setResolvedShareCode(formatDisplayPrintNumber(existing || variant.designNumber));
      void ensureVariantShareCode(variant.id)
        .then((code) => setResolvedShareCode(formatDisplayPrintNumber(code)))
        .catch(() => {
          // Keep fallback display code
        });
    }

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open, variant?.id]);

  const activePhoto = variant?.photos[selectedPhotoIdx] ?? variant?.coverPhoto ?? null;

  const originalMeta = useMemo(() => {
    if (!activePhoto) return null;
    const src = getOriginalPhotoBlob(activePhoto);
    if (!src) return null;
    const fmt =
      src.mimeType === 'image/png' ? 'PNG' : src.mimeType === 'image/webp' ? 'WEBP' : 'JPG';
    return {
      blob: src.blob,
      mimeType: src.mimeType,
      formatLabel: fmt,
      sizeBytes: src.blob.size,
      isOriginal: src.isOriginal,
      width: activePhoto.originalWidth || activePhoto.width || 0,
      height: activePhoto.originalHeight || activePhoto.height || 0,
    };
  }, [activePhoto]);

  const builtInOrderUrl = useMemo(() => {
    if (!variant) return '';
    const effectiveVariant: VariantWithDetails = resolvedShareCode
      ? { ...variant, shareCode: resolvedShareCode }
      : variant;
    const payload = buildPublicOrderPayload(effectiveVariant, siblingVariants, sellerSettings);
    return buildProductOrderUrl(payload, activePhoto?.id);
  }, [variant, siblingVariants, sellerSettings, resolvedShareCode, activePhoto?.id]);

  const shortProductUrl = useMemo(() => {
    if (!variant) return '';
    const code = resolvedShareCode || formatDisplayPrintNumber(variant.shareCode, variant.designNumber);
    return buildShortProductUrl(code, variant.id);
  }, [variant, resolvedShareCode]);

  const trimmedCustomUrl = customShortUrl.trim();
  const isCustomShortValid = /^https?:\/\/\S+$/i.test(trimmedCustomUrl);
  const orderUrl = isCustomShortValid ? trimmedCustomUrl : shortProductUrl;

  const generatedCaption = useMemo(() => {
    if (!variant) return '';
    const productName =
      variant.mainDesign.title?.trim() || variant.mainDesign.mainDesignCode || variant.designNumber;
    const colors = Array.from(
      new Set(
        (siblingVariants.length > 0 ? siblingVariants : [variant])
          .map((s) => s.colorName.trim())
          .filter(Boolean),
      ),
    );
    const sizes = (variant.mainDesign.details?.sizes ?? []).filter(Boolean);
    return buildSocialCaption({
      productName,
      printNumber: resolvedShareCode || formatDisplayPrintNumber(variant.shareCode, variant.designNumber),
      designNumber: variant.designNumber,
      price: variant.price ?? variant.mainDesign.price,
      currency: sellerSettings.currency,
      colors,
      sizes,
      description: variant.mainDesign.description,
      defaultShareMessage: sellerSettings.defaultShareMessage,
      businessName: sellerSettings.businessName,
      orderUrl,
      includeDesignNo: sellerSettings.includeDesignNoInShare,
    });
  }, [variant, siblingVariants, sellerSettings, resolvedShareCode, orderUrl]);

  useEffect(() => {
    if (!captionEdited && generatedCaption) {
      setCaption(generatedCaption);
    }
  }, [generatedCaption, captionEdited]);

  if (!open || !variant) return null;

  const printNumber =
    resolvedShareCode || formatDisplayPrintNumber(variant.shareCode, variant.designNumber);
  const productName =
    variant.mainDesign.title?.trim() || variant.mainDesign.mainDesignCode || variant.designNumber;
  const priceText = formatCurrencyPrice(
    variant.price ?? variant.mainDesign.price,
    sellerSettings.currency,
  );
  const productDetailsOnly = caption.replace(/\n*Order Now:\n.*$/s, '').trim();
  const platformUrls = buildPlatformShareUrls({ url: orderUrl, text: caption });

  const markCopied = (key: string, label: string) => {
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    onNotify(label);
  };

  const handleCopy = async (text: string, key: string, label: string) => {
    const ok = await copyTextSafe(text);
    if (ok) {
      markCopied(key, label);
    } else {
      onNotify('Could not copy automatically. Please select and copy manually.');
    }
  };

  const prepareShareFile = async () => {
    if (!activePhoto) return null;
    const baseName = `${printNumber}_${variant.colorName || 'photo'}`;
    const localPrepared = await getShareReadyPhotoFile(activePhoto, printNumber, baseName, includePrintStamp);
    if (localPrepared) return localPrepared;
    if (!activePhoto.blob && activePhoto.imageUrl) {
      const remoteBlob = await fetchDesignPhotoBlob(activePhoto);
      if (remoteBlob) {
        return getShareReadyPhotoFile(
          { ...activePhoto, blob: remoteBlob },
          printNumber,
          baseName,
          includePrintStamp,
        );
      }
    }
    return null;
  };

  const handleShareFullPhoto = async (includeText: boolean) => {
    if (!activePhoto) {
      onNotify('No photo available to share yet.');
      return;
    }
    setBusyAction(includeText ? 'share_product' : 'share_photo');
    try {
      const prepared = await prepareShareFile();
      if (!prepared) {
        onNotify('Could not read the product photo file.');
        return;
      }

      if (includeText) {
        // Also copy caption quietly as a helpful fallback if Android strips text
        void copyTextSafe(caption);
      }

      const result = await shareFullPhotoNative({
        file: prepared.file,
        title: `${productName} (${printNumber})`,
        text: includeText ? caption : undefined,
      });

      if (result === 'shared') {
        onNotify(
          includeText
            ? 'Opened share sheet with full photo & product details.'
            : 'Opened share sheet with full-resolution photo.',
        );
      } else if (result === 'shared_text') {
        triggerBlobDownload(prepared.blob, prepared.file.name);
        onNotify('Photo downloaded & details shared (attach full photo manually).');
      } else if (result === 'unsupported') {
        triggerBlobDownload(prepared.blob, prepared.file.name);
        await copyTextSafe(caption);
        onNotify('Full photo downloaded & caption copied for sharing.');
      } else if (result === 'failed') {
        onNotify('Sharing failed on this browser. Try Download Full Photo + Copy Caption.');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to prepare full photo.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadOriginal = async () => {
    if (!activePhoto) return;
    setBusyAction('download');
    try {
      const prepared = await prepareShareFile();
      if (!prepared) {
        onNotify('Could not read the original photo file.');
        return;
      }
      triggerBlobDownload(prepared.blob, prepared.file.name);
      onNotify(`Saved full-resolution photo (${prepared.file.name}).`);
    } catch {
      onNotify('Failed to download photo.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleInstagramShare = async () => {
    await copyTextSafe(caption);
    markCopied('caption', 'Caption & order link copied! Paste it in Instagram after selecting the photo.');
    if (activePhoto) {
      await handleShareFullPhoto(false);
    }
  };

  const handleFacebookShare = async () => {
    if (activePhoto) {
      setBusyAction('facebook');
      try {
        const prepared = await prepareShareFile();
        if (prepared) {
          void copyTextSafe(caption);
          const result = await shareFullPhotoNative({
            file: prepared.file,
            title: `${productName} (${printNumber})`,
            text: caption,
          });
          if (result === 'shared') {
            onNotify('Full photo ready! Pick Facebook Feed/Story & paste the copied caption.');
            return;
          }
          if (result === 'cancelled') return;
        }
      } finally {
        setBusyAction(null);
      }
    }
    await copyTextSafe(caption);
    openExternalLinkSafe(platformUrls.facebook);
    onNotify('Caption copied & Facebook link preview opened.');
  };

  const handleFacebookLinkCard = async () => {
    await copyTextSafe(caption);
    openExternalLinkSafe(platformUrls.facebook);
    onNotify('Caption copied & opened Facebook link preview card.');
  };

  const handleTelegramShare = async () => {
    if (activePhoto) {
      setBusyAction('telegram');
      try {
        const prepared = await prepareShareFile();
        if (prepared) {
          void copyTextSafe(caption);
          const result = await shareFullPhotoNative({
            file: prepared.file,
            title: `${productName} (${printNumber})`,
            text: caption,
          });
          if (result === 'shared') {
            onNotify('Full photo & caption ready! Choose Telegram and press Send.');
            return;
          }
          if (result === 'cancelled') return;
        }
      } finally {
        setBusyAction(null);
      }
    }
    openExternalLinkSafe(platformUrls.telegram);
    onNotify('Opened Telegram share.');
  };

  const handleWhatsAppShare = async () => {
    if (activePhoto) {
      setBusyAction('whatsapp');
      try {
        const prepared = await prepareShareFile();
        if (prepared) {
          void copyTextSafe(caption);
          const result = await shareFullPhotoNative({
            file: prepared.file,
            title: `${productName} (${printNumber})`,
            text: caption,
          });
          if (result === 'shared') {
            onNotify('Shared full photo & caption. Choose WhatsApp and press Send.');
            return;
          }
          if (result === 'cancelled') return;
        }
      } finally {
        setBusyAction(null);
      }
    }
    openExternalLinkSafe(platformUrls.whatsapp);
    onNotify('Opened WhatsApp with caption & order link.');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#F8F8FA] overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Share Product"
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
            <h2 className="text-base font-bold text-[#14161A] truncate">Share Product</h2>
          </div>
        </div>
        <span className="font-mono text-xs font-bold text-[#1D2B4F] bg-[#EEF2FF] px-2.5 py-1 rounded-lg tabular-nums shrink-0">
          {printNumber}
        </span>
      </header>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto pb-10">
        <div className="mx-auto max-w-xl px-3 py-3.5 space-y-3.5">
          {/* Full Uncropped Photo Preview Card */}
          <section className="rounded-2xl bg-white border border-[#E4E5EB] p-3.5 space-y-3">
            <div className="relative rounded-xl bg-[#F1F2F6] border border-[#E4E5EB] overflow-hidden flex items-center justify-center max-h-[340px]">
              {activePhoto ? (
                <BlobImage
                  blob={originalMeta?.blob ?? activePhoto.blob}
                  src={activePhoto.imageUrl}
                  maxWidth={1200}
                  alt={`${productName} - ${printNumber}`}
                  colorHex={variant.colorHex}
                  className="w-full flex items-center justify-center"
                  imgClassName="max-h-[340px] w-auto max-w-full object-contain"
                />
              ) : (
                <div className="py-14 text-center text-xs text-[#7F8594]">
                  No photo uploaded for this design yet.
                </div>
              )}
            </div>

            {variant.photos.length > 1 ? (
              <div className="flex gap-2 overflow-x-auto no-scrollbar pb-0.5">
                {variant.photos.map((photo, idx) => (
                  <button
                    key={photo.id}
                    type="button"
                    onClick={() => setSelectedPhotoIdx(idx)}
                    className={`h-14 w-11 shrink-0 overflow-hidden rounded-lg border-2 ${
                      idx === selectedPhotoIdx ? 'border-[#1D2B4F]' : 'border-transparent'
                    }`}
                  >
                    <BlobImage
                      blob={photo.blob}
                      src={photo.imageUrl}
                      maxWidth={200}
                      alt={`Photo ${idx + 1}`}
                      className="h-full w-full"
                    />
                  </button>
                ))}
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <p className="font-bold text-[#14161A] truncate">{productName}</p>
                <p className="text-[#555963] tabular-nums">
                  {variant.colorName}
                  {priceText ? ` · ${priceText}` : ''}
                </p>
              </div>
              {originalMeta ? (
                <div className="text-right text-[11px] font-medium text-[#555963] tabular-nums">
                  <div>
                    {originalMeta.formatLabel}
                    {originalMeta.width > 0 && originalMeta.height > 0
                      ? ` · ${originalMeta.width}×${originalMeta.height}`
                      : ''}
                  </div>
                  <div className="text-[#047857]">
                    {formatBytes(originalMeta.sizeBytes)}
                    {originalMeta.isOriginal ? ' · Original' : ' · Full Copy'}
                  </div>
                </div>
              ) : null}
            </div>

            {/* Print Number watermark toggle */}
            <label className="flex items-center justify-between gap-2 rounded-xl bg-[#F8F8FA] border border-[#E4E5EB] px-3 py-2 cursor-pointer">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#14161A]">
                  Stamp Print Number ({printNumber})
                </div>
                <div className="text-[11px] text-[#7F8594]">
                  Keeps original resolution &amp; aspect ratio (no cropping)
                </div>
              </div>
              <input
                type="checkbox"
                checked={includePrintStamp}
                onChange={(e) => setIncludePrintStamp(e.target.checked)}
                className="h-4 w-4 accent-[#1D2B4F] shrink-0"
              />
            </label>
          </section>

          {/* Primary Share Actions */}
          <section className="rounded-2xl bg-white border border-[#E4E5EB] p-4 space-y-2.5">
            <h3 className="text-sm font-bold text-[#14161A]">Share Full Photo &amp; Order Link</h3>

            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={() => void handleShareFullPhoto(true)}
              className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#1D2B4F] px-4 text-sm font-bold text-white hover:bg-[#15203B] disabled:opacity-60 transition-colors"
            >
              <Share2 className="h-4.5 w-4.5 shrink-0" />
              <span>
                {busyAction === 'share_product'
                  ? 'Preparing Full Photo...'
                  : 'Share Product (Photo + Caption)'}
              </span>
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={Boolean(busyAction) || !activePhoto}
                onClick={() => void handleShareFullPhoto(false)}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#D4D7DF] bg-[#F8F8FA] px-3 text-xs font-bold text-[#14161A] hover:bg-[#EEF2FA] disabled:opacity-50"
              >
                <ImageIcon className="h-4 w-4 text-[#1D2B4F] shrink-0" />
                <span>{busyAction === 'share_photo' ? 'Preparing...' : 'Share Full Photo'}</span>
              </button>
              <button
                type="button"
                disabled={Boolean(busyAction) || !activePhoto}
                onClick={() => void handleDownloadOriginal()}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#D4D7DF] bg-white px-3 text-xs font-bold text-[#14161A] hover:bg-[#F3F4F8] disabled:opacity-50"
              >
                <Download className="h-4 w-4 text-[#1D2B4F] shrink-0" />
                <span>Download Full</span>
              </button>
            </div>

            {/* Social Media Quick Share Grid */}
            <div className="pt-1.5 grid grid-cols-2 sm:grid-cols-4 gap-2">
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => void handleWhatsAppShare()}
                className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#16A34A] px-2.5 text-xs font-bold text-white hover:bg-[#15803D] disabled:opacity-60"
              >
                <MessageCircle className="h-4 w-4 shrink-0" />
                <span>WhatsApp</span>
              </button>
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => void handleTelegramShare()}
                className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0284C7] px-2.5 text-xs font-bold text-white hover:bg-[#0369A1] disabled:opacity-60"
              >
                <Send className="h-3.5 w-3.5 shrink-0" />
                <span>{busyAction === 'telegram' ? 'Preparing...' : 'Telegram'}</span>
              </button>
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => void handleFacebookShare()}
                className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#1877F2] px-2.5 text-xs font-bold text-white hover:bg-[#166FE5] disabled:opacity-60"
              >
                <ImageIcon className="h-3.5 w-3.5 shrink-0" />
                <span>{busyAction === 'facebook' ? 'Preparing...' : 'Facebook'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleInstagramShare()}
                className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#C13584] px-2.5 text-xs font-bold text-white hover:bg-[#A62B70]"
              >
                <ImageIcon className="h-3.5 w-3.5 shrink-0" />
                <span>Instagram</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => void handleFacebookLinkCard()}
              className="w-full min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#D4D7DF] bg-[#F8F8FA] px-3 text-[11px] font-semibold text-[#1D2B4F] hover:bg-[#EEF2FF] transition-colors"
            >
              <ExternalLink className="h-3.5 w-3.5 shrink-0" />
              <span>Share Clickable Link Card on Facebook (Preview Photo)</span>
            </button>

            <p className="text-[11px] leading-relaxed text-[#7F8594]">
              Tip: Tapping Facebook / WhatsApp / Telegram / Instagram on mobile shares the{' '}
              <strong className="text-[#3A3E47]">full uncropped photo</strong> directly and copies
              your caption automatically. For clickable link cards with the photo preview, make sure
              the product is synced live in Cloud Sync.
            </p>
          </section>

          {/* Unique Reusable Order Link */}
          <section className="rounded-2xl bg-white border border-[#E4E5EB] p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#14161A] flex items-center gap-1.5">
                <Link2 className="h-4 w-4 text-[#1D2B4F]" />
                <span>Unique Product Order Link</span>
              </h3>
              <span className="text-[10px] font-semibold text-[#047857] bg-[#ECFDF5] px-2 py-0.5 rounded-md tabular-nums">
                {isCustomShortValid ? 'Custom Short Link' : `Clean Link · ${orderUrl.length} chars`}
              </span>
            </div>
            <p className="text-[11px] text-[#7F8594]">
              Clean, trustworthy product link with full photo preview — zero bank/UPI details in
              the URL. Sync the product in Cloud Sync so customers can open it live.
            </p>
            <div className="rounded-xl bg-[#F8F8FA] border border-[#E4E5EB] px-3 py-2 text-xs font-mono font-semibold text-[#1D2B4F] break-all">
              {orderUrl}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void handleCopy(orderUrl, 'link', 'Product Order Link copied.')}
                className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#1D2B4F] px-3 text-xs font-bold text-white hover:bg-[#15203B]"
              >
                {copiedKey === 'link' ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                <span>{copiedKey === 'link' ? 'Copied Link' : 'Copy Order Link'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (onOpenOrderPreview) {
                    onOpenOrderPreview(builtInOrderUrl);
                  } else {
                    openExternalLinkSafe(builtInOrderUrl);
                  }
                }}
                className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#D4D7DF] bg-white px-3 text-xs font-bold text-[#14161A] hover:bg-[#F3F4F8]"
              >
                <ExternalLink className="h-4 w-4 text-[#1D2B4F]" />
                <span>Open Order Form</span>
              </button>
            </div>
            <div className="pt-0.5">
              <button
                type="button"
                onClick={() => setShowCustomShort((v) => !v)}
                className="text-[11px] font-semibold text-[#1D2B4F] hover:underline"
              >
                {showCustomShort
                  ? 'Hide custom short link'
                  : 'Use custom short link (Bitly / TinyURL)'}
              </button>
              {showCustomShort ? (
                <div className="mt-2 space-y-1.5">
                  <div className="flex gap-1.5">
                    <input
                      type="url"
                      value={customShortUrl}
                      onChange={(e) => setCustomShortUrl(e.target.value)}
                      placeholder="https://tinyurl.com/..."
                      className="flex-1 min-h-[38px] rounded-lg border border-[#D4D7DF] bg-white px-2.5 text-xs font-mono text-[#14161A] focus:border-[#1D2B4F] focus:outline-none"
                    />
                    {customShortUrl ? (
                      <button
                        type="button"
                        onClick={() => setCustomShortUrl('')}
                        className="min-h-[38px] rounded-lg border border-[#D4D7DF] bg-[#F8F8FA] px-2.5 text-[11px] font-semibold text-[#3A3E47]"
                      >
                        Clear
                      </button>
                    ) : null}
                  </div>
                  {trimmedCustomUrl && !isCustomShortValid ? (
                    <p className="text-[11px] text-[#B91C1C]">
                      Enter a valid link starting with https://
                    </p>
                  ) : (
                    <p className="text-[11px] text-[#7F8594]">
                      Optional: shorten the link manually and paste it here to update the caption.
                    </p>
                  )}
                </div>
              ) : null}
            </div>
          </section>

          {/* Social Media Post Generator */}
          <section className="rounded-2xl bg-white border border-[#E4E5EB] p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#14161A] flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-[#1D2B4F]" />
                <span>Social Media Post Caption</span>
              </h3>
              {captionEdited ? (
                <button
                  type="button"
                  onClick={() => {
                    setCaptionEdited(false);
                    setCaption(generatedCaption);
                  }}
                  className="text-[11px] font-semibold text-[#1D2B4F] hover:underline"
                >
                  Reset
                </button>
              ) : null}
            </div>
            <textarea
              rows={8}
              value={caption}
              onChange={(e) => {
                setCaption(e.target.value);
                setCaptionEdited(true);
              }}
              className="w-full rounded-xl border border-[#D4D7DF] bg-[#F8F8FA] p-3 text-xs leading-relaxed text-[#14161A] focus:bg-white focus:border-[#1D2B4F] focus:outline-none"
            />
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void handleCopy(caption, 'caption', 'Post caption copied.')}
                className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#1D2B4F] bg-[#EEF2FF] px-3 text-xs font-bold text-[#1D2B4F] hover:bg-[#E0E7FF]"
              >
                {copiedKey === 'caption' ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                <span>{copiedKey === 'caption' ? 'Copied' : 'Copy Caption'}</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  void handleCopy(productDetailsOnly, 'details', 'Product details copied.')
                }
                className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#D4D7DF] bg-white px-3 text-xs font-bold text-[#14161A] hover:bg-[#F3F4F8]"
              >
                {copiedKey === 'details' ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                <span>{copiedKey === 'details' ? 'Copied' : 'Copy Details'}</span>
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
