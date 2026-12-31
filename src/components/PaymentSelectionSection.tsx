import React, { useState } from 'react';
import {
  AlertCircle,
  Banknote,
  Building2,
  Check,
  Copy,
  CreditCard,
  ExternalLink,
  Smartphone,
} from 'lucide-react';
import type { OrderPaymentMode, PaymentMethodConfig } from '../types/catalogue';
import { formatCurrencyPrice } from '../utils/imageUtils';
import { copyTextSafe } from '../utils/shareUtils';
import { buildUpiDeepLink } from '../utils/whatsapp';

interface PaymentSelectionSectionProps {
  codEnabled: boolean;
  onlinePaymentEnabled: boolean;
  paymentMethods: PaymentMethodConfig[];
  paymentMode: OrderPaymentMode;
  selectedMethodId: string;
  transactionId: string;
  payerName: string;
  paidAmount: string;
  paymentDate: string;
  totalAmount: number;
  currency: string;
  printNumber: string;
  onPaymentModeChange: (mode: OrderPaymentMode) => void;
  onSelectedMethodChange: (id: string) => void;
  onTransactionIdChange: (val: string) => void;
  onPayerNameChange: (val: string) => void;
  onPaidAmountChange: (val: string) => void;
  onPaymentDateChange: (val: string) => void;
  transactionIdError?: string;
  onNotify?: (msg: string) => void;
}

