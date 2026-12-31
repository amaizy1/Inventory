import React, { useState } from 'react';
import {
  Building2,
  Check,
  Copy,
  CreditCard,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import { saveSellerSettings } from '../db/catalogueDb';
import type { PaymentMethodConfig, PaymentMethodType, SellerSettings } from '../types/catalogue';
import { createId } from '../utils/imageUtils';
import { copyTextSafe } from '../utils/shareUtils';
import { ConfirmDialog } from './ConfirmDialog';

interface PaymentMethodsSettingsSectionProps {
  sellerSettings: SellerSettings;
  onSellerSettingsChange: (next: SellerSettings) => void;
  onNotify: (message: string) => void;
}

interface DraftState {
  id: string | null;
  type: PaymentMethodType;
  label: string;
  upiId: string;
  accountHolder: string;
  bankName: string;
  accountNumber: string;
  ifscCode: string;
  branch: string;
  note: string;
  enabled: boolean;
}

function emptyDraft(type: PaymentMethodType): DraftState {
  return {
    id: null,
    type,
    label: '',
    upiId: '',
    accountHolder: '',
    bankName: '',
    accountNumber: '',
    ifscCode: '',
    branch: '',
    note: '',
    enabled: true,
  };
}

function draftFromConfig(item: PaymentMethodConfig): DraftState {
  return {
    id: item.id,
    type: item.type,
    label: item.label || '',
    upiId: item.upiId || '',
    accountHolder: item.accountHolder || '',
    bankName: item.bankName || '',
    accountNumber: item.accountNumber || '',
    ifscCode: item.ifscCode || '',
    branch: item.branch || '',
    note: item.note || '',
    enabled: item.enabled,
  };
}

export const PaymentMethodsSettingsSection: React.FC<PaymentMethodsSettingsSectionProps> = ({
  sellerSettings,
  onSellerSettingsChange,
  onNotify,
}) => {
  const [draft, setDraft] = useState<DraftState | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<PaymentMethodConfig | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const methods = sellerSettings.paymentMethods ?? [];
  const codEnabled = sellerSettings.codEnabled !== false;
  const onlineEnabled = sellerSettings.onlinePaymentEnabled !== false;
  const includeInLink = sellerSettings.includePaymentsInLink !== false;

  const persist = async (next: SellerSettings, notice: string) => {
    setSaving(true);
    try {
      await saveSellerSettings(next);
      onSellerSettingsChange(next);
      onNotify(notice);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save payment settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleCod = async (checked: boolean) => {
    if (!checked && !onlineEnabled) {
      onNotify('Keep at least one payment option enabled (COD or Online Payment).');
      return;
    }
    await persist({ ...sellerSettings, codEnabled: checked }, checked ? 'COD enabled.' : 'COD turned off.');
  };

  const handleToggleOnline = async (checked: boolean) => {
    if (!checked && !codEnabled) {
      onNotify('Keep at least one payment option enabled (COD or Online Payment).');
      return;
    }
    await persist(
      { ...sellerSettings, onlinePaymentEnabled: checked },
      checked ? 'Online payment enabled.' : 'Online payment turned off.',
    );
  };

  const handleToggleIncludeInLink = async (checked: boolean) => {
    await persist(
      { ...sellerSettings, includePaymentsInLink: checked },
      checked
        ? 'Active UPI/Bank details will be included in newly generated share links.'
        : 'Share links will stay extra short (without embedded payment accounts).',
    );
  };

  const handleToggleMethodEnabled = async (item: PaymentMethodConfig) => {
    const nextMethods = methods.map((m) =>
      m.id === item.id ? { ...m, enabled: !m.enabled } : m,
    );
    await persist(
      { ...sellerSettings, paymentMethods: nextMethods },
      !item.enabled ? `${item.label || item.type.toUpperCase()} enabled.` : `${item.label || item.type.toUpperCase()} hidden from customers.`,
    );
  };

  const handleCopySummary = async (item: PaymentMethodConfig) => {
    const text =
      item.type === 'upi'
        ? [item.label, item.upiId ? `UPI ID: ${item.upiId}` : '', item.accountHolder ? `Name: ${item.accountHolder}` : '']
            .filter(Boolean)
            .join('\n')
        : [
            item.label || item.bankName,
            item.bankName ? `Bank: ${item.bankName}` : '',
            item.accountHolder ? `A/C Holder: ${item.accountHolder}` : '',
            item.accountNumber ? `A/C No: ${item.accountNumber}` : '',
            item.ifscCode ? `IFSC: ${item.ifscCode}` : '',
            item.branch ? `Branch: ${item.branch}` : '',
          ]
            .filter(Boolean)
            .join('\n');
    const ok = await copyTextSafe(text);
    if (ok) {
      setCopiedId(item.id);
      window.setTimeout(() => setCopiedId((prev) => (prev === item.id ? null : prev)), 1800);
      onNotify('Payment details copied.');
    }
  };

  const handleSaveDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    setFormError(null);

    if (draft.type === 'upi') {
      const cleanUpi = draft.upiId.trim();
      if (!cleanUpi || !/^[\w.\-]{2,}@[a-zA-Z0-9.\-]{2,}$/.test(cleanUpi)) {
        setFormError('Enter a valid UPI ID (e.g. yourname@okhdfcbank or 9876543210@ybl).');
        return;
      }
      const config: PaymentMethodConfig = {
        id: draft.id ?? createId(),
        type: 'upi',
        label: draft.label.trim() || 'UPI Payment',
        enabled: draft.enabled,
        upiId: cleanUpi,
        accountHolder: draft.accountHolder.trim() || undefined,
        note: draft.note.trim() || undefined,
      };
      const nextMethods = draft.id
        ? methods.map((m) => (m.id === draft.id ? config : m))
        : [...methods, config];
      await persist(
        { ...sellerSettings, paymentMethods: nextMethods },
        draft.id ? 'UPI details updated.' : 'UPI payment method added.',
      );
      setDraft(null);
      return;
    }

    const cleanBank = draft.bankName.trim();
    const cleanHolder = draft.accountHolder.trim();
    const cleanAcc = draft.accountNumber.replace(/\s+/g, '');
    const cleanIfsc = draft.ifscCode.trim().toUpperCase().replace(/\s+/g, '');

    if (!cleanBank) {
      setFormError('Bank name is required.');
      return;
    }
    if (!cleanHolder) {
      setFormError('Account holder name is required.');
      return;
    }
    if (!/^\d{6,24}$/.test(cleanAcc)) {
      setFormError('Enter a valid bank account number (digits only).');
      return;
    }
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(cleanIfsc)) {
      setFormError('Enter a valid 11-character IFSC code (e.g. HDFC0001234).');
      return;
    }

    const config: PaymentMethodConfig = {
      id: draft.id ?? createId(),
      type: 'bank',
      label: draft.label.trim() || cleanBank,
      enabled: draft.enabled,
      bankName: cleanBank,
      accountHolder: cleanHolder,
      accountNumber: cleanAcc,
      ifscCode: cleanIfsc,
      branch: draft.branch.trim() || undefined,
      note: draft.note.trim() || undefined,
    };

    const nextMethods = draft.id
      ? methods.map((m) => (m.id === draft.id ? config : m))
      : [...methods, config];
    await persist(
      { ...sellerSettings, paymentMethods: nextMethods },
      draft.id ? 'Bank account updated.' : 'Bank account added.',
    );
    setDraft(null);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const nextMethods = methods.filter((m) => m.id !== deleteTarget.id);
    await persist({ ...sellerSettings, paymentMethods: nextMethods }, 'Payment method deleted.');
    if (draft?.id === deleteTarget.id) setDraft(null);
    setDeleteTarget(null);
  };

  return (
    <section className="rounded-2xl bg-white border border-[#E4E5EB] p-5 space-y-4">
      <div>
        <h2 className="text-sm font-bold text-[#14161A] flex items-center gap-2">
          <CreditCard className="h-4 w-4 text-[#1D2B4F]" />
          <span>Payment Settings (COD, UPI &amp; Bank)</span>
        </h2>
        <p className="mt-1 text-xs text-[#7F8594]">
          Add multiple UPI IDs and Bank Accounts. Customers can choose COD or Online Payment on
          the order form and enter their UTR / Transaction ID for your verification.
        </p>
      </div>

      {/* Mode Toggles */}
      <div className="space-y-2">
        <label className="flex items-center justify-between gap-3 rounded-xl bg-[#F8F8FA] border border-[#E4E5EB] px-3 py-2.5 cursor-pointer">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[#14161A]">Cash on Delivery (COD)</div>
            <div className="text-[11px] text-[#7F8594]">
              Allow customers to pay cash when delivered.
            </div>
          </div>
          <input
            type="checkbox"
            checked={codEnabled}
            disabled={saving}
            onChange={(e) => void handleToggleCod(e.target.checked)}
            className="h-4 w-4 accent-[#1D2B4F] shrink-0"
          />
        </label>

        <label className="flex items-center justify-between gap-3 rounded-xl bg-[#F8F8FA] border border-[#E4E5EB] px-3 py-2.5 cursor-pointer">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[#14161A]">Online Payment (UPI / Bank)</div>
            <div className="text-[11px] text-[#7F8594]">
              Show your active UPI / Bank accounts and Transaction ID fields.
            </div>
          </div>
          <input
            type="checkbox"
            checked={onlineEnabled}
            disabled={saving}
            onChange={(e) => void handleToggleOnline(e.target.checked)}
            className="h-4 w-4 accent-[#1D2B4F] shrink-0"
          />
        </label>

        <label className="flex items-center justify-between gap-3 rounded-xl bg-[#F8F8FA] border border-[#E4E5EB] px-3 py-2.5 cursor-pointer">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[#14161A]">
              Include Active Accounts in Shared Order Links
            </div>
            <div className="text-[11px] text-[#7F8594]">
              Lets customers see your active UPI/Bank details on their phone without a database.
            </div>
          </div>
          <input
            type="checkbox"
            checked={includeInLink}
            disabled={saving}
            onChange={(e) => void handleToggleIncludeInLink(e.target.checked)}
            className="h-4 w-4 accent-[#1D2B4F] shrink-0"
          />
        </label>
      </div>

      {/* Add Buttons */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => {
            setDraft(emptyDraft('upi'));
            setFormError(null);
          }}
          className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#1D2B4F] px-3 text-xs font-bold text-white hover:bg-[#15203B]"
        >
          <Plus className="h-4 w-4" />
          <span>Add UPI ID</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setDraft(emptyDraft('bank'));
            setFormError(null);
          }}
          className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#1D2B4F]/30 bg-[#EEF2FF] px-3 text-xs font-bold text-[#1D2B4F] hover:bg-[#E0E7FF]"
        >
          <Plus className="h-4 w-4" />
          <span>Add Bank Account</span>
        </button>
      </div>

      {/* Inline Add / Edit Form */}
      {draft ? (
        <form
          onSubmit={(e) => void handleSaveDraft(e)}
          className="rounded-xl border border-[#1D2B4F]/25 bg-[#F8F9FC] p-3.5 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold text-[#1D2B4F] flex items-center gap-1.5">
              {draft.type === 'upi' ? (
                <Smartphone className="h-4 w-4" />
              ) : (
                <Building2 className="h-4 w-4" />
              )}
              <span>
                {draft.id ? 'Edit' : 'New'} {draft.type === 'upi' ? 'UPI Account' : 'Bank Account'}
              </span>
            </h3>
            <button
              type="button"
              onClick={() => {
                setDraft(null);
                setFormError(null);
              }}
              className="flex h-8 w-8 items-center justify-center rounded-full text-[#555963] hover:bg-white"
              aria-label="Close form"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[#555963] mb-1">
              Label / Title (shown to customer)
            </label>
            <input
              type="text"
              value={draft.label}
              onChange={(e) => setDraft({ ...draft, label: e.target.value })}
              placeholder={draft.type === 'upi' ? 'e.g. Store GPay / PhonePe' : 'e.g. HDFC Business A/C'}
              className="w-full min-h-[42px] rounded-xl border border-[#D4D7DF] bg-white px-3 text-sm text-[#14161A] focus:border-[#1D2B4F] focus:outline-none"
            />
          </div>

          {draft.type === 'upi' ? (
            <>
              <div>
                <label className="block text-[11px] font-semibold text-[#555963] mb-1">
                  UPI ID <span className="text-[#B91C1C]">*</span>
                </label>
                <input
                  type="text"
                  autoCapitalize="none"
                  value={draft.upiId}
                  onChange={(e) => {
                    setDraft({ ...draft, upiId: e.target.value });
                    setFormError(null);
                  }}
                  placeholder="e.g. yourshop@okhdfcbank"
                  className="w-full min-h-[42px] rounded-xl border border-[#D4D7DF] bg-white px-3 font-mono text-sm font-semibold text-[#14161A] focus:border-[#1D2B4F] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#555963] mb-1">
                  Account / Payee Name
                </label>
                <input
                  type="text"
                  value={draft.accountHolder}
                  onChange={(e) => setDraft({ ...draft, accountHolder: e.target.value })}
                  placeholder="e.g. Royal Ethnic Studio"
                  className="w-full min-h-[42px] rounded-xl border border-[#D4D7DF] bg-white px-3 text-sm text-[#14161A] focus:border-[#1D2B4F] focus:outline-none"
                />
              </div>
            </>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-[#555963] mb-1">
                    Bank Name <span className="text-[#B91C1C]">*</span>
                  </label>
                  <input
                    type="text"
                    value={draft.bankName}
                    onChange={(e) => {
                      setDraft({ ...draft, bankName: e.target.value });
                      setFormError(null);
                    }}
                    placeholder="e.g. HDFC Bank"
                    className="w-full min-h-[42px] rounded-xl border border-[#D4D7DF] bg-white px-3 text-sm text-[#14161A] focus:border-[#1D2B4F] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#555963] mb-1">
                    Account Holder Name <span className="text-[#B91C1C]">*</span>
                  </label>
                  <input
                    type="text"
                    value={draft.accountHolder}
                    onChange={(e) => {
                      setDraft({ ...draft, accountHolder: e.target.value });
                      setFormError(null);
                    }}
                    placeholder="Full name as in bank"
                    className="w-full min-h-[42px] rounded-xl border border-[#D4D7DF] bg-white px-3 text-sm text-[#14161A] focus:border-[#1D2B4F] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-[#555963] mb-1">
                    Account Number <span className="text-[#B91C1C]">*</span>
                  </label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    value={draft.accountNumber}
                    onChange={(e) => {
                      setDraft({ ...draft, accountNumber: e.target.value.replace(/\D/g, '') });
                      setFormError(null);
                    }}
                    placeholder="Digits only"
                    className="w-full min-h-[42px] rounded-xl border border-[#D4D7DF] bg-white px-3 font-mono text-sm font-semibold text-[#14161A] focus:border-[#1D2B4F] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#555963] mb-1">
                    IFSC Code <span className="text-[#B91C1C]">*</span>
                  </label>
                  <input
                    type="text"
                    autoCapitalize="characters"
                    maxLength={11}
                    value={draft.ifscCode}
                    onChange={(e) => {
                      setDraft({
                        ...draft,
                        ifscCode: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''),
                      });
                      setFormError(null);
                    }}
                    placeholder="e.g. HDFC0001234"
                    className="w-full min-h-[42px] rounded-xl border border-[#D4D7DF] bg-white px-3 font-mono text-sm font-semibold text-[#14161A] focus:border-[#1D2B4F] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#555963] mb-1">
                  Branch (Optional)
                </label>
                <input
                  type="text"
                  value={draft.branch}
                  onChange={(e) => setDraft({ ...draft, branch: e.target.value })}
                  placeholder="e.g. Main Market Branch"
                  className="w-full min-h-[42px] rounded-xl border border-[#D4D7DF] bg-white px-3 text-sm text-[#14161A] focus:border-[#1D2B4F] focus:outline-none"
                />
              </div>
            </>
          )}

          <div>
            <label className="block text-[11px] font-semibold text-[#555963] mb-1">
              Payment Note (Optional)
            </label>
            <input
              type="text"
              value={draft.note}
              onChange={(e) => setDraft({ ...draft, note: e.target.value })}
              placeholder="e.g. Send screenshot on WhatsApp after paying"
              className="w-full min-h-[42px] rounded-xl border border-[#D4D7DF] bg-white px-3 text-sm text-[#14161A] focus:border-[#1D2B4F] focus:outline-none"
            />
          </div>

          {formError ? (
            <p className="rounded-lg bg-[#FEF2F2] border border-[#FECACA] px-3 py-2 text-xs font-medium text-[#B91C1C]">
              {formError}
            </p>
          ) : null}

          <div className="flex gap-2">
            <button
              type="submit"
              disabled={saving}
              className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#16A34A] px-3 text-xs font-bold text-white hover:bg-[#15803D] disabled:opacity-50"
            >
              <Check className="h-4 w-4" />
              <span>{draft.id ? 'Update Account' : 'Save Account'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setDraft(null);
                setFormError(null);
              }}
              className="min-h-[42px] rounded-xl border border-[#D4D7DF] bg-white px-4 text-xs font-semibold text-[#14161A]"
            >
              Cancel
            </button>
          </div>
        </form>
      ) : null}

      {/* Saved Methods List */}
      {methods.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#D4D7DF] bg-[#F8F8FA] px-4 py-5 text-center text-xs text-[#7F8594]">
          No UPI or Bank account added yet. Tap <strong>Add UPI ID</strong> or{' '}
          <strong>Add Bank Account</strong> above.
        </div>
      ) : (
        <div className="space-y-2.5">
          {methods.map((item) => (
            <div
              key={item.id}
              className={`rounded-xl border p-3.5 space-y-2.5 transition-colors ${
                item.enabled
                  ? 'border-[#E4E5EB] bg-[#FBFBFD]'
                  : 'border-dashed border-[#D4D7DF] bg-[#F3F4F6] opacity-75'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex items-start gap-2.5">
                  <div
                    className={`flex h-9 w-9 items-center justify-center rounded-xl shrink-0 ${
                      item.type === 'upi'
                        ? 'bg-[#ECFDF5] text-[#047857]'
                        : 'bg-[#EEF2FF] text-[#1D2B4F]'
                    }`}
                  >
                    {item.type === 'upi' ? (
                      <Smartphone className="h-4 w-4" />
                    ) : (
                      <Building2 className="h-4 w-4" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-bold text-[#14161A] truncate">
                        {item.label || (item.type === 'upi' ? 'UPI Account' : item.bankName)}
                      </span>
                      <span className="text-[10px] font-bold uppercase tracking-wide text-[#555963] bg-white border border-[#E4E5EB] px-1.5 py-0.5 rounded">
                        {item.type}
                      </span>
                      {!item.enabled ? (
                        <span className="text-[10px] font-bold text-[#B45309]">Hidden</span>
                      ) : null}
                    </div>
                    {item.type === 'upi' ? (
                      <div className="mt-0.5 text-xs text-[#3A3E47] space-y-0.5">
                        <p className="font-mono font-semibold break-all">{item.upiId}</p>
                        {item.accountHolder ? (
                          <p className="text-[11px] text-[#7F8594]">{item.accountHolder}</p>
                        ) : null}
                      </div>
                    ) : (
                      <div className="mt-0.5 text-[11px] text-[#3A3E47] space-y-0.5 tabular-nums">
                        <p className="font-semibold">{item.bankName}</p>
                        <p>
                          Holder: <span className="font-medium">{item.accountHolder}</span>
                        </p>
                        <p className="font-mono">
                          A/C: <strong>{item.accountNumber}</strong>
                        </p>
                        <p className="font-mono">
                          IFSC: <strong>{item.ifscCode}</strong>
                          {item.branch ? ` · ${item.branch}` : ''}
                        </p>
                      </div>
                    )}
                    {item.note ? (
                      <p className="mt-1 text-[11px] italic text-[#7F8594]">{item.note}</p>
                    ) : null}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleCopySummary(item)}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#D4D7DF] bg-white px-2.5 text-[11px] font-semibold text-[#14161A]"
                >
                  {copiedId === item.id ? (
                    <Check className="h-3.5 w-3.5 text-[#16A34A]" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>{copiedId === item.id ? 'Copied' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleToggleMethodEnabled(item)}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#D4D7DF] bg-white px-2.5 text-[11px] font-semibold text-[#14161A]"
                >
                  {item.enabled ? (
                    <EyeOff className="h-3.5 w-3.5 text-[#555963]" />
                  ) : (
                    <Eye className="h-3.5 w-3.5 text-[#047857]" />
                  )}
                  <span>{item.enabled ? 'Hide' : 'Show'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDraft(draftFromConfig(item));
                    setFormError(null);
                  }}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#D4D7DF] bg-white px-2.5 text-[11px] font-semibold text-[#1D2B4F]"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  <span>Edit</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(item)}
                  aria-label="Delete payment method"
                  className="ml-auto inline-flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-[#FECACA] bg-white text-[#B91C1C] hover:bg-[#FEF2F2]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete payment method?"
        message={`Remove "${deleteTarget?.label || deleteTarget?.upiId || deleteTarget?.bankName || 'this account'}" from your payment settings?`}
        confirmLabel="Delete"
        cancelLabel="Cancel"
        destructive
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </section>
  );
};
