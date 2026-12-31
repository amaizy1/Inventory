import type { OrderStatus } from '../types/catalogue';

export interface OrderStatusMeta {
  label: string;
  shortLabel: string;
  className: string;
  dotColor: string;
  group: 'pending' | 'active' | 'delivered' | 'cancelled' | 'return';
}

export const ORDER_STATUS_META: Record<OrderStatus, OrderStatusMeta> = {
  pending_confirmation: {
    label: 'Pending Confirmation',
    shortLabel: 'Pending',
    className: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]',
    dotColor: '#D97706',
    group: 'pending',
  },
  confirmed: {
    label: 'Confirmed',
    shortLabel: 'Confirmed',
    className: 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]',
    dotColor: '#059669',
    group: 'active',
  },
  processing: {
    label: 'Packed / Processing',
    shortLabel: 'Packed',
    className: 'bg-[#EEF2FF] text-[#1D2B4F] border-[#C7D2FE]',
    dotColor: '#1D2B4F',
    group: 'active',
  },
  shipped: {
    label: 'Shipped',
    shortLabel: 'Shipped',
    className: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]',
    dotColor: '#2563EB',
    group: 'active',
  },
  out_for_delivery: {
    label: 'Out for Delivery',
    shortLabel: 'Out for Del.',
    className: 'bg-[#F0F9FF] text-[#0369A1] border-[#BAE6FD]',
    dotColor: '#0284C7',
    group: 'active',
  },
  delivered: {
    label: 'Delivered',
    shortLabel: 'Delivered',
    className: 'bg-[#ECFDF5] text-[#065F46] border-[#6EE7B7]',
    dotColor: '#047857',
    group: 'delivered',
  },
  cancelled: {
    label: 'Cancelled',
    shortLabel: 'Cancelled',
    className: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]',
    dotColor: '#DC2626',
    group: 'cancelled',
  },
  return_requested: {
    label: 'Return Requested',
    shortLabel: 'Return Req.',
    className: 'bg-[#FFF7ED] text-[#C2410C] border-[#FED7AA]',
    dotColor: '#EA580C',
    group: 'return',
  },
  return_approved: {
    label: 'Return Approved',
    shortLabel: 'Return OK',
    className: 'bg-[#FEFCE8] text-[#A16207] border-[#FEF08A]',
    dotColor: '#CA8A04',
    group: 'return',
  },
  returned: {
    label: 'Returned',
    shortLabel: 'Returned',
    className: 'bg-[#F3F4F6] text-[#374151] border-[#D1D5DB]',
    dotColor: '#4B5563',
    group: 'return',
  },
  refunded: {
    label: 'Refunded',
    shortLabel: 'Refunded',
    className: 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]',
    dotColor: '#16A34A',
    group: 'return',
  },
};

export const ALL_ORDER_STATUSES: OrderStatus[] = [
  'pending_confirmation',
  'confirmed',
  'processing',
  'shipped',
  'out_for_delivery',
  'delivered',
  'return_requested',
  'return_approved',
  'returned',
  'refunded',
  'cancelled',
];

export const DELIVERY_PIPELINE: OrderStatus[] = [
  'pending_confirmation',
  'confirmed',
  'processing',
  'shipped',
  'out_for_delivery',
  'delivered',
];

export const RETURN_PIPELINE: OrderStatus[] = [
  'return_requested',
  'return_approved',
  'returned',
  'refunded',
];

export function isReturnStatus(status: OrderStatus): boolean {
  return RETURN_PIPELINE.includes(status);
}

export function generateOrderCode(): string {
  const num = Math.floor(100000 + Math.random() * 900000);
  return `ORD-${num}`;
}

export function normalizeMobileForHash(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length >= 10) return digits.slice(-10);
  return digits;
}

export function normalizeEmailForHash(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidEmail(raw: string): boolean {
  const clean = raw.trim();
  if (!clean) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clean);
}

export async function sha256Hex(value: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(value);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const bytes = new Uint8Array(hashBuffer);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function buildCustomerStatusWhatsAppMessage(params: {
  orderCode?: string;
  productName: string;
  designNumber: string;
  status: OrderStatus;
  courierName?: string;
  trackingNumber?: string;
  estimatedDelivery?: string;
  statusNote?: string;
  returnReason?: string;
}): string {
  const meta = ORDER_STATUS_META[params.status] ?? ORDER_STATUS_META.pending_confirmation;
  const lines: string[] = [
    `ORDER UPDATE: ${meta.label.toUpperCase()}`,
    '',
    params.orderCode ? `Order ID: ${params.orderCode}` : '',
    `Product: ${params.productName} (${params.designNumber})`,
    `Status: ${meta.label}`,
    params.courierName?.trim() ? `Courier: ${params.courierName.trim()}` : '',
    params.trackingNumber?.trim() ? `Tracking No: ${params.trackingNumber.trim()}` : '',
    params.estimatedDelivery?.trim() ? `Expected Delivery: ${params.estimatedDelivery.trim()}` : '',
    params.returnReason?.trim() ? `Return Note: ${params.returnReason.trim()}` : '',
    params.statusNote?.trim() ? `Update: ${params.statusNote.trim()}` : '',
    '',
    'Track your order anytime using your Mobile Number or Email on our store.',
  ];
  return lines.filter((line, idx, arr) => {
    if (line !== '') return true;
    return idx > 0 && arr[idx - 1] !== '';
  }).join('\n');
}