export const PaymentSelectionSection: React.FC<PaymentSelectionSectionProps> = ({
  codEnabled,
  onlinePaymentEnabled,
  paymentMethods,
  paymentMode,
  selectedMethodId,
  transactionId,
  payerName,
  paidAmount,
  paymentDate,
  totalAmount,
  currency,
  printNumber,
  onPaymentModeChange,
  onSelectedMethodChange,
  onTransactionIdChange,
  onPayerNameChange,
  onPaidAmountChange,
  onPaymentDateChange,
  transactionIdError,
  onNotify,
}) => {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const activeMethods = paymentMethods.filter((m) => m.enabled);
  const selectedMethod =
    activeMethods.find((m) => m.id === selectedMethodId) ?? activeMethods[0] ?? null;

  const handleCopy = async (key: string, value: string, label: string) => {
    const ok = await copyTextSafe(value);
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
      onNotify?.(`${label} copied.`);
    }
  };

  const handleCopyAllBank = async (m: PaymentMethodConfig) => {
    const text = [
      m.bankName ? `Bank: ${m.bankName}` : '',
      m.accountHolder ? `A/C Holder: ${m.accountHolder}` : '',
      m.accountNumber ? `A/C Number: ${m.accountNumber}` : '',
      m.ifscCode ? `IFSC: ${m.ifscCode}` : '',
      m.branch ? `Branch: ${m.branch}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    await handleCopy(`bank-all-${m.id}`, text, 'Bank details');
  };

  return (
    <section className="rounded-2xl bg-white border border-[#E4E5EB] p-4 space-y-3.5">
      <div className="flex items-center gap-2">
        <CreditCard className="h-4 w-4 text-[#1D2B4F]" />
        <h3 className="text-sm font-bold text-[#14161A]">Payment Method</h3>
      </div>

      {/* COD vs Online Toggle Cards */}
      <div className={`grid gap-2 ${codEnabled && onlinePaymentEnabled ? 'grid-cols-2' : 'grid-cols-1'}`}>
        {codEnabled ? (
          <button
            type="button"
            onClick={() => onPaymentModeChange('cod')}
            className={`rounded-xl border p-3 text-left transition-all ${
              paymentMode === 'cod'
                ? 'border-[#1D2B4F] bg-[#EEF2FF] ring-1 ring-[#1D2B4F]/20'
                : 'border-[#D4D7DF] bg-white hover:border-[#1D2B4F]/50'
            }`}
          >
            <div className="flex items-center gap-2">
              <Banknote
                className={`h-4 w-4 shrink-0 ${
                  paymentMode === 'cod' ? 'text-[#1D2B4F]' : 'text-[#555963]'
                }`}
              />
              <span className="text-xs font-bold text-[#14161A]">Cash on Delivery</span>
            </div>
            <p className="mt-1 text-[11px] text-[#555963] leading-snug">
              Pay when your order arrives.
            </p>
          </button>
        ) : null}

        {onlinePaymentEnabled ? (
          <button
            type="button"
            onClick={() => onPaymentModeChange('online')}
            className={`rounded-xl border p-3 text-left transition-all ${
              paymentMode === 'online'
                ? 'border-[#16A34A] bg-[#ECFDF5] ring-1 ring-[#16A34A]/25'
                : 'border-[#D4D7DF] bg-white hover:border-[#16A34A]/50'
            }`}
          >
            <div className="flex items-center gap-2">
              <Smartphone
                className={`h-4 w-4 shrink-0 ${
                  paymentMode === 'online' ? 'text-[#047857]' : 'text-[#555963]'
                }`}
              />
              <span className="text-xs font-bold text-[#14161A]">Online Pay</span>
            </div>
            <p className="mt-1 text-[11px] text-[#555963] leading-snug">
              UPI / Bank Transfer
            </p>
          </button>
        ) : null}
      </div>

      {/* Online Payment Details & Transaction Proof */}
      {paymentMode === 'online' && onlinePaymentEnabled ? (
        <div className="space-y-3 pt-0.5">
          {activeMethods.length === 0 ? (
            <div className="rounded-xl bg-[#FFFBEB] border border-[#FDE68A] p-3 text-xs text-[#92400E] leading-relaxed">
              Seller has not listed UPI / Bank details on this form yet. You can ask for payment
              details on WhatsApp, or enter your Transaction ID / UTR below if you already paid.
            </div>
          ) : (
            <div className="space-y-2.5">
              {/* Selector when multiple payment methods exist */}
              {activeMethods.length > 1 ? (
                <div>
                  <label className="block text-[11px] font-semibold text-[#555963] mb-1.5">
                    Select Payment Account
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {activeMethods.map((m) => {
                      const active = selectedMethod?.id === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => onSelectedMethodChange(m.id)}
                          className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors ${
                            active
                              ? 'border-[#1D2B4F] bg-[#1D2B4F] text-white'
                              : 'border-[#D4D7DF] bg-white text-[#3A3E47]'
                          }`}
                        >
                          {m.type === 'upi' ? (
                            <Smartphone className="h-3.5 w-3.5" />
                          ) : (
                            <Building2 className="h-3.5 w-3.5" />
                          )}
                          <span>{m.label || (m.type === 'upi' ? 'UPI' : m.bankName || 'Bank')}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {/* Selected Method Details Card */}
              {selectedMethod ? (
                <div className="rounded-xl border border-[#D4D7DF] bg-[#F8F9FC] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {selectedMethod.type === 'upi' ? (
                        <Smartphone className="h-4 w-4 text-[#047857] shrink-0" />
                      ) : (
                        <Building2 className="h-4 w-4 text-[#1D2B4F] shrink-0" />
                      )}
                      <span className="text-xs font-bold text-[#14161A] truncate">
                        {selectedMethod.label ||
                          (selectedMethod.type === 'upi' ? 'UPI Payment' : selectedMethod.bankName)}
                      </span>
                    </div>
                    <span className="text-[10px] font-bold uppercase text-[#555963] bg-white border border-[#E4E5EB] px-1.5 py-0.5 rounded shrink-0">
                      {selectedMethod.type}
                    </span>
                  </div>

                  {selectedMethod.type === 'upi' && selectedMethod.upiId ? (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 rounded-lg bg-white border border-[#E4E5EB] px-3 py-2">
                        <div className="min-w-0">
                          <div className="text-[10px] font-medium text-[#7F8594]">UPI ID</div>
                          <div className="font-mono text-xs font-bold text-[#14161A] break-all">
                            {selectedMethod.upiId}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            void handleCopy(`upi-${selectedMethod.id}`, selectedMethod.upiId!, 'UPI ID')
                          }
                          className="inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-lg border border-[#D4D7DF] bg-[#F8F8FA] px-2.5 text-[11px] font-semibold text-[#14161A]"
                        >
                          {copiedKey === `upi-${selectedMethod.id}` ? (
                            <Check className="h-3.5 w-3.5 text-[#16A34A]" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          <span>{copiedKey === `upi-${selectedMethod.id}` ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>

                      {selectedMethod.accountHolder ? (
                        <p className="text-[11px] text-[#555963]">
                          Payee Name:{' '}
                          <strong className="text-[#14161A]">{selectedMethod.accountHolder}</strong>
                        </p>
                      ) : null}

                      <a
                        href={buildUpiDeepLink({
                          upiId: selectedMethod.upiId,
                          payeeName: selectedMethod.accountHolder || selectedMethod.label,
                          amount: totalAmount > 0 ? totalAmount : undefined,
                          note: `Order ${printNumber}`,
                        })}
                        className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#1D2B4F] px-3 text-xs font-bold text-white hover:bg-[#15203B]"
                      >
                        <Smartphone className="h-4 w-4" />
                        <span>
                          Pay{' '}
                          {totalAmount > 0
                            ? `${formatCurrencyPrice(totalAmount, currency) ?? totalAmount} `
                            : ''}
                          via UPI App
                        </span>
                        <ExternalLink className="h-3.5 w-3.5 opacity-80" />
                      </a>
                    </div>
                  ) : (
                    <div className="space-y-1.5 text-xs">
                      <div className="rounded-lg bg-white border border-[#E4E5EB] p-2.5 space-y-1.5">
                        {selectedMethod.bankName ? (
                          <div className="flex justify-between gap-2">
                            <span className="text-[#7F8594]">Bank</span>
                            <span className="font-semibold text-[#14161A] text-right">
                              {selectedMethod.bankName}
                            </span>
                          </div>
                        ) : null}
                        {selectedMethod.accountHolder ? (
                          <div className="flex justify-between gap-2">
                            <span className="text-[#7F8594]">A/C Holder</span>
                            <span className="font-semibold text-[#14161A] text-right">
                              {selectedMethod.accountHolder}
                            </span>
                          </div>
                        ) : null}
                        {selectedMethod.accountNumber ? (
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[#7F8594]">A/C No.</span>
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono font-bold text-[#14161A]">
                                {selectedMethod.accountNumber}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleCopy(
                                    `acc-${selectedMethod.id}`,
                                    selectedMethod.accountNumber!,
                                    'Account number',
                                  )
                                }
                                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#D4D7DF] bg-[#F8F8FA] text-[#14161A]"
                                aria-label="Copy account number"
                              >
                                {copiedKey === `acc-${selectedMethod.id}` ? (
                                  <Check className="h-3.5 w-3.5 text-[#16A34A]" />
                                ) : (
                                  <Copy className="h-3 w-3" />
                                )}
                              </button>
                            </div>
                          </div>
                        ) : null}
                        {selectedMethod.ifscCode ? (
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[#7F8594]">IFSC</span>
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono font-bold text-[#14161A]">
                                {selectedMethod.ifscCode}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleCopy(
                                    `ifsc-${selectedMethod.id}`,
                                    selectedMethod.ifscCode!,
                                    'IFSC code',
                                  )
                                }
                                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#D4D7DF] bg-[#F8F8FA] text-[#14161A]"
                                aria-label="Copy IFSC"
                              >
                                {copiedKey === `ifsc-${selectedMethod.id}` ? (
                                  <Check className="h-3.5 w-3.5 text-[#16A34A]" />
                                ) : (
                                  <Copy className="h-3 w-3" />
                                )}
                              </button>
                            </div>
                          </div>
                        ) : null}
                        {selectedMethod.branch ? (
                          <div className="flex justify-between gap-2">
                            <span className="text-[#7F8594]">Branch</span>
                            <span className="font-medium text-[#14161A] text-right">
                              {selectedMethod.branch}
                            </span>
                          </div>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleCopyAllBank(selectedMethod)}
                        className="w-full min-h-[36px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#D4D7DF] bg-white px-3 text-xs font-semibold text-[#1D2B4F]"
                      >
                        {copiedKey === `bank-all-${selectedMethod.id}` ? (
                          <Check className="h-3.5 w-3.5 text-[#16A34A]" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {copiedKey === `bank-all-${selectedMethod.id}`
                            ? 'Copied All Bank Details'
                            : 'Copy All Bank Details'}
                        </span>
                      </button>
                    </div>
                  )}

                  {selectedMethod.note ? (
                    <p className="text-[11px] text-[#555963] leading-snug">
                      Note: {selectedMethod.note}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
          )}

          {/* Transaction Proof Fields */}
          <div className="rounded-xl border border-[#E4E5EB] bg-[#FBFBFD] p-3.5 space-y-2.5">
            <div>
              <h4 className="text-xs font-bold text-[#14161A]">
                Transaction Details (for Payment Confirmation)
              </h4>
              <p className="text-[11px] text-[#7F8594]">
                Enter UTR / Reference No. after paying so the seller can verify your payment.
              </p>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#555963] mb-1">
                Transaction ID / UTR / Ref No. <span className="text-[#B91C1C]">*</span>
              </label>
              <input
                type="text"
                value={transactionId}
                onChange={(e) => onTransactionIdChange(e.target.value)}
                placeholder="e.g. 436512345678 / UPI Ref No."
                className={`w-full min-h-[42px] rounded-xl border bg-white px-3 font-mono text-sm font-semibold text-[#14161A] focus:outline-none ${
                  transactionIdError
                    ? 'border-[#B91C1C] bg-[#FEF2F2]'
                    : 'border-[#D4D7DF] focus:border-[#1D2B4F]'
                }`}
              />
              {transactionIdError ? (
                <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-[#B91C1C]">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  <span>{transactionIdError}</span>
                </p>
              ) : null}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-[#555963] mb-1">
                  Amount Paid
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="any"
                  value={paidAmount}
                  onChange={(e) => onPaidAmountChange(e.target.value)}
                  placeholder={totalAmount > 0 ? String(totalAmount) : 'Amount'}
                  className="w-full min-h-[42px] rounded-xl border border-[#D4D7DF] bg-white px-3 font-mono text-sm font-semibold text-[#14161A] focus:border-[#1D2B4F] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#555963] mb-1">
                  Payment Date
                </label>
                <input
                  type="date"
                  value={paymentDate}
                  onChange={(e) => onPaymentDateChange(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-[#D4D7DF] bg-white px-2.5 text-xs font-semibold text-[#14161A] focus:border-[#1D2B4F] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#555963] mb-1">
                Paid By / Account Name (Optional)
              </label>
              <input
                type="text"
                value={payerName}
                onChange={(e) => onPayerNameChange(e.target.value)}
                placeholder="Name on GPay / Bank account"
                className="w-full min-h-[42px] rounded-xl border border-[#D4D7DF] bg-white px-3 text-sm text-[#14161A] focus:border-[#1D2B4F] focus:outline-none"
              />
            </div>

            <p className="text-[11px] text-[#B45309] leading-snug">
              Payment is verified manually by the seller — it is not auto-confirmed here.
            </p>
          </div>
        </div>
      ) : null}
    </section>
  );
};
