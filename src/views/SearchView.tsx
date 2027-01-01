import React, { useMemo, useState } from 'react';
import { Search as SearchIcon, X } from 'lucide-react';
import type {
  LanguageMode,
  MainDesignWithDetails,
  ProductRatingSummary,
  VariantWithDetails,
} from '../types/catalogue';
import { t } from '../utils/i18n';
import { useInfiniteSlice } from '../hooks/useInfiniteSlice';
import { ColorDot } from '../components/ColorDot';
import { MainDesignCard } from '../components/MainDesignCard';
import { VariantCard } from '../components/VariantCard';

interface SearchViewProps {
  mainGroups: MainDesignWithDetails[];
  allVariants: VariantWithDetails[];
  ratingSummaries?: Record<string, ProductRatingSummary>;
  availableColors: { name: string; hex: string; count: number }[];
  lang: LanguageMode;
  onOpenVariant: (variantId: string) => void;
  onOpenMainDesign: (mainDesignId: string) => void;
  onBuyNow?: (variantId: string) => void;
  onShareProduct?: (variantId: string) => void;
}

type SearchScope = 'all' | 'numbers' | 'main';

export const SearchView: React.FC<SearchViewProps> = ({
  mainGroups,
  allVariants,
  ratingSummaries,
  availableColors,
  lang,
  onOpenVariant,
  onOpenMainDesign,
  onBuyNow,
  onShareProduct,
}) => {
  const [query, setQuery] = useState('');
  const [colorFilter, setColorFilter] = useState('');
  const [scope, setScope] = useState<SearchScope>('all');

  const rawQ = query.trim().toLowerCase();
  const q = rawQ.replace(/^(?:f-|s-|d-|no\.?\s*|#)+/i, '').trim() || rawQ;
  const cKey = colorFilter.trim().toLowerCase();

  const matchesShareCode = (shareCode: string | undefined, needle: string): boolean => {
    if (!shareCode) return false;
    const lower = shareCode.toLowerCase();
    const digits = lower.replace(/^f-/i, '');
    return lower.includes(needle) || digits.includes(needle) || lower.includes(rawQ);
  };

  const isExactCode = (value: string | undefined, needle: string): boolean => {
    if (!value) return false;
    const lower = value.toLowerCase();
    return lower === rawQ || lower === needle || lower.replace(/^f-/i, '') === needle;
  };

  const matchesDetails = (d: MainDesignWithDetails['details'], needle: string): boolean => {
    if (!d) return false;
    const parts = [
      ...(d.sizes ?? []),
      d.fabric,
      d.bottomFabric,
      d.stitchType,
      d.bottomColor,
      d.fitShape,
      d.bottomType,
      d.length,
      d.sleeveLength,
      d.netQuantity,
      d.dupattaFabric,
      d.neck,
      d.pattern,
      d.dupattaColor,
    ];
    return parts.some((p) => p && p.toLowerCase().includes(needle));
  };

  const matchesSeo = (seo: MainDesignWithDetails['seo'], needle: string): boolean => {
    if (!seo) return false;
    if (seo.metaTitle?.toLowerCase().includes(needle)) return true;
    if (seo.metaDescription?.toLowerCase().includes(needle)) return true;
    if (seo.focusKeyword?.toLowerCase().includes(needle)) return true;
    if (seo.slug?.toLowerCase().includes(needle)) return true;
    if (seo.secondaryKeywords?.some((kw) => kw.toLowerCase().includes(needle))) return true;
    if (seo.tags?.some((tg) => tg.toLowerCase().includes(needle))) return true;
    return false;
  };

  const matchingGroups = useMemo(() => {
    if (scope === 'numbers') return [];
    return mainGroups.filter((g) => {
      if (cKey && !g.variants.some((v) => v.colorName.trim().toLowerCase() === cKey)) {
        return false;
      }
      if (!q) return Boolean(cKey);
      return (
        g.mainDesignCode.toLowerCase().includes(q) ||
        g.title.toLowerCase().includes(q) ||
        g.description.toLowerCase().includes(q) ||
        matchesDetails(g.details, q) ||
        matchesSeo(g.seo, q) ||
        (g.price !== undefined && String(g.price).includes(q)) ||
        g.variants.some(
          (v) =>
            v.designNumber.toLowerCase().includes(q) ||
            matchesShareCode(v.shareCode, q) ||
            v.colorName.toLowerCase().includes(q) ||
            (v.price !== undefined && String(v.price).includes(q)),
        )
      );
    });
  }, [mainGroups, q, rawQ, cKey, scope]);

  const matchingVariants = useMemo(() => {
    if (scope === 'main') return [];
    const list = allVariants.filter((v) => {
      if (cKey && v.colorName.trim().toLowerCase() !== cKey) return false;
      if (!q) return Boolean(cKey);
      const effectivePrice = v.price ?? v.mainDesign.price;
      return (
        v.designNumber.toLowerCase().includes(q) ||
        matchesShareCode(v.shareCode, q) ||
        v.colorName.toLowerCase().includes(q) ||
        v.mainDesign.mainDesignCode.toLowerCase().includes(q) ||
        v.mainDesign.title.toLowerCase().includes(q) ||
        matchesDetails(v.mainDesign.details, q) ||
        matchesSeo(v.mainDesign.seo, q) ||
        v.notes.toLowerCase().includes(q) ||
        (effectivePrice !== undefined && String(effectivePrice).includes(q))
      );
    });

    // Float exact Photo Code (f-...) or exact Design Number matches to the top
    if (q) {
      list.sort((a, b) => {
        const aExact = isExactCode(a.shareCode, q) || a.designNumber.toLowerCase() === q ? 0 : 1;
        const bExact = isExactCode(b.shareCode, q) || b.designNumber.toLowerCase() === q ? 0 : 1;
        if (aExact !== bExact) return aExact - bExact;
        const aStarts =
          a.designNumber.toLowerCase().startsWith(q) ||
          (a.shareCode ? a.shareCode.toLowerCase().replace(/^f-/i, '').startsWith(q) : false)
            ? 0
            : 1;
        const bStarts =
          b.designNumber.toLowerCase().startsWith(q) ||
          (b.shareCode ? b.shareCode.toLowerCase().replace(/^f-/i, '').startsWith(q) : false)
            ? 0
            : 1;
        if (aStarts !== bStarts) return aStarts - bStarts;
        return a.designNumber.localeCompare(b.designNumber, undefined, { numeric: true });
      });
    }
    return list;
  }, [allVariants, q, rawQ, cKey, scope]);

  const hasActiveFilter = Boolean(q || cKey);
  const totalMatches = matchingGroups.length + matchingVariants.length;

  const groupSlice = useInfiniteSlice({
    total: matchingGroups.length,
    initialCount: 16,
    step: 16,
    resetKey: `g|${q}|${cKey}|${scope}`,
  });
  const variantSlice = useInfiniteSlice({
    total: matchingVariants.length,
    initialCount: 20,
    step: 20,
    resetKey: `v|${q}|${cKey}|${scope}`,
  });

  return (
    <div className="space-y-5 pb-8">
      {/* Search Input */}
      <div className="rounded-2xl bg-white border border-[#E4E5EB] p-4 space-y-3">
        <div className="relative flex items-center">
          <SearchIcon className="pointer-events-none absolute left-3.5 h-5 w-5 text-[#7F8594]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('searchPlaceholder', lang, true)}
            autoComplete="off"
            className="w-full min-h-[50px] rounded-xl border border-[#D4D7DF] bg-[#F8F8FA] pl-11 pr-11 text-base text-[#14161A] placeholder:text-[#8A8F9B] focus:bg-white focus:border-[#1D2B4F] focus:outline-none focus:ring-2 focus:ring-[#1D2B4F]/15"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="absolute right-1.5 flex h-9 w-9 items-center justify-center rounded-full text-[#555963] hover:bg-[#EAECEF]"
              aria-label="Clear search"
            >
              <X className="h-4 w-4" />
            </button>
          ) : null}
        </div>

        {/* Scope Segmented Buttons */}
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#EAECEF] p-1">
          {(['all', 'numbers', 'main'] as SearchScope[]).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setScope(s)}
              className={`min-h-[38px] rounded-lg px-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                scope === s
                  ? 'bg-white text-[#14161A] shadow-xs'
                  : 'text-[#555963] hover:text-[#14161A]'
              }`}
            >
              {s === 'all'
                ? t('scopeAll', lang, true)
                : s === 'numbers'
                  ? t('scopeNumbers', lang, true)
                  : t('scopeMain', lang, true)}
            </button>
          ))}
        </div>

        {/* Color Filter Strip */}
        {availableColors.length > 0 ? (
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {colorFilter ? (
              <button
                type="button"
                onClick={() => setColorFilter('')}
                className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg border border-[#D4D7DF] bg-[#F1F2F6] px-2.5 text-xs font-semibold text-[#14161A]"
              >
                <X className="h-3.5 w-3.5" />
                <span>Clear</span>
              </button>
            ) : null}
            {availableColors.map((c) => {
              const active = cKey === c.name.toLowerCase();
              return (
                <button
                  key={c.name}
                  type="button"
                  onClick={() => setColorFilter(active ? '' : c.name)}
                  className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'border-[#1D2B4F] bg-[#1D2B4F] text-white'
                      : 'border-[#E4E5EB] bg-white text-[#3A3E47] hover:border-[#C7CAD4]'
                  }`}
                >
                  <ColorDot hex={c.hex} size="sm" />
                  <span>{c.name}</span>
                </button>
              );
            })}
          </div>
        ) : null}
      </div>

      {/* Results or Quick Suggestions */}
      {!hasActiveFilter ? (
        <div className="space-y-4">
          <div className="rounded-2xl bg-white border border-[#E4E5EB] p-5">
            <h2 className="text-sm font-bold text-[#14161A]">Quick Lookup Examples</h2>
            <p className="mt-1 text-xs text-[#7F8594]">
              Tap any suggestion below or type a Photo Code (f-...), Design Number, Main ID, or Color.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {allVariants
                .filter((v) => Boolean(v.shareCode))
                .slice(0, 3)
                .map((v) => (
                  <button
                    key={`code-${v.id}`}
                    type="button"
                    onClick={() => setQuery(v.shareCode!)}
                    className="min-h-[38px] rounded-xl border border-[#1D2B4F]/25 bg-[#F2F4F9] px-3.5 font-mono text-xs font-semibold text-[#1D2B4F] hover:border-[#1D2B4F]"
                  >
                    {v.shareCode}
                  </button>
                ))}
              {mainGroups.slice(0, 3).map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setQuery(g.mainDesignCode)}
                  className="min-h-[38px] rounded-xl border border-[#E4E5EB] bg-[#F8F8FA] px-3.5 font-mono text-xs font-semibold text-[#14161A] hover:border-[#1D2B4F]"
                >
                  {g.mainDesignCode}
                </button>
              ))}
              {allVariants.slice(0, 4).map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setQuery(v.designNumber)}
                  className="min-h-[38px] rounded-xl border border-[#E4E5EB] bg-[#F8F8FA] px-3.5 font-mono text-xs font-semibold text-[#14161A] hover:border-[#1D2B4F]"
                >
                  {v.designNumber}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : totalMatches === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#C7CAD4] bg-white p-10 text-center">
          <h3 className="text-base font-bold text-[#14161A]">{t('searchEmptyTitle', lang, true)}</h3>
          <p className="mt-1.5 text-sm text-[#555963]">{t('searchEmptyHint', lang, true)}</p>
        </div>
      ) : (
        <div className="space-y-6">
          {matchingGroups.length > 0 ? (
            <section className="space-y-2.5">
              <h2 className="text-sm font-bold text-[#14161A] px-0.5 tabular-nums">
                {t('totalMainDesigns', lang, true)} ({matchingGroups.length})
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-0.5">
                {matchingGroups.slice(0, groupSlice.visibleCount).map((group) => (
                  <MainDesignCard
                    key={group.id}
                    group={group}
                    ratingSummary={ratingSummaries?.[group.id]}
                    lang={lang}
                    onOpenGroup={() => onOpenMainDesign(group.id)}
                    onOpenVariant={onOpenVariant}
                    onBuyNow={onBuyNow}
                    onShareProduct={onShareProduct}
                  />
                ))}
              </div>
              {groupSlice.hasMore ? (
                <div ref={groupSlice.sentinelRef} className="flex justify-center py-3">
                  <button
                    type="button"
                    onClick={groupSlice.loadMore}
                    className="min-h-[38px] rounded-xl border border-[#D4D7DF] bg-white px-4 text-xs font-semibold text-[#1D2B4F] tabular-nums"
                  >
                    Load more ({groupSlice.remaining} left)
                  </button>
                </div>
              ) : null}
            </section>
          ) : null}

          {matchingVariants.length > 0 ? (
            <section className="space-y-2.5">
              <h2 className="text-sm font-bold text-[#14161A] px-0.5 tabular-nums">
                {t('totalDesignNumbers', lang, true)} ({matchingVariants.length})
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-0.5">
                {matchingVariants.slice(0, variantSlice.visibleCount).map((variant) => (
                  <VariantCard
                    key={variant.id}
                    variant={variant}
                    ratingSummary={ratingSummaries?.[variant.mainDesignId]}
                    onClick={() => onOpenVariant(variant.id)}
                    onBuyNow={onBuyNow}
                    onShareProduct={onShareProduct}
                  />
                ))}
              </div>
              {variantSlice.hasMore ? (
                <div ref={variantSlice.sentinelRef} className="flex justify-center py-3">
                  <button
                    type="button"
                    onClick={variantSlice.loadMore}
                    className="min-h-[38px] rounded-xl border border-[#D4D7DF] bg-white px-4 text-xs font-semibold text-[#1D2B4F] tabular-nums"
                  >
                    Load more ({variantSlice.remaining} left)
                  </button>
                </div>
              ) : null}
            </section>
          ) : null}
        </div>
      )}
    </div>
  );
};
