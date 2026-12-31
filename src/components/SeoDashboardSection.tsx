import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Globe,
  RefreshCw,
  SearchCheck,
  Sparkles,
} from 'lucide-react';
import { updateMainDesignSeo } from '../db/catalogueDb';
import { syncMainDesignDocOnlyToCloud } from '../utils/catalogueCloudSync';
import type { MainDesignWithDetails } from '../types/catalogue';
import { hasPhotoMedia } from '../utils/cloudinary';
import {
  cleanProductSeo,
  computeSeoDashboardStats,
  generateProductSeo,
} from '../utils/seo';
import { copyTextSafe, getPublicStoreOrigin } from '../utils/shareUtils';
import { BlobImage } from './BlobImage';

type SeoFilter = 'all' | 'needs_work' | 'missing_kw' | 'missing_alt' | 'duplicates' | 'optimized';

interface SeoDashboardSectionProps {
  mainGroups: MainDesignWithDetails[];
  storeName?: string;
  cloudConnected: boolean;
  onOpenMainDesign?: (mainDesignId: string) => void;
  onNotify: (message: string) => void;
}

interface SitemapStatus {
  state: 'idle' | 'checking' | 'ok' | 'error';
  urlCount: number;
  message?: string;
}

export const SeoDashboardSection: React.FC<SeoDashboardSectionProps> = ({
  mainGroups,
  storeName,
  cloudConnected,
  onOpenMainDesign,
  onNotify,
}) => {
  const [filter, setFilter] = useState<SeoFilter>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [copiedKey, setCopiedKey] = useState<'sitemap' | 'robots' | null>(null);
  const [sitemapStatus, setSitemapStatus] = useState<SitemapStatus>({
    state: 'idle',
    urlCount: 0,
  });

  const stats = useMemo(() => computeSeoDashboardStats(mainGroups), [mainGroups]);

  const publicOrigin = getPublicStoreOrigin();
  const sitemapUrl = `${publicOrigin}/sitemap.xml`;
  const robotsUrl = `${publicOrigin}/robots.txt`;

  const checkSitemap = async () => {
    setSitemapStatus({ state: 'checking', urlCount: 0 });
    try {
      const resp = await fetch('/sitemap.xml', { method: 'GET', cache: 'no-store' });
      if (!resp.ok) {
        setSitemapStatus({ state: 'error', urlCount: 0, message: `HTTP ${resp.status}` });
        return;
      }
      const xml = await resp.text();
      const count = (xml.match(/<loc>/g) ?? []).length;
      if (count > 0) {
        setSitemapStatus({ state: 'ok', urlCount: count });
      } else {
        setSitemapStatus({
          state: 'error',
          urlCount: 0,
          message: 'No URLs found in sitemap response',
        });
      }
    } catch {
      setSitemapStatus({ state: 'error', urlCount: 0, message: 'Offline or unavailable' });
    }
  };

  useEffect(() => {
    void checkSitemap();
  }, []);

  const filteredItems = useMemo(() => {
    switch (filter) {
      case 'needs_work':
        return stats.items.filter((i) => i.result.score < 80);
      case 'missing_kw':
        return stats.items.filter((i) => i.result.flags.missingKeywords);
      case 'missing_alt':
        return stats.items.filter((i) => i.result.flags.missingAlt);
      case 'duplicates':
        return stats.items.filter(
          (i) => i.result.flags.duplicateTitle || i.result.flags.duplicateDescription,
        );
      case 'optimized':
        return stats.items.filter((i) => i.result.score >= 80);
      default:
        return stats.items;
    }
  }, [stats.items, filter]);

  const handleCopy = async (text: string, key: 'sitemap' | 'robots', label: string) => {
    const ok = await copyTextSafe(text);
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
      onNotify(label);
    }
  };

  const handleOptimizeSingle = async (group: MainDesignWithDetails) => {
    setBusyId(group.id);
    try {
      const generated = generateProductSeo({
        mainDesignCode: group.mainDesignCode,
        title: group.title,
        description: group.description,
        category: group.category,
        details: group.details,
        price: group.price,
        variants: group.variants,
        storeName,
        existingDesigns: mainGroups,
        excludeDesignId: group.id,
      });
      const existing = group.seo ?? {};
      const merged = cleanProductSeo({
        metaTitle: existing.metaTitle?.trim() || generated.metaTitle,
        metaDescription: existing.metaDescription?.trim() || generated.metaDescription,
        focusKeyword: existing.focusKeyword?.trim() || generated.focusKeyword,
        secondaryKeywords:
          existing.secondaryKeywords && existing.secondaryKeywords.length >= 5
            ? existing.secondaryKeywords
            : generated.secondaryKeywords,
        slug: existing.slug?.trim() || generated.slug,
        imageAlt: existing.imageAlt?.trim() || generated.imageAlt,
        tags: existing.tags && existing.tags.length >= 2 ? existing.tags : generated.tags,
        updatedAt: new Date().toISOString(),
      });
      // If title/description was duplicated, replace with freshly generated unique values
      const currentCheck = stats.items.find((x) => x.group.id === group.id)?.result;
      const finalSeo =
        currentCheck?.flags.duplicateTitle || currentCheck?.flags.duplicateDescription
          ? cleanProductSeo({
              ...merged,
              ...(currentCheck.flags.duplicateTitle ? { metaTitle: generated.metaTitle } : {}),
              ...(currentCheck.flags.duplicateDescription
                ? { metaDescription: generated.metaDescription }
                : {}),
              updatedAt: new Date().toISOString(),
            })
          : merged;

      await updateMainDesignSeo(group.id, finalSeo);
      if (cloudConnected) {
        await syncMainDesignDocOnlyToCloud(group.id).catch(() => {});
      }
      onNotify(`SEO updated for ${group.mainDesignCode}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to update SEO.');
    } finally {
      setBusyId(null);
    }
  };

  const handleBulkOptimizeMissing = async () => {
    const targets = stats.items.filter((i) => i.result.score < 80);
    if (targets.length === 0) {
      onNotify('All products are already SEO optimized!');
      return;
    }
    setBulkBusy(true);
    try {
      const rollingDesigns = mainGroups.map((g) => ({
        id: g.id,
        seo: g.seo ? { ...g.seo } : undefined,
      }));
      let updated = 0;
      for (const item of targets) {
        const g = item.group;
        const generated = generateProductSeo({
          mainDesignCode: g.mainDesignCode,
          title: g.title,
          description: g.description,
          category: g.category,
          details: g.details,
          price: g.price,
          variants: g.variants,
          storeName,
          existingDesigns: rollingDesigns,
          excludeDesignId: g.id,
        });
        const existing = g.seo ?? {};
        const finalSeo = cleanProductSeo({
          metaTitle:
            item.result.flags.duplicateTitle || !existing.metaTitle?.trim()
              ? generated.metaTitle
              : existing.metaTitle,
          metaDescription:
            item.result.flags.duplicateDescription || !existing.metaDescription?.trim()
              ? generated.metaDescription
              : existing.metaDescription,
          focusKeyword: existing.focusKeyword?.trim() || generated.focusKeyword,
          secondaryKeywords:
            existing.secondaryKeywords && existing.secondaryKeywords.length >= 5
              ? existing.secondaryKeywords
              : generated.secondaryKeywords,
          slug: existing.slug?.trim() || generated.slug,
          imageAlt: existing.imageAlt?.trim() || generated.imageAlt,
          tags: existing.tags && existing.tags.length >= 2 ? existing.tags : generated.tags,
          updatedAt: new Date().toISOString(),
        });
        await updateMainDesignSeo(g.id, finalSeo);
        const slot = rollingDesigns.find((d) => d.id === g.id);
        if (slot) slot.seo = finalSeo;
        if (cloudConnected) {
          await syncMainDesignDocOnlyToCloud(g.id).catch(() => {});
        }
        updated += 1;
      }
      onNotify(
        `Auto-optimized SEO for ${updated} ${updated === 1 ? 'product' : 'products'}${
          cloudConnected ? ' & synced live.' : '.'
        }`,
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Bulk SEO update failed.');
    } finally {
      setBulkBusy(false);
    }
  };

  const filterChips: { id: SeoFilter; label: string; count: number }[] = [
    { id: 'all', label: 'All', count: stats.totalProducts },
    { id: 'needs_work', label: 'Needs Work', count: stats.needsImprovementCount },
    { id: 'missing_kw', label: 'Missing KW', count: stats.missingKeywordsCount },
    { id: 'missing_alt', label: 'Missing ALT', count: stats.missingAltCount },
    { id: 'duplicates', label: 'Duplicates', count: stats.duplicateTitlesCount },
    { id: 'optimized', label: 'Optimized', count: stats.optimizedCount },
  ];

  return (
    <section className="rounded-2xl bg-white border border-[#E4E5EB] p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-[#14161A] flex items-center gap-2">
            <SearchCheck className="h-4 w-4 text-[#1D2B4F]" />
            <span>SEO Dashboard</span>
          </h2>
          <p className="mt-1 text-xs text-[#7F8594]">
            Track Google Search readiness across all products. Average score:{' '}
            <strong className="text-[#14161A] tabular-nums">{stats.averageScore}/100</strong>
          </p>
        </div>
        {stats.needsImprovementCount > 0 ? (
          <button
            type="button"
            disabled={bulkBusy}
            onClick={() => void handleBulkOptimizeMissing()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#1D2B4F] px-3.5 text-xs font-bold text-white hover:bg-[#15203B] disabled:opacity-60 shrink-0 transition-colors"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>
              {bulkBusy
                ? 'Optimizing...'
                : `Auto-Optimize (${stats.needsImprovementCount})`}
            </span>
          </button>
        ) : null}
      </div>

      {/* 6 KPI Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
        <div className="rounded-xl border border-[#E4E5EB] bg-[#F8F8FA] p-3">
          <div className="text-[11px] font-medium text-[#7F8594]">Total Products</div>
          <div className="mt-0.5 text-xl font-bold text-[#14161A] tabular-nums">
            {stats.totalProducts}
          </div>
        </div>
        <div className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] p-3">
          <div className="text-[11px] font-medium text-[#047857]">SEO Optimized</div>
          <div className="mt-0.5 text-xl font-bold text-[#047857] tabular-nums">
            {stats.optimizedCount}
          </div>
        </div>
        <div className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-3">
          <div className="text-[11px] font-medium text-[#B45309]">Needs Improvement</div>
          <div className="mt-0.5 text-xl font-bold text-[#B45309] tabular-nums">
            {stats.needsImprovementCount}
          </div>
        </div>
        <div className="rounded-xl border border-[#E4E5EB] bg-[#F8F8FA] p-3">
          <div className="text-[11px] font-medium text-[#7F8594]">Missing Keywords</div>
          <div className="mt-0.5 text-xl font-bold text-[#14161A] tabular-nums">
            {stats.missingKeywordsCount}
          </div>
        </div>
        <div className="rounded-xl border border-[#E4E5EB] bg-[#F8F8FA] p-3">
          <div className="text-[11px] font-medium text-[#7F8594]">Missing Image ALT</div>
          <div className="mt-0.5 text-xl font-bold text-[#14161A] tabular-nums">
            {stats.missingAltCount}
          </div>
        </div>
        <div
          className={`rounded-xl border p-3 ${
            stats.duplicateTitlesCount > 0
              ? 'border-[#FECACA] bg-[#FEF2F2]'
              : 'border-[#E4E5EB] bg-[#F8F8FA]'
          }`}
        >
          <div
            className={`text-[11px] font-medium ${
              stats.duplicateTitlesCount > 0 ? 'text-[#B91C1C]' : 'text-[#7F8594]'
            }`}
          >
            Duplicate SEO Titles
          </div>
          <div
            className={`mt-0.5 text-xl font-bold tabular-nums ${
              stats.duplicateTitlesCount > 0 ? 'text-[#B91C1C]' : 'text-[#14161A]'
            }`}
          >
            {stats.duplicateTitlesCount}
          </div>
        </div>
      </div>

      {/* Sitemap & Robots.txt Status */}
      <div className="rounded-xl border border-[#E4E5EB] bg-[#F8F8FA] p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Globe className="h-4 w-4 text-[#1D2B4F] shrink-0" />
            <span className="text-xs font-bold text-[#14161A]">Sitemap Status</span>
            {sitemapStatus.state === 'ok' ? (
              <span className="inline-flex items-center gap-1 rounded-md bg-[#ECFDF5] border border-[#A7F3D0] px-2 py-0.5 text-[10px] font-bold text-[#047857] tabular-nums">
                <CheckCircle2 className="h-3 w-3" />
                Live · {sitemapStatus.urlCount} URLs
              </span>
            ) : sitemapStatus.state === 'checking' ? (
              <span className="text-[10px] font-semibold text-[#555963]">Checking...</span>
            ) : sitemapStatus.state === 'error' ? (
              <span className="inline-flex items-center gap-1 rounded-md bg-[#FEF2F2] border border-[#FECACA] px-2 py-0.5 text-[10px] font-bold text-[#B91C1C]">
                <AlertTriangle className="h-3 w-3" />
                {sitemapStatus.message || 'Check failed'}
              </span>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => void checkSitemap()}
            aria-label="Refresh sitemap status"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[#D4D7DF] bg-white text-[#555963] hover:text-[#1D2B4F]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${sitemapStatus.state === 'checking' ? 'animate-spin' : ''}`} />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => void handleCopy(sitemapUrl, 'sitemap', 'Sitemap URL copied for Google Search Console.')}
            className="flex items-center justify-between gap-2 rounded-lg border border-[#D4D7DF] bg-white px-3 py-2 text-left text-[11px] hover:border-[#1D2B4F] transition-colors"
          >
            <span className="truncate font-mono font-semibold text-[#1D2B4F]">{sitemapUrl}</span>
            {copiedKey === 'sitemap' ? (
              <Check className="h-3.5 w-3.5 text-[#16A34A] shrink-0" />
            ) : (
              <Copy className="h-3.5 w-3.5 text-[#7F8594] shrink-0" />
            )}
          </button>
          <button
            type="button"
            onClick={() => void handleCopy(robotsUrl, 'robots', 'Robots.txt URL copied.')}
            className="flex items-center justify-between gap-2 rounded-lg border border-[#D4D7DF] bg-white px-3 py-2 text-left text-[11px] hover:border-[#1D2B4F] transition-colors"
          >
            <span className="truncate font-mono font-semibold text-[#1D2B4F]">{robotsUrl}</span>
            {copiedKey === 'robots' ? (
              <Check className="h-3.5 w-3.5 text-[#16A34A] shrink-0" />
            ) : (
              <Copy className="h-3.5 w-3.5 text-[#7F8594] shrink-0" />
            )}
          </button>
        </div>
        <p className="text-[11px] text-[#7F8594]">
          Submit <span className="font-mono">sitemap.xml</span> in Google Search Console. Product
          Structured Data (Schema.org), Canonical URLs, and Meta Tags are generated automatically.
        </p>
      </div>

      {/* Filter Tabs */}
      {mainGroups.length > 0 ? (
        <>
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {filterChips.map((chip) => {
              const active = filter === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setFilter(chip.id)}
                  className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap tabular-nums ${
                    active
                      ? 'border-[#1D2B4F] bg-[#1D2B4F] text-white'
                      : 'border-[#E4E5EB] bg-[#F8F8FA] text-[#3A3E47] hover:border-[#C7CAD4]'
                  }`}
                >
                  <span>{chip.label}</span>
                  <span className={active ? 'text-white/80' : 'text-[#7F8594]'}>({chip.count})</span>
                </button>
              );
            })}
          </div>

          {/* Per-product SEO Health List */}
          {filteredItems.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#D4D7DF] bg-[#F8F8FA] p-6 text-center text-xs text-[#7F8594]">
              No products in this filter.
            </div>
          ) : (
            <div className="divide-y divide-[#EFEFF4] rounded-xl border border-[#E4E5EB] overflow-hidden">
              {filteredItems.slice(0, 40).map(({ group, result }) => {
                const coverVariant =
                  (group.coverVariantId
                    ? group.variants.find((v) => v.id === group.coverVariantId)
                    : undefined) ??
                  group.variants.find((v) => hasPhotoMedia(v.coverPhoto)) ??
                  group.variants[0];
                const scoreCls =
                  result.score >= 80
                    ? 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
                    : result.score >= 50
                      ? 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]'
                      : 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]';
                const issues: string[] = [];
                if (result.flags.duplicateTitle) issues.push('Duplicate title');
                if (result.flags.missingKeywords) issues.push('Missing keywords');
                if (result.flags.missingAlt) issues.push('Missing ALT');
                if (result.flags.keywordStuffing) issues.push('Keyword stuffing');
                if (result.flags.missingSlug) issues.push('No URL slug');

                return (
                  <div
                    key={group.id}
                    className="flex items-center gap-3 p-3 bg-white hover:bg-[#FAFBFD] transition-colors"
                  >
                    <div className="h-12 w-10 rounded-lg overflow-hidden bg-[#EFEFF3] shrink-0">
                      <BlobImage
                        blob={coverVariant?.coverPhoto?.blob}
                        src={coverVariant?.coverPhoto?.imageUrl}
                        maxWidth={200}
                        alt={group.seo?.imageAlt || group.title || group.mainDesignCode}
                        colorHex={coverVariant?.colorHex}
                        className="h-full w-full"
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-mono text-xs font-bold text-[#14161A] shrink-0">
                          {group.mainDesignCode}
                        </span>
                        <span className="text-xs text-[#555963] truncate">
                          {group.seo?.metaTitle || group.title || 'Untitled product'}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1">
                        <span
                          className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${scoreCls}`}
                        >
                          {result.score}/100
                        </span>
                        {issues.slice(0, 2).map((issue) => (
                          <span
                            key={issue}
                            className="inline-flex items-center rounded bg-[#F1F2F6] px-1.5 py-0.5 text-[10px] font-medium text-[#555963]"
                          >
                            {issue}
                          </span>
                        ))}
                        {issues.length === 0 && result.score >= 80 ? (
                          <span className="text-[10px] font-semibold text-[#047857]">Ready</span>
                        ) : null}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {result.score < 80 ? (
                        <button
                          type="button"
                          disabled={busyId === group.id || bulkBusy}
                          onClick={() => void handleOptimizeSingle(group)}
                          className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[#1D2B4F]/25 bg-[#EEF2FF] px-2.5 text-[11px] font-bold text-[#1D2B4F] hover:bg-[#E0E7FF] disabled:opacity-50"
                        >
                          <Sparkles className="h-3 w-3" />
                          <span className="hidden sm:inline">
                            {busyId === group.id ? 'Fixing...' : 'Fix'}
                          </span>
                        </button>
                      ) : null}
                      {onOpenMainDesign ? (
                        <button
                          type="button"
                          onClick={() => onOpenMainDesign(group.id)}
                          className="inline-flex min-h-[32px] items-center rounded-lg border border-[#D4D7DF] bg-white px-2.5 text-[11px] font-semibold text-[#14161A] hover:bg-[#F3F4F8]"
                        >
                          Edit
                        </button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
              {filteredItems.length > 40 ? (
                <div className="px-3 py-2 text-center text-[11px] text-[#7F8594] bg-[#F8F8FA]">
                  Showing top 40 lowest-scoring products of {filteredItems.length}.
                </div>
              ) : null}
            </div>
          )}
        </>
      ) : (
        <div className="rounded-xl border border-dashed border-[#D4D7DF] bg-[#F8F8FA] p-6 text-center text-xs text-[#7F8594]">
          Add your first garment design to see SEO scores and Google Search insights.
        </div>
      )}
    </section>
  );
};
