import { formatCurrencyPrice } from './imageUtils';

export function digitsOnly(value: string): string {
  return value.replace(/\D/g, '');
}

/**
 * Normalizes a WhatsApp phone number to E.164 digits without "+".
 * If a 10-digit Indian mobile number is entered, automatically prepends "91".
 */
export function normalizeWhatsappNumber(raw: string): string {
  const digits = digitsOnly(raw);
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
  return digits;
}

export function isValidMobileNumber(raw: string): boolean {
  const digits = digitsOnly(raw);
  if (digits.length === 10) return /^[6-9]\d{9}$/.test(digits);
  if (digits.length === 11 && digits.startsWith('0')) return /^[6-9]\d{9}$/.test(digits.slice(1));
  if (digits.length === 12 && digits.startsWith('91')) return /^[6-9]\d{9}$/.test(digits.slice(2));
  return digits.length >= 10 && digits.length <= 15;
}

export function isValidPinCode(raw: string): boolean {
  return /^\d{6}$/.test(digitsOnly(raw));
}

export function formatCombinedAddress(parts: {
  houseFlatNumber: string;
  areaLocality: string;
  deliveryAddress: string;
}): string {
  const list = [
    parts.houseFlatNumber.trim(),
    parts.areaLocality.trim(),
    parts.deliveryAddress.trim(),
  ].filter(Boolean);
  // Deduplicate exact repeated segments case-insensitively
  const unique: string[] = [];
  for (const item of list) {
    if (!unique.some((u) => u.toLowerCase() === item.toLowerCase())) {
      unique.push(item);
    }
  }
  return unique.join(', ');
}

export interface OrderMessageInput {
  orderCode?: string;
  customerName: string;
  mobileNumber: string;
  whatsappNumber?: string;
  customerEmail?: string;
  deliveryAddress: string;
  houseFlatNumber: string;
  areaLocality: string;
  city: string;
  state: string;
  pinCode: string;
  designNumber?: string;
  printNumber: string;
  productName?: string;
  color: string;
  size: string;
  quantity: number;
  unitPrice: number;
  totalAmount: number;
  currency?: string;
  paymentMode?: 'cod' | 'online';
  paymentMethodType?: 'upi' | 'bank';
  paymentMethodLabel?: string;
  transactionId?: string;
  payerName?: string;
  paidAmount?: number;
  paymentDate?: string;
}

export function buildUpiDeepLink(params: {
  upiId: string;
  payeeName?: string;
  amount?: number;
  note?: string;
}): string {
  const query = new URLSearchParams();
  query.set('pa', params.upiId.trim());
  if (params.payeeName?.trim()) query.set('pn', params.payeeName.trim());
  if (params.amount && params.amount > 0) query.set('am', params.amount.toFixed(2));
  query.set('cu', 'INR');
  if (params.note?.trim()) query.set('tn', params.note.trim().slice(0, 60));
  return `upi://pay?${query.toString()}`;
}

export function buildOrderWhatsAppMessage(input: OrderMessageInput): string {
  const combinedAddress = formatCombinedAddress({
    houseFlatNumber: input.houseFlatNumber,
    areaLocality: input.areaLocality,
    deliveryAddress: input.deliveryAddress,
  });
  const currency = input.currency || 'INR';
  const priceLabel =
    input.unitPrice > 0
      ? (formatCurrencyPrice(input.unitPrice, currency) ?? `${input.unitPrice}`)
      : 'On Request';
  const totalLabel =
    input.totalAmount > 0
      ? (formatCurrencyPrice(input.totalAmount, currency) ?? `${input.totalAmount}`)
      : 'On Request';
  const waDisplay = input.whatsappNumber?.trim() || input.mobileNumber.trim();
  const printNo = input.printNumber.trim() || 'N/A';

  const lines: string[] = [
    'NEW CUSTOMER ORDER',
    '',
    input.orderCode?.trim() ? `Order ID: ${input.orderCode.trim()}` : '',
    'Product Photo: Original Product Image',
    `Print Number: ${printNo}`,
  ].filter((l, i, arr) => l !== '' || (i > 0 && arr[i - 1] !== ''));

  if (input.productName?.trim()) {
    lines.push(`Product Name: ${input.productName.trim()}`);
  }
  if (input.designNumber?.trim()) {
    lines.push(`Design Number: ${input.designNumber.trim()}`);
  }

  lines.push(
    `Customer Name: ${input.customerName.trim()}`,
    `WhatsApp Number: ${waDisplay}`,
  );

  if (
    input.mobileNumber.trim() &&
    digitsOnly(input.mobileNumber) !== digitsOnly(waDisplay)
  ) {
    lines.push(`Mobile Number: ${input.mobileNumber.trim()}`);
  }
  if (input.customerEmail?.trim()) {
    lines.push(`Email: ${input.customerEmail.trim()}`);
  }

  lines.push(
    `Full Address: ${combinedAddress}`,
    `City: ${input.city.trim()}`,
    `State: ${input.state.trim()}`,
    `PIN Code: ${digitsOnly(input.pinCode)}`,
    `Color: ${input.color.trim() || 'Not specified'}`,
    `Size: ${input.size.trim() || 'Not specified'}`,
    `Quantity: ${input.quantity}`,
    `Price: ${priceLabel}`,
    `Total Amount: ${totalLabel}`,
  );

  if (input.paymentMode === 'online') {
    const typeLabel =
      input.paymentMethodType === 'bank'
        ? 'Bank Transfer'
        : input.paymentMethodType === 'upi'
          ? 'UPI'
          : 'UPI / Bank';
    const methodDetail = input.paymentMethodLabel?.trim()
      ? `${input.paymentMethodLabel.trim()} (${typeLabel})`
      : typeLabel;
    lines.push('', `Payment Method: Online Payment - ${methodDetail}`);
    if (input.transactionId?.trim()) {
      lines.push(`Transaction ID / UTR: ${input.transactionId.trim()}`);
    } else {
      lines.push('Transaction ID / UTR: Pending (will share screenshot on WhatsApp)');
    }
    if (input.payerName?.trim()) {
      lines.push(`Paid By: ${input.payerName.trim()}`);
    }
    if (input.paidAmount && input.paidAmount > 0) {
      const paidLabel =
        formatCurrencyPrice(input.paidAmount, currency) ?? `${input.paidAmount}`;
      lines.push(`Amount Paid: ${paidLabel}`);
    }
    if (input.paymentDate?.trim()) {
      lines.push(`Payment Date: ${input.paymentDate.trim()}`);
    }
    lines.push('Payment Status: Awaiting Seller Verification');
  } else {
    lines.push('', 'Payment Method: Cash on Delivery (COD)');
  }

  lines.push('', 'Order Status: Awaiting Confirmation');

  return lines.join('\n');
}

export function buildWhatsAppOrderUrl(sellerRawNumber: string, message: string): string {
  const normalized = normalizeWhatsappNumber(sellerRawNumber);
  const encoded = encodeURIComponent(message);
  if (normalized) {
    return `https://wa.me/${normalized}?text=${encoded}`;
  }
  return `https://wa.me/?text=${encoded}`;
}

/** Opens WhatsApp cleanly via an anchor tag (avoids window.open popup blocking inside iframes/PWAs). */
export function openExternalLinkSafe(url: string): void {
  const a = document.createElement('a');
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}
