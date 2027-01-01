import React, { useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  MessageCircle,
  Package,
  RotateCcw,
  Search,
  Truck,
  XCircle,
} from 'lucide-react';
import type { PublicOrderTrackingRecord } from '../types/catalogue';
import { trackOrdersByLookup } from '../utils/cloudSync';
import { formatCurrencyPrice, formatShortDate } from '../utils/imageUtils';
import {
  DELIVERY_PIPELINE,
  isReturnStatus,
  ORDER_STATUS_META,
  RETURN_PIPELINE,
} from '../utils/orderTracking';
import { copyTextSafe } from '../utils/shareUtils';
import { buildWhatsAppOrderUrl } from '../utils/whatsapp';

interface TrackOrderSheetProps {
  open: boolean;
  sellerWhatsapp: string;
  businessName?: string;
  onClose: () => void;
  onNotify: (message: string) => void;
}

export const TrackOrderSheet: React.FC<TrackOrderSheetProps> = ({
  open,
  sellerWhatsapp,
  businessName = 'Store',
  onClose,
  onNotify,
}) => {
  const [queryInput, setQueryInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<PublicOrderTrackingRecord[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  if (!open) return null;

  const handleTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = queryInput.trim();
    if (!q) {
      setError('Enter your 10-digit Mobile Number, Email Address, or Order ID.');
      return;
    }
    setLoading(true);
    setError(null);
    setSearched(false);
    try {
      const list = await trackOrdersByLookup(q);
      setResults(list);
      setSearched(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch order status.');
      setResults([]);
    } finally {
      setLoading(false);
    }
  };

  const handleCopyText = async (text: string, id: string, label: string) => {
    const ok = await copyTextSafe(text);
    if (ok) {
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
      onNotify(`${label} copied.`);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#F4F5F8] overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Track Your Order"
    >
      {/* Header */}
      <header className="flex items-center justify-between gap-2 px-3 sm:px-5 h-14 bg-white border-b border-[#E4E5EB] shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-full text-[#14161A] hover:bg-[#F1F2F6] shrink-0"
            aria-label="Back"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-[#14161A] truncate">Track Order</h2>
            <p className="text-[10px] text-[#7F8594] truncate leading-none">{businessName}</p>
          </div>
        </div>
        <Truck className="h-5 w-5 text-[#1D2B4F] shrink-0" />
      </header>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto px-3 py-4">
        <div className="mx-auto max-w-xl space-y-4 pb-10">
          {/* Search Form */}
          <section className="rounded-2xl bg-white border border-[#E4E5EB] p-4 sm:p-5 space-y-3">
            <div>
              <h3 className="text-sm font-bold text-[#14161A]">
                Check Delivery &amp; Return Status
              </h3>
              <p className="mt-0.5 text-xs text-[#7F8594]">
                Enter the <strong>Mobile Number</strong>, <strong>Email</strong>, or{' '}
                <strong>Order ID (ORD-XXXXXX)</strong> used when placing your order.
              </p>
            </div>

            <form onSubmit={(e) => void handleTrack(e)} className="space-y-2.5">
              <div className="relative">
                <Search className="h-4 w-4 text-[#7F8594] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={queryInput}
                  onChange={(e) => {
                    setQueryInput(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="e.g. 9876543210, email@example.com, or ORD-123456"
                  className="w-full min-h-[46px] rounded-xl border border-[#D4D7DF] bg-[#FBFBFD] pl-10 pr-3 text-sm text-[#14161A] focus:border-[#1D2B4F] focus:bg-white focus:outline-none"
                />
              </div>
              {error ? (
                <p className="text-xs font-medium text-[#B91C1C]">{error}</p>
              ) : null}
              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#1D2B4F] px-4 text-sm font-bold text-white hover:bg-[#15203B] disabled:opacity-60 transition-colors"
              >
                <Truck className="h-4 w-4" />
                <span>{loading ? 'Searching Orders...' : 'Track My Order'}</span>
              </button>
            </form>

            <p className="text-[11px] text-[#7F8594]">
              Privacy protected: Your full address, phone number, and payment transaction ID are
              never shown publicly.
            </p>
          </section>

          {/* Results */}
          {searched && results.length === 0 ? (
            <section className="rounded-2xl border border-dashed border-[#CBD5E1] bg-white p-8 text-center space-y-2">
              <Package className="h-8 w-8 text-[#94A3B8] mx-auto" />
              <h4 className="text-sm font-bold text-[#14161A]">No Matching Orders Found</h4>
              <p className="text-xs text-[#7F8594] max-w-xs mx-auto">
                Double-check your 10-digit mobile number, email address, or Order ID. If you
                ordered recently, contact the seller on WhatsApp.
              </p>
            </section>
          ) : null}

          {results.map((order) => {
            const meta = ORDER_STATUS_META[order.status] ?? ORDER_STATUS_META.pending_confirmation;
            const inReturnFlow = isReturnStatus(order.status);
            const isCancelled = order.status === 'cancelled';
            const pipeline = inReturnFlow ? RETURN_PIPELINE : DELIVERY_PIPELINE;
            const currentStepIdx = pipeline.indexOf(order.status);

            const helpMsg =
              order.status === 'delivered'
                ? `RETURN / EXCHANGE REQUEST\n\nOrder ID: ${order.orderCode}\nProduct: ${order.productName} (${order.designNumber})\nColor/Size: ${order.color} · ${order.size}\n\nPlease help me with a return/exchange request.`
                : `ORDER STATUS HELP\n\nOrder ID: ${order.orderCode}\nProduct: ${order.productName} (${order.designNumber})\nCurrent Status: ${meta.label}\n\nPlease share an update on my order.`;
            const waHelpUrl = buildWhatsAppOrderUrl(sellerWhatsapp, helpMsg);

            return (
              <article
                key={order.id}
                className="rounded-2xl bg-white border border-[#E4E5EB] p-4 space-y-4"
              >
                {/* Header */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-xs font-bold text-[#1D2B4F]">
                        {order.orderCode}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopyText(order.orderCode, `code-${order.id}`, 'Order ID')}
                        className="text-[#7F8594] hover:text-[#1D2B4F]"
                        aria-label="Copy Order ID"
                      >
                        {copiedId === `code-${order.id}` ? (
                          <Check className="h-3.5 w-3.5 text-[#16A34A]" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                    <h4 className="mt-0.5 text-sm font-bold text-[#14161A] truncate">
                      {order.productName}
                    </h4>
                    <p className="text-xs text-[#555963] tabular-nums">
                      {order.shareCode ? `${order.shareCode} · ` : ''}
                      {order.color} · {order.size} · Qty {order.quantity}
                      {order.totalAmount > 0
                        ? ` · ${formatCurrencyPrice(order.totalAmount, order.currency) ?? order.totalAmount}`
                        : ''}
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-bold shrink-0 ${meta.className}`}
                  >
                    {isCancelled ? (
                      <XCircle className="h-3 w-3" />
                    ) : inReturnFlow ? (
                      <RotateCcw className="h-3 w-3" />
                    ) : order.status === 'delivered' ? (
                      <CheckCircle2 className="h-3 w-3" />
                    ) : (
                      <Clock className="h-3 w-3" />
                    )}
                    <span>{meta.label}</span>
                  </span>
                </div>

                {/* Progress Bar (Delivery or Return Pipeline) */}
                {!isCancelled ? (
                  <div className="space-y-2 rounded-xl bg-[#F8F8FA] border border-[#EFEFF4] p-3">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-[#555963]">
                      <span>{inReturnFlow ? 'Return / Refund Progress' : 'Delivery Progress'}</span>
                      <span className="tabular-nums text-[#7F8594]">
                        Placed {formatShortDate(order.createdAt)}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 pt-1">
                      {pipeline.map((step, idx) => {
                        const stepMeta = ORDER_STATUS_META[step];
                        const reached = currentStepIdx >= idx;
                        const active = currentStepIdx === idx;
                        return (
                          <div key={step} className="space-y-1">
                            <div
                              className={`h-1.5 rounded-full transition-colors ${
                                reached
                                  ? inReturnFlow
                                    ? 'bg-[#EA580C]'
                                    : 'bg-[#16A34A]'
                                  : 'bg-[#E4E5EB]'
                              }`}
                            />
                            <div
                              className={`text-[10px] leading-tight ${
                                active
                                  ? 'font-bold text-[#14161A]'
                                  : reached
                                    ? 'font-medium text-[#3A3E47]'
                                    : 'text-[#9CA3AF]'
                              }`}
                            >
                              {stepMeta.shortLabel}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3 py-2 text-xs text-[#B91C1C]">
                    This order was cancelled.
                    {order.statusNote ? ` Reason: ${order.statusNote}` : ''}
                  </div>
                )}

                {/* Shipping / Courier Details */}
                {order.courierName || order.trackingNumber || order.estimatedDelivery || order.statusNote || order.returnReason ? (
                  <div className="rounded-xl border border-[#E4E5EB] bg-[#FBFBFD] p-3 space-y-1.5 text-xs">
                    {order.courierName ? (
                      <div className="flex justify-between gap-2">
                        <span className="text-[#7F8594]">Courier</span>
                        <span className="font-semibold text-[#14161A]">{order.courierName}</span>
                      </div>
                    ) : null}
                    {order.trackingNumber ? (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#7F8594]">Tracking / AWB</span>
                        <span className="inline-flex items-center gap-1.5 font-mono font-bold text-[#1D2B4F]">
                          {order.trackingNumber}
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopyText(
                                order.trackingNumber!,
                                `awb-${order.id}`,
                                'Tracking number',
                              )
                            }
                            aria-label="Copy Tracking Number"
                          >
                            {copiedId === `awb-${order.id}` ? (
                              <Check className="h-3.5 w-3.5 text-[#16A34A]" />
                            ) : (
                              <Copy className="h-3.5 w-3.5 text-[#7F8594]" />
                            )}
                          </button>
                        </span>
                      </div>
                    ) : null}
                    {order.estimatedDelivery ? (
                      <div className="flex justify-between gap-2">
                        <span className="text-[#7F8594]">Expected Delivery</span>
                        <span className="font-semibold text-[#047857]">
                          {order.estimatedDelivery}
                        </span>
                      </div>
                    ) : null}
                    {order.returnReason ? (
                      <div className="pt-1 border-t border-[#EFEFF4] text-[#C2410C]">
                        <strong>Return Note:</strong> {order.returnReason}
                      </div>
                    ) : null}
                    {order.statusNote ? (
                      <div className="pt-1 border-t border-[#EFEFF4] text-[#3A3E47]">
                        <strong>Latest Update:</strong> {order.statusNote}
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {/* Timeline History */}
                {order.timeline.length > 0 ? (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold text-[#555963]">Status Updates</div>
                    <div className="space-y-1.5 pl-2 border-l-2 border-[#E4E5EB]">
                      {[...order.timeline].reverse().slice(0, 6).map((ev, i) => {
                        const evMeta = ORDER_STATUS_META[ev.status] ?? ORDER_STATUS_META.pending_confirmation;
                        return (
                          <div key={`${ev.at}-${i}`} className="pl-2.5 text-[11px]">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span className="font-semibold text-[#14161A]">{evMeta.label}</span>
                              <span className="text-[#9CA3AF] tabular-nums">
                                {formatShortDate(ev.at)}
                              </span>
                            </div>
                            {ev.note ? <p className="text-[#555963]">{ev.note}</p> : null}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : null}

                {/* Verified Review Tip for Delivered Orders */}
                {order.status === 'delivered' ? (
                  <div className="rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] px-3 py-2 text-[11px] font-medium text-[#047857]">
                    Delivered! Open this product and tap <strong>Rate Product</strong> using{' '}
                    <span className="font-mono font-bold">{order.orderCode}</span> and your mobile
                    number to post a verified review.
                  </div>
                ) : null}

                {/* Footer Info & WhatsApp Help / Return Request */}
                <div className="pt-2 border-t border-[#EFEFF4] flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11px] text-[#7F8594]">
                    {order.city}, {order.state} ·{' '}
                    {order.paymentMode === 'online'
                      ? order.paymentStatus === 'verified'
                        ? 'Online Paid (Verified)'
                        : 'Online (Verifying)'
                      : 'COD'}
                  </div>
                  <a
                    href={waHelpUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#16A34A] px-3 text-[11px] font-bold text-white hover:bg-[#15803D]"
                  >
                    {order.status === 'delivered' ? (
                      <RotateCcw className="h-3.5 w-3.5" />
                    ) : (
                      <MessageCircle className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {order.status === 'delivered' ? 'Request Return' : 'Order Help'}
                    </span>
                  </a>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
};
