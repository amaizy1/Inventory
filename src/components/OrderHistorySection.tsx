import React, { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Cloud,
  Copy,
  CreditCard,
  MessageCircle,
  Package,
  Trash2,
  XCircle,
} from 'lucide-react';
import { deleteOrderRecord, updateOrderRecord, updateOrderStatus } from '../db/catalogueDb';
import { deleteCloudOrder, updateCloudOrderStatus } from '../utils/cloudSync';
import type { OrderRecord, OrderStatus, VariantWithDetails } from '../types/catalogue';
import { formatPrice, formatShortDate } from '../utils/imageUtils';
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

const STATUS_META: Record<
  OrderStatus,
  { label: string; className: string; icon: typeof Clock }
> = {
  pending_confirmation: {
    label: 'Pending Confirmation',
    className: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]',
    icon: Clock,
  },
  confirmed: {
    label: 'Confirmed',
    className: 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]',
    icon: CheckCircle2,
  },
  cancelled: {
    label: 'Cancelled',
    className: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]',
    icon: XCircle,
  },
};

export const OrderHistorySection: React.FC<OrderHistorySectionProps> = ({
  orders,
  cloudOrderIds,
  cloudConnected = false,
  variantById,
  sellerWhatsapp,
  onNotify,
}) => {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | OrderStatus>('all');

  const filtered =
    filter === 'all' ? orders : orders.filter((o) => o.status === filter);

  const handleCopy = (text: string) => {
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text).then(
        () => onNotify('Order message copied.'),
        () => onNotify('Could not copy message.'),
      );
    }
  };

  const handleStatusChange = async (orderId: string, nextStatus: OrderStatus) => {
    const isCloud = cloudOrderIds?.has(orderId);
    try {
      if (isCloud) {
        await updateCloudOrderStatus(orderId, { status: nextStatus });
      }
      await updateOrderStatus(orderId, nextStatus).catch(() => {});
      onNotify(
        nextStatus === 'confirmed'
          ? 'Order marked as Confirmed.'
          : nextStatus === 'cancelled'
            ? 'Order marked as Cancelled.'
            : 'Order marked as Pending Confirmation.',
      );
    } catch {
      onNotify('Unable to update order status.');
    }
  };

  const handleTogglePaymentVerified = async (order: OrderRecord) => {
    const nextPaymentStatus = order.paymentStatus === 'verified' ? 'awaiting_verification' : 'verified';
    const isCloud = cloudOrderIds?.has(order.id);
    try {
      if (isCloud) {
        await updateCloudOrderStatus(order.id, { paymentStatus: nextPaymentStatus });
      }
      await updateOrderRecord(order.id, { paymentStatus: nextPaymentStatus }).catch(() => {});
      onNotify(
        nextPaymentStatus === 'verified'
          ? 'Payment marked as Verified.'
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
      if (isCloud) {
        await deleteCloudOrder(targetId);
      }
      await deleteOrderRecord(targetId).catch(() => {});
      onNotify('Order removed from history.');
    } catch {
      onNotify('Unable to delete order.');
    }
  };

  return (
    <section className="rounded-2xl bg-white border border-[#E4E5EB] p-5 space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-[#14161A] flex items-center gap-2">
            <Package className="h-4 w-4 text-[#1D2B4F]" />
            <span>Order History ({orders.length})</span>
          </h2>
          <p className="mt-0.5 text-xs text-[#7F8594]">
            {cloudConnected
              ? 'Live cloud orders from customers + local device orders.'
              : 'Connect Cloud Sync above to see orders from customers’ phones automatically.'}
          </p>
        </div>
      </div>

      {orders.length > 0 ? (
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {([
            { id: 'all', label: 'All' },
            { id: 'pending_confirmation', label: 'Pending' },
            { id: 'confirmed', label: 'Confirmed' },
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
          No orders yet. Tap <strong>Buy Now</strong> on any product to create a WhatsApp order.
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#D4D7DF] bg-[#F8F8FA] px-4 py-5 text-center text-xs text-[#7F8594]">
          No orders with this status.
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((order) => {
            const liveVariant = variantById.get(order.variantId);
            const meta = STATUS_META[order.status] ?? STATUS_META.pending_confirmation;
            const StatusIcon = meta.icon;
            const waUrl = buildWhatsAppOrderUrl(
              order.sellerWhatsappNumber || sellerWhatsapp,
              order.messageText,
            );
            const addressParts = [
              order.houseFlatNumber,
              order.areaLocality,
              order.deliveryAddress,
            ]
              .filter(Boolean)
              .join(', ');

            return (
              <div
                key={order.id}
                className="rounded-xl border border-[#E4E5EB] bg-[#FBFBFD] p-3 space-y-2.5"
              >
                <div className="flex gap-2.5 items-start">
                  <div className="h-16 w-12 shrink-0 overflow-hidden rounded-lg bg-[#EFEFF3] border border-[#E4E5EB]">
                    <BlobImage
                      blob={liveVariant?.coverPhoto?.blob}
                      alt={order.productName}
                      colorHex={liveVariant?.colorHex}
                      className="h-full w-full"
                    />
                  </div>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-[#14161A] tabular-nums">
                        {order.shareCode ? `${order.shareCode} · ` : ''}
                        {order.designNumber}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold whitespace-nowrap ${meta.className}`}
                      >
                        <StatusIcon className="h-3 w-3" />
                        {meta.label}
                      </span>
                    </div>
                    <p className="text-xs font-medium text-[#3A3E47] truncate">
                      {order.productName}
                    </p>
                    <p className="text-[11px] text-[#555963] tabular-nums">
                      {order.color} · {order.size} · Qty {order.quantity}
                      {order.totalAmount > 0 ? ` · ${formatPrice(order.totalAmount)}` : ''}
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

                <div className="rounded-lg bg-white border border-[#EFEFF4] px-2.5 py-2 text-[11px] text-[#3A3E47] space-y-1">
                  <p className="font-semibold text-[#14161A]">
                    {order.customerName} · {order.mobileNumber}
                  </p>
                  <p className="text-[#555963]">
                    {addressParts}, {order.city}, {order.state} - {order.pinCode}
                  </p>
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
                    {order.paymentMode === 'online' && order.paidAmount && order.paidAmount > 0 ? (
                      <span className="text-[10px] font-semibold text-[#047857] tabular-nums">
                        Paid: {formatPrice(order.paidAmount)}
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[#16A34A] px-2.5 text-[11px] font-bold text-white hover:bg-[#15803D]"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    <span>WhatsApp</span>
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
                        {order.paymentStatus === 'verified' ? 'Unverify Pay' : 'Verify Pay'}
                      </span>
                    </button>
                  ) : null}

                  {order.status !== 'confirmed' ? (
                    <button
                      type="button"
                      onClick={() => void handleStatusChange(order.id, 'confirmed')}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 text-[11px] font-semibold text-[#047857]"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Confirm</span>
                    </button>
                  ) : null}

                  {order.status !== 'cancelled' ? (
                    <button
                      type="button"
                      onClick={() => void handleStatusChange(order.id, 'cancelled')}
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
        message="This will remove this order record from local Order History."
        confirmLabel="Delete Order"
        cancelLabel="Cancel"
        destructive
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setConfirmDeleteId(null)}
      />
    </section>
  );
};
