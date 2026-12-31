import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Globe,
  Plus,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  DesignVariant,
  GarmentDetails,
  MainDesign,
  ProductSeoData,
} from '../types/catalogue';
import { getPublicStoreOrigin } from '../utils/shareUtils';
import {
  generateProductSeo,
  scoreProductSeo,
  SEO_LIMITS,
  slugifySeo,
} from '../utils/seo';

interface ProductSeoEditorProps {
  value: ProductSeoData;
  onChange: (next: ProductSeoData) => void;
  mainDesignId?: string;
  mainDesignCode: string;
  title: string;
  description: string;
  category: string;
  price?: number;
  details?: GarmentDetails;
  variants?: Array<Pick<DesignVariant, 'colorName' | 'designNumber' | 'shareCode'>>;
  storeName?: string;
  allMainDesigns?: Array<Pick<MainDesign, 'id' | 'title' | 'description' | 'seo'>>;
  defaultOpen?: boolean;
  onGenerated?: () => void;
}

function getScoreColors(score: number): {
  badge: string;
  bar: string;
  text: string;
  label: string;
} {
  if (score >= 80) {
    return {
      badge: 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]',
      bar: 'bg-[#16A34A]',
      text: 'text-[#047857]',
      label: 'Optimized',
    };
  }
  if (score >= 50) {
    return {
      badge: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]',
      bar: 'bg-[#D97706]',
      text: 'text-[#B45309]',
      label: 'Needs Work',
    };
  }
  return {
    badge: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]',
    bar: 'bg-[#DC2626]',
    text: 'text-[#B91C1C]',
    label: 'Low SEO',
  };
}

