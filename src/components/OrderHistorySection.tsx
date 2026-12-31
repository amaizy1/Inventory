import React, { useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  Copy,
  CreditCard,
  MessageCircle,
  Package,
  RefreshCw,
  RotateCcw,
  Save,
  Trash2,
  Truck,
  XCircle,
} from 'lucide-react';
import { deleteOrderRecord, updateOrderRecord } from '../db/catalogueDb';
import {
  deleteCloudOrder,
  syncAllOrdersToTracking,
  updateCloudOrderProcess,
} from '../utils/cloudSync';
import type { OrderRecord, OrderStatus, VariantWithDetails } from '../types/catalogue';
import { formatCurrencyPrice, formatShortDate } from '../utils/imageUtils';
import {
  ALL_ORDER_STATUSES,
  buildCustomerStatusWhatsAppMessage,
  generateOrderCode,
  isReturnStatus,
  ORDER_STATUS_META,
} from '../utils/orderTracking';
import { buildWhatsAppOrderUrl } from '../utils/whatsapp';
import { BlobImage } from './BlobImage';
import { ConfirmDialog } from './ConfirmDialog';

interface OrderHistorySectionProps {
  orders: OrderRecord[];
  cloudOrderIds?: Set<string>;
  cloudConnected?: boolean;
  variantById: Map<string, VariantWithDetails>;
  sellerWhatsapp: string;
  onNotify: (message: string) => void;
}

type FilterKey =
  | 'all'
  | 'pending_confirmation'
  | 'confirmed'
  | 'processing'
  | 'shipped'
  | 'delivered'
  | 'returns'
  | 'cancelled';

