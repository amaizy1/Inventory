import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  HelpCircle,
  MessageCircle,
  Send,
  Trash2,
} from 'lucide-react';
import type { CustomerInquiryRecord, InquiryStatus } from '../types/catalogue';
import {
  buildInquiryReplyWhatsAppMessage,
  deleteCloudInquiry,
  INQUIRY_STATUS_META,
  INQUIRY_TOPIC_LABELS,
  replyToCloudInquiry,
} from '../utils/inquiries';
import { formatShortDate } from '../utils/imageUtils';
import { buildWhatsAppOrderUrl } from '../utils/whatsapp';

interface CustomerInquiriesSectionProps {
  inquiries: CustomerInquiryRecord[];
  cloudConnected: boolean;
  businessName?: string;
  onNotify: (message: string) => void;
}

type FilterKey = 'all' | InquiryStatus;

export const CustomerInquiriesSection: React.FC<CustomerInquiriesSectionProps> = ({
  inquiries,
  cloudConnected,
  businessName,
  onNotify,
}) => {
  const [filter, setFilter] = useState<FilterKey>('all');
  const [replyingId, setReplyingId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [replyStatus, setReplyStatus] = useState<InquiryStatus>('answered');
  const [savingId, setSavingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const counts = useMemo(() => {
    const out = { all: inquiries.length, open: 0, answered: 0, closed: 0 };
    for (const item of inquiries) {
      out[item.status] += 1;
    }
    return out;
  }, [inquiries]);

  const filtered = useMemo(() => {
    if (filter === 'all') return inquiries;
    return inquiries.filter((item) => item.status === filter);
  }, [inquiries, filter]);

  const openReplyEditor = (item: CustomerInquiryRecord) => {
    if (replyingId === item.id) {
      setReplyingId(null);
      return;
    }
    setReplyingId(item.id);
    setReplyText(item.sellerReply ?? '');
    setReplyStatus(item.status === 'closed' ? 'closed' : 'answered');
  };

  const handleSaveReply = async (item: CustomerInquiryRecord) => {
    const cleanReply = replyText.trim();
    if (replyStatus === 'answered' && !cleanReply) {
      onNotify('Please write an answer before sending.');
      return;
    }
    setSavingId(item.id);
    try {
      await replyToCloudInquiry(item, {
        status: replyStatus,
        sellerReply: cleanReply || undefined,
      });
      setReplyingId(null);
      onNotify(`Reply saved for ${item.ticketCode}. Customer can now track your answer.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save reply.');
    } finally {
      setSavingId(null);
    }
  };

  const handleQuickClose = async (item: CustomerInquiryRecord) => {
    setSavingId(item.id);
    try {
      await replyToCloudInquiry(item, {
        status: item.status === 'closed' ? 'open' : 'closed',
        sellerReply: item.sellerReply,
      });
      onNotify(
        item.status === 'closed'
          ? `${item.ticketCode} reopened.`
          : `${item.ticketCode} marked as closed.`,
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update status.');
    } finally {
      setSavingId(null);
    }
  };

  const handleDelete = async (item: CustomerInquiryRecord) => {
    setDeletingId(item.id);
    try {
      await deleteCloudInquiry(item.id);
      onNotify(`Deleted inquiry ${item.ticketCode}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to delete inquiry.');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <section className="rounded-2xl bg-white border border-[#E4E5EB] p-5 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-[#14161A] flex items-center gap-2">
            <HelpCircle className="h-4 w-4 text-[#1D2B4F]" />
            <span>Customer Questions ({counts.all})</span>
            {counts.open > 0 ? (
              <span className="rounded-full bg-[#FEF3C7] border border-[#FDE68A] px-2 py-0.5 text-[10px] font-bold text-[#B45309] tabular-nums">
                {counts.open} New
              </span>
            ) : null}
          </h2>
          <p className="mt-0.5 text-xs text-[#7F8594]">
            Questions sent from <strong>Ask Seller</strong>. Your reply updates live in the
            customer&apos;s <strong>Track Answer</strong> tab.
          </p>
        </div>
      </div>

      {!cloudConnected ? (
        <div className="rounded-xl bg-[#FFFBEB] border border-[#FDE68A] px-3.5 py-3 text-xs text-[#92400E]">
          Connect your Owner Google account in <strong>Cloud Sync</strong> above to view and reply
          to customer questions.
        </div>
      ) : (
        <>
          {/* Filter Tabs */}
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {(
              [
                { key: 'all', label: `All (${counts.all})` },
                { key: 'open', label: `Open (${counts.open})` },
                { key: 'answered', label: `Answered (${counts.answered})` },
                { key: 'closed', label: `Closed (${counts.closed})` },
              ] as const
            ).map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => setFilter(f.key)}
                className={`min-h-[34px] shrink-0 rounded-full border px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                  filter === f.key
                    ? 'border-[#14161A] bg-[#14161A] text-white'
                    : 'border-[#E4E5EB] bg-white text-[#555963] hover:border-[#1D2B4F]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {filtered.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#D4D7DF] bg-[#F8F8FA] p-6 text-center text-xs text-[#7F8594]">
              {inquiries.length === 0
                ? 'No customer questions yet.'
                : 'No questions match this filter.'}
            </div>
          ) : (
            <div className="space-y-3">
              {filtered.map((item) => {
                const statusMeta = INQUIRY_STATUS_META[item.status] ?? INQUIRY_STATUS_META.open;
                const isEditing = replyingId === item.id;
                const waText = buildInquiryReplyWhatsAppMessage({
                  ticketCode: item.ticketCode,
                  topic: item.topic,
                  question: item.question,
                  reply: item.sellerReply || replyText.trim() || 'We received your question.',
                  businessName,
                });

                return (
                  <article
                    key={item.id}
                    className="rounded-xl border border-[#E4E5EB] bg-[#F8F8FA] p-3.5 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="font-mono text-xs font-bold text-[#1D2B4F]">
                            {item.ticketCode}
                          </span>
                          <span className="text-[11px] font-semibold text-[#555963]">
                            {INQUIRY_TOPIC_LABELS[item.topic]}
                          </span>
                          {item.referenceCode ? (
                            <span className="font-mono text-[11px] text-[#7F8594]">
                              · {item.referenceCode}
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-0.5 text-xs font-bold text-[#14161A]">
                          {item.customerName} · {item.mobileNumber}
                        </p>
                        {item.customerEmail ? (
                          <p className="text-[11px] text-[#555963] truncate">
                            {item.customerEmail}
                          </p>
                        ) : null}
                        <p className="text-[10px] text-[#9CA3AF] tabular-nums mt-0.5">
                          {formatShortDate(item.createdAt)}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusMeta.className}`}
                      >
                        {item.status === 'answered' ? (
                          <CheckCircle2 className="h-3 w-3" />
                        ) : (
                          <Clock className="h-3 w-3" />
                        )}
                        {statusMeta.label}
                      </span>
                    </div>

                    <div className="rounded-lg bg-white border border-[#E4E5EB] px-3 py-2 text-xs text-[#14161A] whitespace-pre-wrap">
                      {item.question}
                    </div>

                    {item.sellerReply && !isEditing ? (
                      <div className="rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] px-3 py-2 text-xs text-[#064E3B] space-y-0.5">
                        <div className="text-[10px] font-bold uppercase tracking-wide text-[#047857]">
                          Your Reply
                        </div>
                        <p className="whitespace-pre-wrap">{item.sellerReply}</p>
                      </div>
                    ) : null}

                    {isEditing ? (
                      <div className="rounded-xl bg-white border border-[#C7D2FE] p-3 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <label className="text-xs font-bold text-[#1D2B4F]">
                            Write Answer
                          </label>
                          <select
                            value={replyStatus}
                            onChange={(e) => setReplyStatus(e.target.value as InquiryStatus)}
                            className="rounded-lg border border-[#D4D7DF] bg-white px-2 py-1 text-[11px] font-semibold text-[#14161A]"
                          >
                            <option value="answered">Answered</option>
                            <option value="open">Open</option>
                            <option value="closed">Closed</option>
                          </select>
                        </div>
                        <textarea
                          rows={3}
                          maxLength={1200}
                          value={replyText}
                          onChange={(e) => setReplyText(e.target.value)}
                          placeholder="Type your reply to the customer..."
                          className="w-full rounded-lg border border-[#D4D7DF] px-3 py-2 text-xs text-[#14161A] focus:border-[#1D2B4F] focus:outline-none resize-none"
                        />
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={savingId === item.id}
                            onClick={() => void handleSaveReply(item)}
                            className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#1D2B4F] px-3 text-xs font-bold text-white hover:bg-[#15203B] disabled:opacity-60"
                          >
                            <Send className="h-3.5 w-3.5" />
                            <span>{savingId === item.id ? 'Saving...' : 'Send Answer'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setReplyingId(null)}
                            className="min-h-[38px] rounded-lg border border-[#D4D7DF] bg-white px-3 text-xs font-semibold text-[#555963]"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : null}

                    {/* Actions */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openReplyEditor(item)}
                          className="min-h-[34px] inline-flex items-center gap-1 rounded-lg bg-[#1D2B4F] px-3 text-[11px] font-bold text-white hover:bg-[#15203B]"
                        >
                          <Send className="h-3 w-3" />
                          <span>{item.sellerReply ? 'Edit Reply' : 'Reply'}</span>
                        </button>
                        <a
                          href={buildWhatsAppOrderUrl(item.mobileNumber, waText)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[34px] inline-flex items-center gap-1 rounded-lg bg-[#16A34A] px-2.5 text-[11px] font-bold text-white hover:bg-[#15803D]"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          <span>WhatsApp</span>
                        </a>
                        <button
                          type="button"
                          disabled={savingId === item.id}
                          onClick={() => void handleQuickClose(item)}
                          className="min-h-[34px] rounded-lg border border-[#D4D7DF] bg-white px-2.5 text-[11px] font-semibold text-[#3A3E47] hover:bg-[#F3F4F8] disabled:opacity-50"
                        >
                          {item.status === 'closed' ? 'Reopen' : 'Close'}
                        </button>
                      </div>
                      <button
                        type="button"
                        disabled={deletingId === item.id}
                        onClick={() => void handleDelete(item)}
                        aria-label="Delete inquiry"
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#FECACA] bg-white text-[#B91C1C] hover:bg-[#FEF2F2] disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}
    </section>
  );
};