export const ProductSeoEditor: React.FC<ProductSeoEditorProps> = ({
  value,
  onChange,
  mainDesignId = '__draft__',
  mainDesignCode,
  title,
  description,
  category,
  price,
  details,
  variants = [],
  storeName,
  allMainDesigns = [],
  defaultOpen = false,
  onGenerated,
}) => {
  const [expanded, setExpanded] = useState(defaultOpen);
  const [newKeyword, setNewKeyword] = useState('');
  const [newTag, setNewTag] = useState('');

  const scoreResult = useMemo(
    () =>
      scoreProductSeo(
        {
          id: mainDesignId,
          mainDesignCode,
          title,
          description,
          category,
          seo: value,
        },
        allMainDesigns,
      ),
    [mainDesignId, mainDesignCode, title, description, category, value, allMainDesigns],
  );

  const palette = getScoreColors(scoreResult.score);
  const origin = getPublicStoreOrigin().replace(/^https?:\/\//i, '');
  const previewSlug = slugifySeo(value.slug ?? '', 80) || slugifySeo(mainDesignCode || 'product', 40);

  const handleAutoGenerate = () => {
    const generated = generateProductSeo({
      mainDesignCode,
      title,
      description,
      category,
      details,
      price,
      variants,
      storeName,
      existingDesigns: allMainDesigns,
      excludeDesignId: mainDesignId === '__draft__' ? undefined : mainDesignId,
    });
    onChange(generated);
    setExpanded(true);
    onGenerated?.();
  };

  const addChips = (
    field: 'secondaryKeywords' | 'tags',
    rawInput: string,
    maxCount: number,
    maxLen: number,
    clearFn: (v: string) => void,
  ) => {
    const parts = rawInput
      .split(',')
      .map((s) => s.trim().slice(0, maxLen))
      .filter(Boolean);
    if (parts.length === 0) return;
    const current = value[field] ?? [];
    const seen = new Set(current.map((c) => c.toLowerCase()));
    const next = [...current];
    for (const p of parts) {
      if (next.length >= maxCount) break;
      const key = p.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      next.push(p);
    }
    onChange({ ...value, [field]: next });
    clearFn('');
  };

  const removeChip = (field: 'secondaryKeywords' | 'tags', idx: number) => {
    const current = value[field] ?? [];
    onChange({ ...value, [field]: current.filter((_, i) => i !== idx) });
  };

  const breakdownRows = [
    { key: 'title', label: 'Title', item: scoreResult.breakdown.title },
    { key: 'description', label: 'Description', item: scoreResult.breakdown.description },
    { key: 'keywords', label: 'Keywords', item: scoreResult.breakdown.keywords },
    { key: 'imageAlt', label: 'Image ALT', item: scoreResult.breakdown.imageAlt },
    { key: 'uniqueness', label: 'Unique', item: scoreResult.breakdown.uniqueness },
    { key: 'url', label: 'URL Slug', item: scoreResult.breakdown.url },
  ];

  const metaTitleLen = (value.metaTitle ?? '').trim().length;
  const metaDescLen = (value.metaDescription ?? '').trim().length;
  const altLen = (value.imageAlt ?? '').trim().length;
  const secondaryKeywords = value.secondaryKeywords ?? [];
  const tags = value.tags ?? [];

  return (
    <div className="rounded-xl border border-[#E4E5EB] bg-[#F8F8FA] overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 bg-[#F8F8FA]">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="flex-1 min-w-0 flex items-center justify-between gap-2 text-left"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Globe className="h-4 w-4 text-[#1D2B4F] shrink-0" />
            <span className="text-xs font-bold text-[#14161A] truncate">
              Google SEO &amp; Keywords
            </span>
            <span
              className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-bold tabular-nums shrink-0 ${palette.badge}`}
            >
              {scoreResult.score}/100
            </span>
          </div>
          {expanded ? (
            <ChevronUp className="h-4 w-4 text-[#555963] shrink-0" />
          ) : (
            <ChevronDown className="h-4 w-4 text-[#555963] shrink-0" />
          )}
        </button>
        <button
          type="button"
          onClick={handleAutoGenerate}
          className="inline-flex min-h-[30px] items-center gap-1 rounded-lg bg-[#1D2B4F] px-2.5 text-[11px] font-bold text-white hover:bg-[#15203B] shrink-0 transition-colors"
        >
          <Sparkles className="h-3 w-3 shrink-0" />
          <span>Auto</span>
        </button>
      </div>

      {expanded ? (
        <div className="px-3.5 pb-3.5 pt-3 space-y-3 border-t border-[#E4E5EB] bg-white">
          {/* Score Meter + Google Preview */}
          <div className="rounded-xl border border-[#E4E5EB] bg-[#F8F8FA] p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                {scoreResult.score >= 80 ? (
                  <CheckCircle2 className="h-4 w-4 text-[#16A34A]" />
                ) : (
                  <AlertTriangle className={`h-4 w-4 ${palette.text}`} />
                )}
                <span className="text-xs font-bold text-[#14161A]">
                  SEO Score: {scoreResult.score}/100 ({palette.label})
                </span>
              </div>
              <button
                type="button"
                onClick={handleAutoGenerate}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#1D2B4F] hover:underline"
              >
                <Sparkles className="h-3 w-3" />
                <span>Regenerate from Product</span>
              </button>
            </div>

            <div className="h-2 w-full rounded-full bg-[#E4E5EB] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${palette.bar}`}
                style={{ width: `${scoreResult.score}%` }}
              />
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 pt-0.5">
              {breakdownRows.map((row) => (
                <div
                  key={row.key}
                  className="rounded-lg bg-white border border-[#E4E5EB] px-2 py-1 text-center"
                >
                  <div className="text-[10px] font-medium text-[#7F8594] truncate">{row.label}</div>
                  <div
                    className={`text-[11px] font-bold tabular-nums ${
                      row.item.status === 'good'
                        ? 'text-[#047857]'
                        : row.item.status === 'warn'
                          ? 'text-[#B45309]'
                          : 'text-[#B91C1C]'
                    }`}
                  >
                    {row.item.score}/{row.item.max}
                  </div>
                </div>
              ))}
            </div>

            {/* Live Google Search Snippet Preview */}
            <div className="rounded-lg bg-white border border-[#E4E5EB] p-2.5 space-y-0.5">
              <div className="text-[10px] font-semibold text-[#7F8594] uppercase tracking-wide">
                Google Search Preview
              </div>
              <div className="text-[11px] text-[#047857] truncate">
                {origin}/p/{previewSlug}
              </div>
              <div className="text-[13px] font-semibold text-[#1A0DAB] leading-snug line-clamp-1">
                {value.metaTitle?.trim() || title?.trim() || `${mainDesignCode || 'Product'} – Ladies Garment`}
              </div>
              <div className="text-[11px] text-[#4D5156] leading-snug line-clamp-2">
                {value.metaDescription?.trim() ||
                  description?.trim() ||
                  'Add a unique meta description to improve clicks from Google Search.'}
              </div>
            </div>
          </div>

          {/* 1. SEO Title */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label className="text-[11px] font-semibold text-[#555963]">
                SEO Product Title
              </label>
              <span
                className={`text-[10px] font-semibold tabular-nums ${
                  metaTitleLen >= 30 && metaTitleLen <= 65
                    ? 'text-[#047857]'
                    : metaTitleLen > 65
                      ? 'text-[#B91C1C]'
                      : 'text-[#7F8594]'
                }`}
              >
                {metaTitleLen}/60 chars
              </span>
            </div>
            <input
              type="text"
              maxLength={SEO_LIMITS.metaTitle}
              value={value.metaTitle ?? ''}
              onChange={(e) => onChange({ ...value, metaTitle: e.target.value })}
              placeholder="e.g. Maroon Cotton A-line Kurti with Palazzo for Women"
              className="w-full min-h-[40px] rounded-lg border border-[#D4D7DF] bg-white px-3 text-xs font-medium text-[#14161A] placeholder:text-[#9AA0AE] focus:border-[#1D2B4F] focus:outline-none"
            />
          </div>

          {/* 2. Meta Description */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label className="text-[11px] font-semibold text-[#555963]">
                SEO Meta Description
              </label>
              <span
                className={`text-[10px] font-semibold tabular-nums ${
                  metaDescLen >= 110 && metaDescLen <= 165
                    ? 'text-[#047857]'
                    : metaDescLen > 165
                      ? 'text-[#B91C1C]'
                      : 'text-[#7F8594]'
                }`}
              >
                {metaDescLen}/160 chars
              </span>
            </div>
            <textarea
              rows={2}
              maxLength={SEO_LIMITS.metaDescription}
              value={value.metaDescription ?? ''}
              onChange={(e) => onChange({ ...value, metaDescription: e.target.value })}
              placeholder="Describe actual fabric, pattern, color, sizes & order call-to-action..."
              className="w-full rounded-lg border border-[#D4D7DF] bg-white px-3 py-2 text-xs text-[#14161A] placeholder:text-[#9AA0AE] focus:border-[#1D2B4F] focus:outline-none resize-none"
            />
          </div>

          {/* 3. Focus Keyword + Category Display */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-semibold text-[#555963] mb-1">
                Focus Keyword
              </label>
              <input
                type="text"
                maxLength={SEO_LIMITS.focusKeyword}
                value={value.focusKeyword ?? ''}
                onChange={(e) => onChange({ ...value, focusKeyword: e.target.value })}
                placeholder="e.g. Cotton A-line Kurti"
                className="w-full min-h-[40px] rounded-lg border border-[#D4D7DF] bg-white px-3 text-xs font-medium text-[#14161A] placeholder:text-[#9AA0AE] focus:border-[#1D2B4F] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#555963] mb-1">
                SEO Category
              </label>
              <div className="w-full min-h-[40px] flex items-center rounded-lg border border-[#E4E5EB] bg-[#F8F8FA] px-3 text-xs font-medium text-[#3A3E47]">
                {category?.trim() || 'Select category in product form above'}
              </div>
            </div>
          </div>

          {/* 4. Secondary Keywords (5-10 target) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[11px] font-semibold text-[#555963]">
                Secondary Keywords (target 5–10)
              </label>
              <span
                className={`text-[10px] font-semibold tabular-nums ${
                  secondaryKeywords.length >= 5 && secondaryKeywords.length <= 10
                    ? 'text-[#047857]'
                    : 'text-[#7F8594]'
                }`}
              >
                {secondaryKeywords.length}/10
              </span>
            </div>
            {secondaryKeywords.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {secondaryKeywords.map((kw, idx) => (
                  <span
                    key={`${kw}-${idx}`}
                    className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-[#EEF2FF] px-2 py-0.5 text-[11px] font-medium text-[#1D2B4F]"
                  >
                    <span>{kw}</span>
                    <button
                      type="button"
                      onClick={() => removeChip('secondaryKeywords', idx)}
                      aria-label={`Remove keyword ${kw}`}
                      className="text-[#555963] hover:text-[#B91C1C]"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            ) : null}
            <div className="flex gap-1.5">
              <input
                type="text"
                value={newKeyword}
                onChange={(e) => setNewKeyword(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ',') {
                    e.preventDefault();
                    addChips(
                      'secondaryKeywords',
                      newKeyword,
                      SEO_LIMITS.secondaryKeywordsMax,
                      SEO_LIMITS.secondaryKeywordLen,
                      setNewKeyword,
                    );
                  }
                }}
                placeholder="Add keyword & press Enter (comma-separated)"
                className="flex-1 min-w-0 min-h-[36px] rounded-lg border border-[#D4D7DF] bg-white px-2.5 text-xs text-[#14161A] placeholder:text-[#9AA0AE] focus:border-[#1D2B4F] focus:outline-none"
              />
              <button
                type="button"
                disabled={!newKeyword.trim() || secondaryKeywords.length >= SEO_LIMITS.secondaryKeywordsMax}
                onClick={() =>
                  addChips(
                    'secondaryKeywords',
                    newKeyword,
                    SEO_LIMITS.secondaryKeywordsMax,
                    SEO_LIMITS.secondaryKeywordLen,
                    setNewKeyword,
                  )
                }
                className="inline-flex h-[36px] items-center gap-1 rounded-lg border border-[#1D2B4F] bg-white px-2.5 text-[11px] font-bold text-[#1D2B4F] disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add</span>
              </button>
            </div>
          </div>

          {/* 5. SEO URL Slug */}
          <div>
            <label className="block text-[11px] font-semibold text-[#555963] mb-1">
              SEO-Friendly URL Slug
            </label>
            <div className="flex items-center rounded-lg border border-[#D4D7DF] bg-white overflow-hidden focus-within:border-[#1D2B4F]">
              <span className="bg-[#F8F8FA] border-r border-[#E4E5EB] px-2.5 py-2 text-[11px] font-mono text-[#7F8594] shrink-0">
                /p/
              </span>
              <input
                type="text"
                maxLength={SEO_LIMITS.slug}
                value={value.slug ?? ''}
                onChange={(e) =>
                  onChange({
                    ...value,
                    slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+/, ''),
                  })
                }
                onBlur={() => {
                  if (value.slug) onChange({ ...value, slug: slugifySeo(value.slug, SEO_LIMITS.slug) });
                }}
                placeholder="maroon-cotton-a-line-kurti-md-001"
                className="flex-1 min-w-0 min-h-[38px] px-2.5 font-mono text-xs font-medium text-[#14161A] placeholder:font-sans placeholder:text-[#9AA0AE] focus:outline-none"
              />
            </div>
          </div>

          {/* 6. Product Image ALT Text */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label className="text-[11px] font-semibold text-[#555963]">
                Product Image ALT Text
              </label>
              <span
                className={`text-[10px] font-semibold tabular-nums ${
                  altLen >= 20 && altLen <= 130 ? 'text-[#047857]' : 'text-[#7F8594]'
                }`}
              >
                {altLen}/125 chars
              </span>
            </div>
            <input
              type="text"
              maxLength={SEO_LIMITS.imageAlt}
              value={value.imageAlt ?? ''}
              onChange={(e) => onChange({ ...value, imageAlt: e.target.value })}
              placeholder="e.g. Maroon Cotton A-line Kurti with Round Neck and 3/4 Sleeves"
              className="w-full min-h-[40px] rounded-lg border border-[#D4D7DF] bg-white px-3 text-xs font-medium text-[#14161A] placeholder:text-[#9AA0AE] focus:border-[#1D2B4F] focus:outline-none"
            />
          </div>

          {/* 7. Product Tags */}
          <div className="space-y-1.5">
            <label className="block text-[11px] font-semibold text-[#555963]">
              Product Tags
            </label>
            {tags.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {tags.map((tag, idx) => (
                  <span
                    key={`${tag}-${idx}`}
                    className="inline-flex items-center gap-1 rounded-md border border-[#E4E5EB] bg-[#F8F8FA] px-2 py-0.5 text-[11px] font-medium text-[#3A3E47]"
                  >
                    <span>#{tag}</span>
                    <button
                      type="button"
                      onClick={() => removeChip('tags', idx)}
                      aria-label={`Remove tag ${tag}`}
                      className="text-[#7F8594] hover:text-[#B91C1C]"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            ) : null}
            <div className="flex gap-1.5">
              <input
                type="text"
                value={newTag}
                onChange={(e) => setNewTag(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ',') {
                    e.preventDefault();
                    addChips('tags', newTag, SEO_LIMITS.tagsMax, SEO_LIMITS.tagLen, setNewTag);
                  }
                }}
                placeholder="Add tag (e.g. Festive Wear, Cotton)"
                className="flex-1 min-w-0 min-h-[36px] rounded-lg border border-[#D4D7DF] bg-white px-2.5 text-xs text-[#14161A] placeholder:text-[#9AA0AE] focus:border-[#1D2B4F] focus:outline-none"
              />
              <button
                type="button"
                disabled={!newTag.trim() || tags.length >= SEO_LIMITS.tagsMax}
                onClick={() =>
                  addChips('tags', newTag, SEO_LIMITS.tagsMax, SEO_LIMITS.tagLen, setNewTag)
                }
                className="inline-flex h-[36px] items-center gap-1 rounded-lg border border-[#D4D7DF] bg-white px-2.5 text-[11px] font-semibold text-[#14161A] disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add</span>
              </button>
            </div>
          </div>

          {/* Actionable Suggestions */}
          {scoreResult.suggestions.length > 0 ? (
            <div className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] p-2.5 space-y-1">
              <div className="text-[11px] font-bold text-[#92400E]">
                Suggestions to improve SEO score
              </div>
              <ul className="space-y-0.5 text-[11px] text-[#78350F] list-disc list-inside">
                {scoreResult.suggestions.map((tip, idx) => (
                  <li key={idx}>{tip}</li>
                ))}
              </ul>
            </div>
          ) : (
            <div className="rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-2 text-[11px] font-semibold text-[#047857] flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>Great! This product meets Google Search SEO best practices.</span>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
};