export const OrderHistorySection: React.FC<OrderHistorySectionProps> = ({
  orders,
  cloudOrderIds,
  cloudConnected = false,
  variantById,
  sellerWhatsapp,
  onNotify,
}) => {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterKey>('all');
  const [editingOrderId, setEditingOrderId] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [syncingTracking, setSyncingTracking] = useState(false);

  // Per-order draft fields for delivery/return management
  const [draftStatus, setDraftStatus] = useState<OrderStatus>('pending_confirmation');
  const [draftCourier, setDraftCourier] = useState('');
  const [draftTrackingNo, setDraftTrackingNo] = useState('');
  const [draftEta, setDraftEta] = useState('');
  const [draftNote, setDraftNote] = useState('');
  const [draftReturnReason, setDraftReturnReason] = useState('');

  const filtered = orders.filter((o) => {
    if (filter === 'all') return true;
    if (filter === 'returns') return isReturnStatus(o.status);
    if (filter === 'shipped') return o.status === 'shipped' || o.status === 'out_for_delivery';
    return o.status === filter;
  });

  const openManagePanel = (order: OrderRecord) => {
    if (editingOrderId === order.id) {
      setEditingOrderId(null);
      return;
    }
    setEditingOrderId(order.id);
    setDraftStatus(order.status);
    setDraftCourier(order.courierName || '');
    setDraftTrackingNo(order.trackingNumber || '');
    setDraftEta(order.estimatedDelivery || '');
    setDraftNote(order.statusNote || '');
    setDraftReturnReason(order.returnReason || '');
  };

  const handleCopy = (text: string, label = 'Order message') => {
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text).then(
        () => onNotify(`${label} copied.`),
        () => onNotify('Could not copy message.'),
      );
    }
  };

  const handleSaveProcessUpdate = async (order: OrderRecord) => {
    setSavingId(order.id);
    const isCloud = cloudOrderIds?.has(order.id);
    try {
      const orderCode = order.orderCode?.trim() || generateOrderCode();
      const baseTimeline =
        Array.isArray(order.timeline) && order.timeline.length > 0
          ? [...order.timeline]
          : [{ status: order.status, at: order.createdAt }];
      const noteClean = draftNote.trim() || draftReturnReason.trim() || undefined;
      const last = baseTimeline[baseTimeline.length - 1];
      const nextTimeline =
        !last || last.status !== draftStatus || (noteClean && noteClean !== last.note)
          ? [...baseTimeline, { status: draftStatus, note: noteClean, at: new Date().toISOString() }].slice(-25)
          : baseTimeline;

      if (isCloud && cloudConnected) {
        await updateCloudOrderProcess(order, {
          status: draftStatus,
          courierName: draftCourier.trim(),
          trackingNumber: draftTrackingNo.trim(),
          estimatedDelivery: draftEta.trim(),
          statusNote: draftNote.trim(),
          returnReason: draftReturnReason.trim(),
        });
      }

      await updateOrderRecord(order.id, {
        orderCode,
        status: draftStatus,
        courierName: draftCourier.trim() || undefined,
        trackingNumber: draftTrackingNo.trim() || undefined,
        estimatedDelivery: draftEta.trim() || undefined,
        statusNote: draftNote.trim() || undefined,
        returnReason: draftReturnReason.trim() || undefined,
        timeline: nextTimeline,
      }).catch(() => {});

      setEditingOrderId(null);
      onNotify(
        isCloud && cloudConnected
          ? `Order updated (${ORDER_STATUS_META[draftStatus].label}) & synced live for customer tracking.`
          : `Order updated locally (${ORDER_STATUS_META[draftStatus].label}).`,
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update order.');
    } finally {
      setSavingId(null);
    }
  };

  const handleQuickStatus = async (order: OrderRecord, nextStatus: OrderStatus) => {
    const isCloud = cloudOrderIds?.has(order.id);
    try {
      if (isCloud && cloudConnected) {
        await updateCloudOrderProcess(order, { status: nextStatus });
      }
      await updateOrderRecord(order.id, { status: nextStatus }).catch(() => {});
      onNotify(`Order marked as ${ORDER_STATUS_META[nextStatus].label}.`);
    } catch {
      onNotify('Unable to update order status.');
    }
  };

  const handleTogglePaymentVerified = async (order: OrderRecord) => {
    const nextPaymentStatus =
      order.paymentStatus === 'verified' ? 'awaiting_verification' : 'verified';
    const isCloud = cloudOrderIds?.has(order.id);
    try {
      if (isCloud && cloudConnected) {
        await updateCloudOrderProcess(order, { paymentStatus: nextPaymentStatus });
      }
      await updateOrderRecord(order.id, { paymentStatus: nextPaymentStatus }).catch(() => {});
      onNotify(
        nextPaymentStatus === 'verified'
          ? 'Payment marked as Verified & updated on customer tracker.'
          : 'Payment marked as Awaiting Verification.',
      );
    } catch {
      onNotify('Unable to update payment status.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteId) return;
    const targetId = confirmDeleteId;
    setConfirmDeleteId(null);
    const isCloud = cloudOrderIds?.has(targetId);
    try {
      if (isCloud && cloudConnected) {
        await deleteCloudOrder(targetId);
      }
      await deleteOrderRecord(targetId).catch(() => {});
      onNotify('Order removed from history.');
    } catch {
      onNotify('Unable to delete order.');
    }
  };

  const handleSyncTrackingForOldOrders = async () => {
    setSyncingTracking(true);
    try {
      const count = await syncAllOrdersToTracking(orders);
      onNotify(`Synced ${count} order(s) to live Customer Tracking.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to sync tracking.');
    } finally {
      setSyncingTracking(false);
    }
  };

  return (
    <section className="rounded-2xl bg-white border border-[#E4E5EB] p-5 space-y-3.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-[#14161A] flex items-center gap-2">
            <Package className="h-4 w-4 text-[#1D2B4F]" />
            <span>Order Management ({orders.length})</span>
          </h2>
          <p className="mt-0.5 text-xs text-[#7F8594]">
            {cloudConnected
              ? 'Manage delivery, courier tracking, returns & refunds. Customers see updates live.'
              : 'Connect Online Store Sync above to manage live customer orders & tracking.'}
          </p>
        </div>
        {cloudConnected && orders.length > 0 ? (
          <button
            type="button"
            disabled={syncingTracking}
            onClick={() => void handleSyncTrackingForOldOrders()}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#D4D7DF] bg-[#F8F8FA] px-2.5 text-[11px] font-semibold text-[#1D2B4F] hover:bg-[#EEF2FF] disabled:opacity-50 shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncingTracking ? 'animate-spin' : ''}`} />
            <span>{syncingTracking ? 'Syncing...' : 'Sync Tracking'}</span>
          </button>
        ) : null}
      </div>

      {orders.length > 0 ? (
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {([
            { id: 'all', label: 'All' },
            { id: 'pending_confirmation', label: 'Pending' },
            { id: 'confirmed', label: 'Confirmed' },
            { id: 'processing', label: 'Packed' },
            { id: 'shipped', label: 'Shipped' },
            { id: 'delivered', label: 'Delivered' },
            { id: 'returns', label: 'Returns' },
            { id: 'cancelled', label: 'Cancelled' },
          ] as const).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`min-h-[32px] shrink-0 rounded-full border px-3 text-xs font-semibold transition-colors ${
                filter === tab.id
                  ? 'border-[#1D2B4F] bg-[#1D2B4F] text-white'
                  : 'border-[#E4E5EB] bg-[#F8F8FA] text-[#555963]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      ) : null}

      {orders.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#D4D7DF] bg-[#F8F8FA] px-4 py-6 text-center text-xs text-[#7F8594]">
          No orders yet. Customer orders will appear here automatically.
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#D4D7DF] bg-[#F8F8FA] px-4 py-5 text-center text-xs text-[#7F8594]">
          No orders with this status.
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((order) => {
            const liveVariant = variantById.get(order.variantId);
            const meta = ORDER_STATUS_META[order.status] ?? ORDER_STATUS_META.pending_confirmation;
            const isEditing = editingOrderId === order.id;
            const statusUpdateWaUrl = buildWhatsAppOrderUrl(
              order.whatsappNumber || order.mobileNumber || sellerWhatsapp,
              buildCustomerStatusWhatsAppMessage({
                orderCode: order.orderCode,
                productName: order.productName,
                designNumber: order.designNumber,
                status: order.status,
                courierName: order.courierName,
                trackingNumber: order.trackingNumber,
                estimatedDelivery: order.estimatedDelivery,
                statusNote: order.statusNote,
                returnReason: order.returnReason,
              }),
            );
            const addressParts = [
              order.houseFlatNumber,
              order.areaLocality,
              order.deliveryAddress,
            ]
              .filter(Boolean)
              .join(', ');
            const priceLabel = formatCurrencyPrice(order.totalAmount, order.currency || 'INR');

            return (
              <div
                key={order.id}
                className="rounded-xl border border-[#E4E5EB] bg-[#FBFBFD] p-3 space-y-2.5"
              >
                {/* Top Summary */}
                <div className="flex gap-2.5 items-start">
                  <div className="h-16 w-12 shrink-0 overflow-hidden rounded-lg bg-[#EFEFF3] border border-[#E4E5EB]">
                    <BlobImage
                      blob={liveVariant?.coverPhoto?.blob}
                      src={liveVariant?.coverPhoto?.imageUrl}
                      maxWidth={200}
                      alt={order.productName}
                      colorHex={liveVariant?.colorHex}
                      className="h-full w-full"
                    />
                  </div>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-[#14161A] tabular-nums">
                        {order.orderCode ? `${order.orderCode} · ` : ''}
                        {order.designNumber}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold whitespace-nowrap ${meta.className}`}
                      >
                        {isReturnStatus(order.status) ? (
                          <RotateCcw className="h-3 w-3" />
                        ) : order.status === 'shipped' || order.status === 'out_for_delivery' ? (
                          <Truck className="h-3 w-3" />
                        ) : null}
                        {meta.label}
                      </span>
                    </div>
                    <p className="text-xs font-medium text-[#3A3E47] truncate">
                      {order.productName}
                    </p>
                    <p className="text-[11px] text-[#555963] tabular-nums">
                      {order.color} · {order.size} · Qty {order.quantity}
                      {priceLabel ? ` · ${priceLabel}` : ''}
                    </p>
                    <p className="text-[11px] text-[#7F8594] tabular-nums flex items-center gap-1.5">
                      <span>{formatShortDate(order.createdAt)}</span>
                      {cloudOrderIds?.has(order.id) ? (
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#047857]">
                          <Cloud className="h-3 w-3" />
                          Cloud
                        </span>
                      ) : (
                        <span className="text-[10px] font-semibold text-[#9CA3AF]">Local</span>
                      )}
                    </p>
                  </div>
                </div>

                {/* Customer, Address & Payment */}
                <div className="rounded-lg bg-white border border-[#EFEFF4] px-2.5 py-2 text-[11px] text-[#3A3E47] space-y-1">
                  <p className="font-semibold text-[#14161A]">
                    {order.customerName} · {order.mobileNumber}
                    {order.customerEmail ? ` · ${order.customerEmail}` : ''}
                  </p>
                  <p className="text-[#555963]">
                    {addressParts}, {order.city}, {order.state} - {order.pinCode}
                  </p>
                  {order.courierName || order.trackingNumber || order.estimatedDelivery ? (
                    <p className="text-[11px] font-medium text-[#1D2B4F] pt-0.5">
                      <Truck className="h-3 w-3 inline mr-1 -mt-0.5" />
                      {[
                        order.courierName,
                        order.trackingNumber ? `AWB: ${order.trackingNumber}` : '',
                        order.estimatedDelivery ? `ETA: ${order.estimatedDelivery}` : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  ) : null}
                  {order.returnReason ? (
                    <p className="text-[11px] text-[#C2410C]">
                      <strong>Return:</strong> {order.returnReason}
                    </p>
                  ) : null}
                  {order.statusNote ? (
                    <p className="text-[11px] text-[#555963]">
                      <strong>Note:</strong> {order.statusNote}
                    </p>
                  ) : null}
                  <div className="pt-1 flex flex-wrap items-center gap-1.5 border-t border-[#F1F2F6]">
                    <span
                      className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${
                        order.paymentMode === 'online'
                          ? order.paymentStatus === 'verified'
                            ? 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
                            : 'bg-[#EEF2FF] text-[#1D2B4F] border-[#C7D2FE]'
                          : 'bg-[#F8F8FA] text-[#555963] border-[#E4E5EB]'
                      }`}
                    >
                      <CreditCard className="h-3 w-3" />
                      {order.paymentMode === 'online'
                        ? `Online${order.paymentMethodLabel ? ` · ${order.paymentMethodLabel}` : ''}${
                            order.paymentStatus === 'verified' ? ' (Paid Verified)' : ' (Verify Payment)'
                          }`
                        : 'Cash on Delivery (COD)'}
                    </span>
                    {order.paymentMode === 'online' && order.transactionId ? (
                      <span className="font-mono text-[10px] font-semibold text-[#14161A]">
                        UTR: {order.transactionId}
                      </span>
                    ) : null}
                  </div>
                </div>

                {/* Expandable Delivery & Return Processing Editor */}
                {isEditing ? (
                  <div className="rounded-xl border border-[#C7D2FE] bg-[#F5F7FF] p-3 space-y-2.5">
                    <div className="text-xs font-bold text-[#1D2B4F]">
                      Update Delivery / Return Process
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-semibold text-[#555963] mb-1">
                          Order Status
                        </label>
                        <select
                          value={draftStatus}
                          onChange={(e) => setDraftStatus(e.target.value as OrderStatus)}
                          className="w-full min-h-[38px] rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-xs font-semibold text-[#14161A] focus:border-[#1D2B4F] focus:outline-none"
                        >
                          {ALL_ORDER_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {ORDER_STATUS_META[st].label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-[#555963] mb-1">
                          Expected Delivery Date
                        </label>
                        <input
                          type="date"
                          value={draftEta}
                          onChange={(e) => setDraftEta(e.target.value)}
                          className="w-full min-h-[38px] rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-xs text-[#14161A] focus:border-[#1D2B4F] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-semibold text-[#555963] mb-1">
                          Courier Name
                        </label>
                        <input
                          type="text"
                          value={draftCourier}
                          onChange={(e) => setDraftCourier(e.target.value)}
                          placeholder="e.g. Delhivery, BlueDart, India Post"
                          className="w-full min-h-[38px] rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-xs text-[#14161A] focus:border-[#1D2B4F] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-[#555963] mb-1">
                          Tracking / AWB Number
                        </label>
                        <input
                          type="text"
                          value={draftTrackingNo}
                          onChange={(e) => setDraftTrackingNo(e.target.value)}
                          placeholder="e.g. DLV123456789"
                          className="w-full min-h-[38px] rounded-lg border border-[#CBD5E1] bg-white px-2.5 font-mono text-xs text-[#14161A] focus:border-[#1D2B4F] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-[#555963] mb-1">
                        Status Update Note (shown to customer)
                      </label>
                      <input
                        type="text"
                        value={draftNote}
                        onChange={(e) => setDraftNote(e.target.value)}
                        placeholder="e.g. Dispatched from Jaipur warehouse"
                        className="w-full min-h-[38px] rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-xs text-[#14161A] focus:border-[#1D2B4F] focus:outline-none"
                      />
                    </div>

                    {isReturnStatus(draftStatus) ? (
                      <div>
                        <label className="block text-[11px] font-semibold text-[#C2410C] mb-1">
                          Return / Refund Note
                        </label>
                        <input
                          type="text"
                          value={draftReturnReason}
                          onChange={(e) => setDraftReturnReason(e.target.value)}
                          placeholder="e.g. Size exchange pickup scheduled / Refund sent"
                          className="w-full min-h-[38px] rounded-lg border border-[#FDBA74] bg-white px-2.5 text-xs text-[#14161A] focus:border-[#EA580C] focus:outline-none"
                        />
                      </div>
                    ) : null}

                    <div className="flex gap-2 pt-1">
                      <button
                        type="button"
                        disabled={savingId === order.id}
                        onClick={() => void handleSaveProcessUpdate(order)}
                        className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#1D2B4F] px-3 text-xs font-bold text-white hover:bg-[#15203B] disabled:opacity-50"
                      >
                        <Save className="h-3.5 w-3.5" />
                        <span>
                          {savingId === order.id ? 'Updating...' : 'Save & Update Tracker'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingOrderId(null)}
                        className="min-h-[40px] rounded-lg border border-[#D4D7DF] bg-white px-3 text-xs font-semibold text-[#555963]"
                      >
                        Close
                      </button>
                    </div>
                  </div>
                ) : null}

                {/* Action Buttons */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openManagePanel(order)}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[#1D2B4F] px-2.5 text-[11px] font-bold text-white hover:bg-[#15203B]"
                  >
                    <Truck className="h-3.5 w-3.5" />
                    <span>Manage</span>
                    {isEditing ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>

                  <a
                    href={statusUpdateWaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[#16A34A] px-2.5 text-[11px] font-bold text-white hover:bg-[#15803D]"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    <span>Notify</span>
                  </a>

                  <button
                    type="button"
                    onClick={() => handleCopy(order.messageText)}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#D4D7DF] bg-white px-2.5 text-[11px] font-semibold text-[#14161A]"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copy</span>
                  </button>

                  {order.paymentMode === 'online' ? (
                    <button
                      type="button"
                      onClick={() => void handleTogglePaymentVerified(order)}
                      className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg border px-2.5 text-[11px] font-semibold ${
                        order.paymentStatus === 'verified'
                          ? 'border-[#C7D2FE] bg-[#EEF2FF] text-[#1D2B4F]'
                          : 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]'
                      }`}
                    >
                      <CreditCard className="h-3.5 w-3.5" />
                      <span>
                        {order.paymentStatus === 'verified' ? 'Unverify' : 'Verify Pay'}
                      </span>
                    </button>
                  ) : null}

                  {order.status === 'pending_confirmation' ? (
                    <button
                      type="button"
                      onClick={() => void handleQuickStatus(order, 'confirmed')}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 text-[11px] font-semibold text-[#047857]"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Confirm</span>
                    </button>
                  ) : null}

                  {order.status !== 'cancelled' && !isReturnStatus(order.status) && order.status !== 'delivered' ? (
                    <button
                      type="button"
                      onClick={() => void handleQuickStatus(order, 'cancelled')}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-2.5 text-[11px] font-semibold text-[#B91C1C]"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      <span>Cancel</span>
                    </button>
                  ) : null}

                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(order.id)}
                    aria-label="Delete order"
                    className="ml-auto inline-flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-[#FECACA] bg-white text-[#B91C1C] hover:bg-[#FEF2F2]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmDeleteId)}
        title="Delete this order?"
        message="This will remove this order record from Order History and customer tracking."
        confirmLabel="Delete Order"
        cancelLabel="Cancel"
        destructive
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setConfirmDeleteId(null)}
      />
    </section>
  );
};
