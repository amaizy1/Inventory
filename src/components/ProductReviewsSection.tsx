import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  MessageSquarePlus,
  ShieldCheck,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type {
  LanguageMode,
  ProductRatingSummary,
  ProductReview,
} from '../types/catalogue';
import { formatShortDate } from '../utils/imageUtils';
import {
  computeRatingSummary,
  deleteProductReview,
  fetchProductReviewsForDesign,
  isCloudAdminSignedIn,
  REVIEW_MAX_COMMENT,
  REVIEW_MAX_NAME,
  REVIEW_MAX_TITLE,
  submitProductReview,
  verifyPurchaseForProduct,
  type VerifiedPurchaseOrder,
} from '../utils/reviews';
import { StarRatingDisplay, StarRatingInput } from './StarRating';

interface ProductReviewsSectionProps {
  mainDesignId: string;
  designNumbers?: string[];
  lang: LanguageMode;
  isLoggedIn?: boolean;
  onSummaryChange?: (mainDesignId: string, summary: ProductRatingSummary | null) => void;
  onNotify: (message: string) => void;
}

export const ProductReviewsSection: React.FC<ProductReviewsSectionProps> = ({
  mainDesignId,
  designNumbers = [],
  lang,
  isLoggedIn = false,
  onSummaryChange,
  onNotify,
}) => {
  const hi = lang === 'hi';
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);

  // Step 1: Verified buyer check (Order ID + Mobile Number used during purchase)
  const [orderCodeInput, setOrderCodeInput] = useState('');
  const [mobileInput, setMobileInput] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [verifiedOrder, setVerifiedOrder] = useState<VerifiedPurchaseOrder | null>(null);

  // Step 2: Review form (unlocked strictly after verifying a delivered order)
  const [rating, setRating] = useState(0);
  const [reviewerName, setReviewerName] = useState('');
  const [title, setTitle] = useState('');
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submittedNotice, setSubmittedNotice] = useState(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const canModerate = isLoggedIn && isCloudAdminSignedIn();

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setFormOpen(false);
    setVerifyError(null);
    setFormError(null);
    setVerifiedOrder(null);
    setOrderCodeInput('');
    setMobileInput('');
    setSubmittedNotice(false);
    setConfirmDeleteId(null);

    void fetchProductReviewsForDesign(mainDesignId).then((list) => {
      if (cancelled) return;
      setReviews(list);
      setLoading(false);
      const nextSummary = list.length > 0 ? computeRatingSummary(mainDesignId, list) : null;
      onSummaryChange?.(mainDesignId, nextSummary);
    });

    return () => {
      cancelled = true;
    };
  }, [mainDesignId]);

  const summary = useMemo(
    () => computeRatingSummary(mainDesignId, reviews),
    [mainDesignId, reviews],
  );

  const handleVerifyPurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    setVerifyError(null);
    setVerifying(true);
    try {
      const verified = await verifyPurchaseForProduct({
        orderCode: orderCodeInput,
        mobileNumber: mobileInput,
        mainDesignId,
        designNumbers,
        hi,
      });
      setVerifiedOrder(verified);
      setFormError(null);
    } catch (err) {
      setVerifiedOrder(null);
      setVerifyError(
        err instanceof Error
          ? err.message
          : hi
            ? 'ऑर्डर वेरीफाई नहीं हो सका। कृपया दोबारा कोशिश करें।'
            : 'Could not verify this order. Please try again.',
      );
    } finally {
      setVerifying(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!verifiedOrder) {
      setFormError(
        hi
          ? 'कृपया पहले अपना ऑर्डर वेरीफाई करें।'
          : 'Please verify your purchase first.',
      );
      return;
    }

    if (rating < 1 || rating > 5) {
      setFormError(hi ? 'कृपया 1 से 5 स्टार चुनें।' : 'Please select a star rating (1 to 5).');
      return;
    }
    if (!reviewerName.trim()) {
      setFormError(hi ? 'कृपया अपना नाम लिखें।' : 'Please enter your name.');
      return;
    }

    setSubmitting(true);
    try {
      const created = await submitProductReview({
        verifiedOrder,
        mainDesignId,
        rating,
        reviewerName,
        title,
        comment,
      });
      const updated = [created, ...reviews];
      setReviews(updated);
      setSubmittedNotice(true);
      setVerifiedOrder(null);
      setOrderCodeInput('');
      setMobileInput('');
      setRating(0);
      setReviewerName('');
      setTitle('');
      setComment('');
      setFormOpen(false);
      onSummaryChange?.(mainDesignId, computeRatingSummary(mainDesignId, updated));
      onNotify(hi ? 'आपकी वेरीफाइड रेटिंग सेव हो गई। धन्यवाद!' : 'Thank you! Your verified review has been posted.');
    } catch (err) {
      const raw = err instanceof Error ? err.message : '';
      if (raw.includes('Missing or insufficient permissions') || raw.includes('permission-denied')) {
        setFormError(
          hi
            ? 'रिव्यू सेव नहीं हुआ। केवल डिलीवर हुए असली ऑर्डर पर (एक ऑर्डर में एक बार) ही रेटिंग दी जा सकती है।'
            : 'Could not save review. Only delivered orders for this product can be rated (once per order).',
        );
      } else {
        setFormError(
          raw || (hi ? 'रिव्यू सेव नहीं हो पाया। कृपया दोबारा कोशिश करें।' : 'Could not submit review. Please try again.'),
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (reviewId: string) => {
    setDeletingId(reviewId);
    try {
      await deleteProductReview(reviewId);
      const updated = reviews.filter((r) => r.id !== reviewId);
      setReviews(updated);
      setConfirmDeleteId(null);
      onSummaryChange?.(
        mainDesignId,
        updated.length > 0 ? computeRatingSummary(mainDesignId, updated) : null,
      );
      onNotify('Review deleted.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to delete review.');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <section
      id="customer-reviews"
      className="rounded-2xl bg-white border border-[#E4E5EB] p-4 sm:p-5 space-y-4"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm sm:text-base font-bold text-[#14161A]">
              {hi ? 'कस्टमर रेटिंग और रिव्यू' : 'Customer Ratings & Reviews'}
            </h3>
            <span className="inline-flex items-center gap-1 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] px-2 py-0.5 text-[10px] font-semibold text-[#047857]">
              <ShieldCheck className="h-3 w-3 shrink-0" />
              <span>{hi ? 'केवल खरीदारों के लिए' : 'Verified Buyers Only'}</span>
            </span>
          </div>
          {summary.count > 0 ? (
            <p className="mt-0.5 text-xs text-[#6B7280] tabular-nums">
              {summary.count}{' '}
              {summary.count === 1
                ? hi
                  ? 'वेरीफाइड रिव्यू'
                  : 'verified review'
                : hi
                  ? 'वेरीफाइड रिव्यूज़'
                  : 'verified reviews'}
            </p>
          ) : (
            <p className="mt-0.5 text-[11px] text-[#7F8594]">
              {hi
                ? 'केवल वही कस्टमर रेटिंग दे सकते हैं जिनका ऑर्डर डिलीवर हो चुका है।'
                : 'Only customers with a delivered order for this product can rate it.'}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            setFormOpen((prev) => !prev);
            setVerifyError(null);
            setFormError(null);
          }}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#1D2B4F] bg-white px-3.5 text-xs font-semibold text-[#1D2B4F] hover:bg-[#F2F4F9] active:scale-[0.98] transition-all whitespace-nowrap shrink-0"
        >
          {formOpen ? (
            <>
              <X className="h-3.5 w-3.5" />
              <span>{hi ? 'बंद करें' : 'Close'}</span>
            </>
          ) : (
            <>
              <MessageSquarePlus className="h-3.5 w-3.5" />
              <span>{hi ? 'रेटिंग दें' : 'Rate Product'}</span>
            </>
          )}
        </button>
      </div>

      {/* Summary Score + Breakdown Bars */}
      {summary.count > 0 ? (
        <div className="flex flex-col sm:flex-row sm:items-center gap-4 rounded-xl bg-[#F8F8FA] border border-[#EFEFF4] p-3.5">
          <div className="flex sm:flex-col items-center sm:items-center gap-2 sm:gap-1 sm:pr-4 sm:border-r sm:border-[#E4E5EB] shrink-0">
            <div className="flex items-center gap-1 text-3xl font-bold text-[#14161A] tabular-nums leading-none">
              <span>{summary.average.toFixed(1)}</span>
              <Star className="h-6 w-6 fill-[#F59E0B] text-[#F59E0B]" />
            </div>
            <StarRatingDisplay rating={summary.average} size="xs" />
            <span className="text-[11px] font-medium text-[#6B7280] tabular-nums">
              {summary.count} {summary.count === 1 ? 'Rating' : 'Ratings'}
            </span>
          </div>

          <div className="flex-1 space-y-1.5 min-w-0">
            {[5, 4, 3, 2, 1].map((star) => {
              const count = summary.distribution[star - 1];
              const pct = summary.count > 0 ? Math.round((count / summary.count) * 100) : 0;
              const barColor =
                star >= 4 ? 'bg-[#16A34A]' : star === 3 ? 'bg-[#F59E0B]' : 'bg-[#EF4444]';
              return (
                <div key={star} className="flex items-center gap-2 text-[11px] tabular-nums">
                  <span className="w-6 font-semibold text-[#3A3E47] shrink-0">{star}★</span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#E5E7EB]">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="w-7 text-right text-[#6B7280] shrink-0">{count}</span>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Two-Step Verified Buyer Flow */}
      {formOpen ? (
        !verifiedOrder ? (
          <form
            onSubmit={(e) => void handleVerifyPurchase(e)}
            className="rounded-xl border border-[#D4D7DF] bg-[#FAFBFD] p-3.5 sm:p-4 space-y-3"
          >
            <div className="flex items-start gap-2">
              <ShieldCheck className="h-4.5 w-4.5 text-[#047857] shrink-0 mt-0.5" />
              <div className="min-w-0">
                <h4 className="text-xs sm:text-sm font-bold text-[#14161A]">
                  {hi ? 'स्टेप 1: अपना ऑर्डर वेरीफाई करें' : 'Step 1: Verify Your Purchase'}
                </h4>
                <p className="mt-0.5 text-[11px] text-[#6B7280]">
                  {hi
                    ? 'ऑर्डर करते समय मिला Order ID और 10 अंकों का मोबाइल नंबर डालें। मोबाइल नंबर पब्लिक में नहीं दिखाया जाएगा।'
                    : 'Enter your Order ID and the 10-digit mobile number used when ordering. Your mobile number is never shown publicly.'}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor={`rev-ord-${mainDesignId}`}
                  className="block text-xs font-semibold text-[#3A3E47] mb-1"
                >
                  {hi ? 'Order ID *' : 'Order ID *'}
                </label>
                <input
                  id={`rev-ord-${mainDesignId}`}
                  type="text"
                  maxLength={32}
                  value={orderCodeInput}
                  onChange={(e) => {
                    setOrderCodeInput(e.target.value.toUpperCase());
                    setVerifyError(null);
                  }}
                  placeholder="ORD-123456"
                  className="w-full min-h-[42px] rounded-xl border border-[#D4D7DF] bg-white px-3 font-mono text-sm text-[#14161A] placeholder:text-[#9CA3AF] focus:border-[#1D2B4F] focus:outline-none"
                  disabled={verifying}
                />
              </div>

              <div>
                <label
                  htmlFor={`rev-mob-${mainDesignId}`}
                  className="block text-xs font-semibold text-[#3A3E47] mb-1"
                >
                  {hi ? 'मोबाइल नंबर *' : 'Mobile Number *'}
                </label>
                <input
                  id={`rev-mob-${mainDesignId}`}
                  type="tel"
                  inputMode="numeric"
                  maxLength={15}
                  value={mobileInput}
                  onChange={(e) => {
                    setMobileInput(e.target.value.replace(/[^0-9+\s-]/g, ''));
                    setVerifyError(null);
                  }}
                  placeholder="9876543210"
                  className="w-full min-h-[42px] rounded-xl border border-[#D4D7DF] bg-white px-3 font-mono text-sm text-[#14161A] placeholder:text-[#9CA3AF] focus:border-[#1D2B4F] focus:outline-none"
                  disabled={verifying}
                />
              </div>
            </div>

            {verifyError ? (
              <p className="text-xs font-medium text-[#B91C1C] break-words">{verifyError}</p>
            ) : null}

            <div className="flex items-center gap-2 pt-0.5">
              <button
                type="button"
                disabled={verifying}
                onClick={() => {
                  setFormOpen(false);
                  setVerifyError(null);
                }}
                className="min-h-[42px] rounded-xl border border-[#D4D7DF] bg-white px-4 text-xs font-semibold text-[#3A3E47] hover:bg-[#F3F4F8]"
              >
                {hi ? 'रद्द करें' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={verifying}
                className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#047857] px-4 text-xs sm:text-sm font-semibold text-white hover:bg-[#065F46] disabled:opacity-60 transition-colors"
              >
                <ShieldCheck className="h-4 w-4 shrink-0" />
                <span>
                  {verifying
                    ? hi
                      ? 'जांच हो रही है...'
                      : 'Verifying...'
                    : hi
                      ? 'ऑर्डर वेरीफाई करें'
                      : 'Verify Order'}
                </span>
              </button>
            </div>
          </form>
        ) : (
          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="rounded-xl border border-[#A7F3D0] bg-[#FAFBFD] p-3.5 sm:p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] px-3 py-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#047857] min-w-0">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span className="truncate">
                  {hi ? 'वेरीफाइड ऑर्डर:' : 'Verified Order:'}{' '}
                  <span className="font-mono">{verifiedOrder.orderCode}</span>
                  {verifiedOrder.colorName ? ` · ${verifiedOrder.colorName}` : ''}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setVerifiedOrder(null)}
                className="text-[11px] font-semibold text-[#065F46] underline shrink-0"
              >
                {hi ? 'बदलें' : 'Change'}
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#3A3E47] mb-1">
                {hi ? 'स्टेप 2: आपकी रेटिंग *' : 'Step 2: Your Rating *'}
              </label>
              <StarRatingInput
                value={rating}
                onChange={(val) => {
                  setRating(val);
                  setFormError(null);
                }}
                disabled={submitting}
                hi={hi}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor={`rev-name-${mainDesignId}`}
                  className="block text-xs font-semibold text-[#3A3E47] mb-1"
                >
                  {hi ? 'आपका नाम *' : 'Your Name *'}
                </label>
                <input
                  id={`rev-name-${mainDesignId}`}
                  type="text"
                  maxLength={REVIEW_MAX_NAME}
                  value={reviewerName}
                  onChange={(e) => {
                    setReviewerName(e.target.value);
                    setFormError(null);
                  }}
                  placeholder={hi ? 'जैसे: प्रिया शर्मा' : 'e.g. Priya Sharma'}
                  className="w-full min-h-[42px] rounded-xl border border-[#D4D7DF] bg-white px-3 text-sm text-[#14161A] placeholder:text-[#9CA3AF] focus:border-[#1D2B4F] focus:outline-none"
                  disabled={submitting}
                />
              </div>

              <div>
                <label
                  htmlFor={`rev-title-${mainDesignId}`}
                  className="block text-xs font-semibold text-[#3A3E47] mb-1"
                >
                  {hi ? 'छोटा शीर्षक (वैकल्पिक)' : 'Headline (Optional)'}
                </label>
                <input
                  id={`rev-title-${mainDesignId}`}
                  type="text"
                  maxLength={REVIEW_MAX_TITLE}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={hi ? 'जैसे: कपड़ा बहुत अच्छा है' : 'e.g. Great fabric quality'}
                  className="w-full min-h-[42px] rounded-xl border border-[#D4D7DF] bg-white px-3 text-sm text-[#14161A] placeholder:text-[#9CA3AF] focus:border-[#1D2B4F] focus:outline-none"
                  disabled={submitting}
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label
                  htmlFor={`rev-comment-${mainDesignId}`}
                  className="block text-xs font-semibold text-[#3A3E47]"
                >
                  {hi ? 'अपना अनुभव लिखें (वैकल्पिक)' : 'Share Your Experience (Optional)'}
                </label>
                <span className="text-[10px] text-[#9CA3AF] tabular-nums">
                  {comment.length}/{REVIEW_MAX_COMMENT}
                </span>
              </div>
              <textarea
                id={`rev-comment-${mainDesignId}`}
                rows={3}
                maxLength={REVIEW_MAX_COMMENT}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder={
                  hi
                    ? 'फिटिंग, कलर, फैब्रिक या क्वालिटी कैसी लगी...'
                    : 'Share your experience with fabric, color, fit, or stitching...'
                }
                className="w-full rounded-xl border border-[#D4D7DF] bg-white px-3 py-2 text-sm text-[#14161A] placeholder:text-[#9CA3AF] focus:border-[#1D2B4F] focus:outline-none resize-none"
                disabled={submitting}
              />
            </div>

            {formError ? (
              <p className="text-xs font-medium text-[#B91C1C] break-words">{formError}</p>
            ) : null}

            <div className="flex items-center gap-2 pt-0.5">
              <button
                type="button"
                disabled={submitting}
                onClick={() => {
                  setFormOpen(false);
                  setFormError(null);
                }}
                className="min-h-[42px] rounded-xl border border-[#D4D7DF] bg-white px-4 text-xs font-semibold text-[#3A3E47] hover:bg-[#F3F4F8]"
              >
                {hi ? 'रद्द करें' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="flex-1 min-h-[42px] rounded-xl bg-[#1D2B4F] px-4 text-xs sm:text-sm font-semibold text-white hover:bg-[#15203B] disabled:opacity-60 transition-colors"
              >
                {submitting
                  ? hi
                    ? 'पोस्ट हो रहा है...'
                    : 'Posting...'
                  : hi
                    ? 'रिव्यू सबमिट करें'
                    : 'Submit Review'}
              </button>
            </div>
          </form>
        )
      ) : null}

      {submittedNotice && !formOpen ? (
        <div className="flex items-center gap-1.5 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] px-3 py-2 text-xs font-medium text-[#047857]">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          <span>
            {hi
              ? 'आपका वेरीफाइड रिव्यू पोस्ट हो गया है। धन्यवाद!'
              : 'Your verified purchase review has been posted. Thank you!'}
          </span>
        </div>
      ) : null}

      {/* Review List */}
      {loading ? (
        <div className="py-5 text-center text-xs text-[#7F8594]">
          {hi ? 'रिव्यू लोड हो रहे हैं...' : 'Loading reviews...'}
        </div>
      ) : reviews.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#D4D7DF] bg-[#FAFBFD] px-4 py-6 text-center">
          <p className="text-sm font-semibold text-[#3A3E47]">
            {hi ? 'अभी कोई वेरीफाइड रिव्यू नहीं है' : 'No verified reviews yet'}
          </p>
          <p className="mt-1 text-xs text-[#6B7280]">
            {hi
              ? 'यह प्रोडक्ट खरीद कर डिलीवरी मिलने के बाद आप अपना अनुभव शेयर कर सकते हैं।'
              : 'Bought this design? Once delivered, tap Rate Product with your Order ID & mobile number.'}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[#EFEFF4]">
          {reviews.map((rev) => {
            const badgeBg =
              rev.rating >= 4
                ? 'bg-[#047857] text-white'
                : rev.rating === 3
                  ? 'bg-[#D97706] text-white'
                  : 'bg-[#DC2626] text-white';
            const confirming = confirmDeleteId === rev.id;

            return (
              <article key={rev.id} className="py-3 first:pt-1 last:pb-0 space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span
                      className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[11px] font-bold tabular-nums shrink-0 ${badgeBg}`}
                    >
                      <span>{rev.rating}</span>
                      <Star className="h-2.5 w-2.5 fill-current" />
                    </span>
                    {rev.title ? (
                      <h4 className="text-xs sm:text-sm font-semibold text-[#14161A] break-words">
                        {rev.title}
                      </h4>
                    ) : null}
                  </div>

                  {canModerate ? (
                    confirming ? (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={deletingId === rev.id}
                          onClick={() => void handleDelete(rev.id)}
                          className="rounded-md bg-[#B91C1C] px-2 py-1 text-[10px] font-semibold text-white hover:bg-[#991B1B]"
                        >
                          {deletingId === rev.id ? '...' : 'Confirm'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-md border border-[#D4D7DF] px-2 py-1 text-[10px] font-semibold text-[#3A3E47]"
                        >
                          No
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(rev.id)}
                        aria-label={`Delete review by ${rev.reviewerName}`}
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#9CA3AF] hover:bg-[#FEF2F2] hover:text-[#B91C1C] transition-colors"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )
                  ) : null}
                </div>

                {rev.comment ? (
                  <p className="text-xs sm:text-sm leading-relaxed text-[#3A3E47] whitespace-pre-line break-words">
                    {rev.comment}
                  </p>
                ) : null}

                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#7F8594]">
                  <span className="font-medium text-[#555963]">{rev.reviewerName}</span>
                  <span className="inline-flex items-center gap-0.5 font-semibold text-[#047857]">
                    <CheckCircle2 className="h-3 w-3 shrink-0" />
                    <span>{hi ? 'वेरीफाइड खरीदार' : 'Verified Buyer'}</span>
                  </span>
                  {rev.colorName ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{rev.colorName}</span>
                    </>
                  ) : null}
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{formatShortDate(rev.createdAt)}</span>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
