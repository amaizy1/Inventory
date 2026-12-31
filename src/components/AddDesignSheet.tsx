import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Camera, ImagePlus, Plus, Trash2, X } from 'lucide-react';
import {
  addVariantsToMainDesign,
  createMainDesignWithVariants,
  type ReadyPhotoInput,
} from '../db/catalogueDb';
import { syncSingleMainDesignToCloud } from '../utils/catalogueCloudSync';
import type {
  DesignVariant,
  GarmentDetails,
  LanguageMode,
  MainDesign,
  ProductSeoData,
} from '../types/catalogue';
import { COLOR_PRESETS, guessColorHex } from '../utils/colors';
import type { CategoryDefinition } from '../utils/categories';
import { t } from '../utils/i18n';
import {
  compressImageFile,
  createId,
  parsePriceInput,
  type CompressedImageResult,
} from '../utils/imageUtils';
import { cleanProductSeo, generateProductSeo } from '../utils/seo';
import { ColorDot } from './ColorDot';
import { cleanGarmentDetails, ProductDetailsEditor } from './ProductDetailsSection';
import { ProductSeoEditor } from './ProductSeoEditor';

interface DraftFile {
  id: string;
  file: File;
  previewUrl: string;
  // Pre-compress immediately in the background when picked so Save is nearly instant!
  compressionPromise: Promise<CompressedImageResult>;
  ready: boolean;
}

interface VariantDraftRow {
  id: string;
  designNumber: string;
  colorName: string;
  colorHex: string;
  priceInput: string;
  notes: string;
  files: DraftFile[];
}

interface AddDesignSheetProps {
  open: boolean;
  initialMode?: 'new' | 'existing';
  initialMainDesignId?: string;
  initialCategory?: string;
  categories?: CategoryDefinition[];
  existingMainDesigns: MainDesign[];
  existingVariants: DesignVariant[];
  storeName?: string;
  lang: LanguageMode;
  onClose: () => void;
  onSaved: (message: string, targetMainDesignId?: string) => void;
}

function createEmptyRow(defaultHex = '#B91C1C'): VariantDraftRow {
  return {
    id: createId(),
    designNumber: '',
    colorName: '',
    colorHex: defaultHex,
    priceInput: '',
    notes: '',
    files: [],
  };
}

function suggestNextMainCode(existing: MainDesign[]): string {
  let maxNum = 0;
  for (const m of existing) {
    const match = m.mainDesignCode.match(/(\d+)$/);
    if (match) {
      maxNum = Math.max(maxNum, parseInt(match[1], 10));
    }
  }
  return `MD-${String(maxNum + 1).padStart(3, '0')}`;
}

export const AddDesignSheet: React.FC<AddDesignSheetProps> = ({
  open,
  initialMode = 'new',
  initialMainDesignId,
  initialCategory,
  categories = [],
  existingMainDesigns,
  existingVariants,
  storeName,
  lang,
  onClose,
  onSaved,
}) => {
  const [mode, setMode] = useState<'new' | 'existing'>(initialMode);
  const [mainDesignCode, setMainDesignCode] = useState('');
  const [mainPriceInput, setMainPriceInput] = useState('');
  const [category, setCategory] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [details, setDetails] = useState<GarmentDetails>({});
  const [seo, setSeo] = useState<ProductSeoData>({});
  const [seoTouched, setSeoTouched] = useState(false);
  const [selectedMainId, setSelectedMainId] = useState('');
  const [rows, setRows] = useState<VariantDraftRow[]>([createEmptyRow('#B91C1C')]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const galleryInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const cameraInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const draftUrlsRef = useRef<string[]>([]);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      for (const u of draftUrlsRef.current) {
        URL.revokeObjectURL(u);
      }
      draftUrlsRef.current = [];
      return;
    }

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    if (!wasOpenRef.current) {
      wasOpenRef.current = true;
      const effectiveMode =
        initialMode === 'existing' && existingMainDesigns.length > 0 ? 'existing' : 'new';
      setMode(effectiveMode);
      setMainDesignCode(suggestNextMainCode(existingMainDesigns));
      setMainPriceInput('');
      setCategory(initialCategory ?? '');
      setTitle('');
      setDescription('');
      setDetails({});
      setSeo({});
      setSeoTouched(false);
      setSelectedMainId(
        initialMainDesignId && existingMainDesigns.some((m) => m.id === initialMainDesignId)
          ? initialMainDesignId
          : (existingMainDesigns[0]?.id ?? ''),
      );
      setRows([createEmptyRow('#B91C1C')]);
      setError(null);
      setSaving(false);
    }

    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open, initialMode, initialMainDesignId, initialCategory, existingMainDesigns]);

  const existingMainById = useMemo(
    () => new Map(existingMainDesigns.map((m) => [m.id, m])),
    [existingMainDesigns],
  );

  const duplicateMainError = useMemo(() => {
    if (mode !== 'new') return null;
    const clean = mainDesignCode.trim().toLowerCase();
    if (!clean) return null;
    const match = existingMainDesigns.find((m) => m.mainDesignCode.trim().toLowerCase() === clean);
    return match ? `Main Design ID "${match.mainDesignCode}" already exists.` : null;
  }, [mode, mainDesignCode, existingMainDesigns]);

  const rowDuplicateErrors = useMemo(() => {
    const errors: Record<string, string> = {};
    const seen = new Map<string, string>();

    for (const row of rows) {
      const clean = row.designNumber.trim().toLowerCase();
      if (!clean) continue;

      const dbDup = existingVariants.find((v) => v.designNumber.trim().toLowerCase() === clean);
      if (dbDup) {
        const parent = existingMainById.get(dbDup.mainDesignId);
        errors[row.id] = `Design No. ${row.designNumber.trim()} already exists under ${
          parent?.mainDesignCode ?? 'another design'
        } (${dbDup.colorName}).`;
        continue;
      }

      if (seen.has(clean)) {
        errors[row.id] = `Design No. ${row.designNumber.trim()} is duplicated in this form.`;
      } else {
        seen.set(clean, row.id);
      }
    }
    return errors;
  }, [rows, existingVariants, existingMainById]);

  if (!open) return null;

  const updateRow = (rowId: string, patch: Partial<VariantDraftRow>) => {
    setRows((prev) => prev.map((r) => (r.id === rowId ? { ...r, ...patch } : r)));
    setError(null);
  };

  const handleColorNameChange = (rowId: string, nextName: string) => {
    const guessed = guessColorHex(nextName);
    setRows((prev) =>
      prev.map((r) => {
        if (r.id !== rowId) return r;
        return {
          ...r,
          colorName: nextName,
          colorHex: guessed ?? r.colorHex,
        };
      }),
    );
    setError(null);
  };

  const handleAddFiles = (rowId: string, fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const newDrafts: DraftFile[] = [];

    for (let i = 0; i < fileList.length; i++) {
      const file = fileList[i];
      if (!file.type.startsWith('image/') && !/\.(jpe?g|png|webp|gif|heic)$/i.test(file.name)) {
        continue;
      }
      const previewUrl = URL.createObjectURL(file);
      draftUrlsRef.current.push(previewUrl);
      const draftId = createId();

      // Kick off fast background compression right now!
      const compressionPromise = compressImageFile(file);
      compressionPromise.then(
        () => {
          setRows((prev) =>
            prev.map((r) =>
              r.id === rowId
                ? {
                    ...r,
                    files: r.files.map((df) => (df.id === draftId ? { ...df, ready: true } : df)),
                  }
                : r,
            ),
          );
        },
        () => {
          // Handled cleanly at submit time
        },
      );

      newDrafts.push({
        id: draftId,
        file,
        previewUrl,
        compressionPromise,
        ready: false,
      });
    }

    setRows((prev) =>
      prev.map((r) => (r.id === rowId ? { ...r, files: [...r.files, ...newDrafts] } : r)),
    );
  };

  const handleRemoveFile = (rowId: string, fileId: string) => {
    setRows((prev) =>
      prev.map((r) => {
        if (r.id !== rowId) return r;
        const target = r.files.find((f) => f.id === fileId);
        if (target) URL.revokeObjectURL(target.previewUrl);
        return { ...r, files: r.files.filter((f) => f.id !== fileId) };
      }),
    );
  };

  const handleAddRow = () => {
    const nextColor = COLOR_PRESETS[rows.length % COLOR_PRESETS.length];
    const lastNumber = rows[rows.length - 1]?.designNumber.trim();
    const numericMatch = lastNumber && /^\d+$/.test(lastNumber) ? parseInt(lastNumber, 10) : null;
    const nextSuggested = numericMatch !== null ? String(numericMatch + 1) : '';
    const safeSuggested =
      nextSuggested &&
      !existingVariants.some((v) => v.designNumber.trim().toLowerCase() === nextSuggested.toLowerCase()) &&
      !rows.some((r) => r.designNumber.trim().toLowerCase() === nextSuggested.toLowerCase())
        ? nextSuggested
        : '';

    setRows((prev) => [
      ...prev,
      {
        id: createId(),
        designNumber: safeSuggested,
        colorName: '',
        colorHex: nextColor.hex,
        priceInput: '',
        notes: '',
        files: [],
      },
    ]);
  };

  const handleRemoveRow = (rowId: string) => {
    setRows((prev) => {
      const target = prev.find((r) => r.id === rowId);
      if (target) {
        target.files.forEach((f) => URL.revokeObjectURL(f.previewUrl));
      }
      return prev.filter((r) => r.id !== rowId);
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setError(null);

    if (mode === 'new') {
      if (!mainDesignCode.trim()) {
        setError('Please enter a Main Design ID (e.g. MD-001).');
        return;
      }
      if (duplicateMainError) {
        setError(duplicateMainError);
        return;
      }
    } else if (!selectedMainId) {
      setError('Please select an existing Main Design.');
      return;
    }

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      if (!row.designNumber.trim()) {
        setError(`Color #${i + 1}: Please enter a unique Design Number.`);
        return;
      }
      if (!row.colorName.trim()) {
        setError(`Color #${i + 1}: Please enter a Color name (e.g. Red, Blue).`);
        return;
      }
      if (rowDuplicateErrors[row.id]) {
        setError(rowDuplicateErrors[row.id]);
        return;
      }
    }

    setSaving(true);
    try {
      // Wait for all already-running background compressions in parallel (usually instant!)
      const saveTask = async () => {
        const defaultMainPrice = parsePriceInput(mainPriceInput);

        const payloadVariants = await Promise.all(
          rows.map(async (r) => {
            const readyPhotos: ReadyPhotoInput[] = await Promise.all(
              r.files.map(async (df, idx) => ({
                fileName: df.file.name || `${r.designNumber.trim()}_${idx + 1}.jpg`,
                compressed: await df.compressionPromise,
              })),
            );
            return {
              designNumber: r.designNumber.trim(),
              colorName: r.colorName.trim(),
              colorHex: r.colorHex,
              price: parsePriceInput(r.priceInput) ?? defaultMainPrice,
              notes: r.notes.trim(),
              files: r.files.map((f) => f.file),
              readyPhotos,
            };
          }),
        );

        if (mode === 'new') {
          const cleanedDetails = cleanGarmentDetails(details);
          const autoSeo = generateProductSeo({
            mainDesignCode: mainDesignCode.trim(),
            title: title.trim(),
            description: description.trim(),
            category: category.trim() || undefined,
            details: cleanedDetails,
            price: defaultMainPrice,
            variants: payloadVariants.map((v) => ({
              colorName: v.colorName,
              designNumber: v.designNumber,
            })),
            storeName,
            existingDesigns: existingMainDesigns,
          });
          const mergedSeo = seoTouched
            ? cleanProductSeo({
                metaTitle: seo.metaTitle?.trim() || autoSeo.metaTitle,
                metaDescription: seo.metaDescription?.trim() || autoSeo.metaDescription,
                focusKeyword: seo.focusKeyword?.trim() || autoSeo.focusKeyword,
                secondaryKeywords:
                  seo.secondaryKeywords && seo.secondaryKeywords.length > 0
                    ? seo.secondaryKeywords
                    : autoSeo.secondaryKeywords,
                slug: seo.slug?.trim() || autoSeo.slug,
                imageAlt: seo.imageAlt?.trim() || autoSeo.imageAlt,
                tags: seo.tags && seo.tags.length > 0 ? seo.tags : autoSeo.tags,
                updatedAt: new Date().toISOString(),
              })
            : autoSeo;

          const createdMainId = await createMainDesignWithVariants({
            mainDesignCode: mainDesignCode.trim(),
            title: title.trim(),
            description: description.trim(),
            category: category.trim() || undefined,
            price: defaultMainPrice,
            details: cleanedDetails,
            seo: mergedSeo,
            variants: payloadVariants,
          });
          void syncSingleMainDesignToCloud(createdMainId).catch(() => {
            // Non-blocking: owner can also publish anytime from Settings
          });
          onSaved(
            `Saved ${mainDesignCode.trim()} with ${payloadVariants.length} ${
              payloadVariants.length === 1 ? 'color' : 'colors'
            }.`,
            createdMainId,
          );
        } else {
          await addVariantsToMainDesign(selectedMainId, payloadVariants);
          void syncSingleMainDesignToCloud(selectedMainId).catch(() => {
            // Non-blocking
          });
          const parent = existingMainById.get(selectedMainId);
          onSaved(
            `Added ${payloadVariants.length} ${
              payloadVariants.length === 1 ? 'color' : 'colors'
            } to ${parent?.mainDesignCode ?? 'design'}.`,
            selectedMainId,
          );
        }
      };

      // Safety guard so Saving... can NEVER hang indefinitely on Android
      await new Promise<void>((resolve, reject) => {
        const timer = window.setTimeout(() => {
          reject(new Error('Saving took too long. Please try again with smaller or fewer photos.'));
        }, 12000);
        saveTask().then(
          () => {
            window.clearTimeout(timer);
            resolve();
          },
          (err) => {
            window.clearTimeout(timer);
            reject(err);
          },
        );
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save design.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Add garment design"
    >
      <div className="flex w-full max-w-2xl max-h-[94dvh] flex-col rounded-t-3xl sm:rounded-2xl bg-[#F8F8FA] shadow-2xl overflow-hidden">
        {/* Sheet Header */}
        <div className="flex items-center justify-between px-5 py-3.5 bg-white border-b border-[#E4E5EB] shrink-0">
          <h2 className="text-lg font-bold text-[#14161A]">
            {mode === 'new' ? t('modeNewMain', lang) : t('modeAddToExisting', lang)}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-full text-[#555963] hover:bg-[#F1F2F6] transition-colors"
            aria-label={t('close', lang, true)}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Form Body */}
        <form
          id="add-design-form"
          onSubmit={(e) => void handleSubmit(e)}
          className="flex-1 overflow-y-auto px-3 sm:px-5 py-3.5 space-y-4"
        >
          {/* Mode Switcher */}
          {existingMainDesigns.length > 0 ? (
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#ECEEF3] p-1">
              <button
                type="button"
                onClick={() => {
                  setMode('new');
                  setError(null);
                }}
                className={`min-h-[40px] rounded-lg px-3 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap truncate ${
                  mode === 'new'
                    ? 'bg-white text-[#14161A] shadow-xs'
                    : 'text-[#555963] hover:text-[#14161A]'
                }`}
              >
                {t('modeNewMain', lang, true)}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('existing');
                  if (!selectedMainId && existingMainDesigns[0]) {
                    setSelectedMainId(existingMainDesigns[0].id);
                  }
                  setError(null);
                }}
                className={`min-h-[40px] rounded-lg px-3 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap truncate ${
                  mode === 'existing'
                    ? 'bg-white text-[#14161A] shadow-xs'
                    : 'text-[#555963] hover:text-[#14161A]'
                }`}
              >
                {t('modeAddToExisting', lang, true)}
              </button>
            </div>
          ) : null}

          {/* Parent Main Design Section */}
          <div className="rounded-2xl bg-white border border-[#E4E5EB] p-3.5 space-y-3">
            {mode === 'new' ? (
              <>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-semibold text-[#555963] mb-1">
                      {t('mainDesignIdLabel', lang)} <span className="text-[#B91C1C]">*</span>
                    </label>
                    <input
                      type="text"
                      value={mainDesignCode}
                      onChange={(e) => {
                        setMainDesignCode(e.target.value);
                        setError(null);
                      }}
                      placeholder="MD-001"
                      className={`w-full min-h-[44px] rounded-xl border px-3 font-mono text-base font-semibold text-[#14161A] placeholder:font-sans placeholder:font-normal placeholder:text-[#9AA0AE] focus:outline-none focus:ring-2 focus:ring-[#1D2B4F]/20 ${
                        duplicateMainError
                          ? 'border-[#B91C1C] bg-[#FEF2F2]'
                          : 'border-[#D4D7DF] focus:border-[#1D2B4F]'
                      }`}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#555963] mb-1">
                      {t('priceLabel', lang)}
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={mainPriceInput}
                      onChange={(e) => setMainPriceInput(e.target.value.replace(/[^0-9.]/g, ''))}
                      placeholder="e.g. 450"
                      className="w-full min-h-[44px] rounded-xl border border-[#D4D7DF] px-3 font-mono text-base font-semibold text-[#14161A] placeholder:font-sans placeholder:font-normal placeholder:text-[#9AA0AE] focus:border-[#1D2B4F] focus:outline-none focus:ring-2 focus:ring-[#1D2B4F]/20"
                    />
                  </div>
                </div>
                {duplicateMainError ? (
                  <p className="flex items-center gap-1.5 text-xs font-medium text-[#B91C1C]">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>{duplicateMainError}</span>
                  </p>
                ) : null}

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-semibold text-[#555963] mb-1">
                      {t('mainDesignTitleLabel', lang)}
                    </label>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="e.g. Cotton Kurti"
                      className="w-full min-h-[42px] rounded-xl border border-[#D4D7DF] px-3 text-sm text-[#14161A] placeholder:text-[#9AA0AE] focus:border-[#1D2B4F] focus:outline-none focus:ring-2 focus:ring-[#1D2B4F]/20"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#555963] mb-1">
                      {t('categoryLabel', lang)}
                    </label>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className="w-full min-h-[42px] rounded-xl border border-[#D4D7DF] bg-white px-2.5 text-sm text-[#14161A] focus:border-[#1D2B4F] focus:outline-none focus:ring-2 focus:ring-[#1D2B4F]/20"
                    >
                      <option value="">None</option>
                      {categories.map((cat) => (
                        <option key={cat.name} value={cat.name}>
                          {lang === 'hi' ? cat.hi : cat.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#555963] mb-1">
                    {t('descriptionLabel', lang)}
                  </label>
                  <textarea
                    rows={2}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Fabric details, neck style, work notes..."
                    className="w-full rounded-xl border border-[#D4D7DF] px-3 py-2 text-sm text-[#14161A] placeholder:text-[#9AA0AE] focus:border-[#1D2B4F] focus:outline-none focus:ring-2 focus:ring-[#1D2B4F]/20 resize-none"
                  />
                </div>

                <ProductDetailsEditor value={details} onChange={setDetails} />

                <ProductSeoEditor
                  value={seo}
                  onChange={(next) => {
                    setSeo(next);
                    setSeoTouched(true);
                  }}
                  mainDesignCode={mainDesignCode}
                  title={title}
                  description={description}
                  category={category}
                  price={parsePriceInput(mainPriceInput)}
                  details={details}
                  variants={rows.map((r) => ({
                    colorName: r.colorName,
                    designNumber: r.designNumber,
                  }))}
                  storeName={storeName}
                  allMainDesigns={existingMainDesigns}
                />
              </>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-[#555963] mb-1">
                  {t('selectMainDesign', lang)} <span className="text-[#B91C1C]">*</span>
                </label>
                <select
                  value={selectedMainId}
                  onChange={(e) => setSelectedMainId(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-[#D4D7DF] bg-white px-3 text-sm font-semibold text-[#14161A] focus:border-[#1D2B4F] focus:outline-none focus:ring-2 focus:ring-[#1D2B4F]/20"
                >
                  {existingMainDesigns.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.mainDesignCode}
                      {m.price ? ` (₹${m.price})` : ''}
                      {m.title ? ` — ${m.title}` : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Design Numbers & Colors Section */}
          <div className="space-y-3">
            <div className="flex items-center justify-between px-1">
              <h3 className="text-sm font-bold text-[#14161A]">
                {t('designNumberLabel', lang, true)} &amp; {t('colorNameLabel', lang, true)} ({rows.length})
              </h3>
              <span className="text-xs text-[#7F8594]">Unique number per color</span>
            </div>

            {rows.map((row, index) => {
              const dupErr = rowDuplicateErrors[row.id];
              return (
                <div
                  key={row.id}
                  className="rounded-2xl bg-white border border-[#E4E5EB] p-3.5 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#555963]">
                      <ColorDot hex={row.colorHex} size="md" />
                      <span>Color #{index + 1}</span>
                    </div>
                    {rows.length > 1 ? (
                      <button
                        type="button"
                        onClick={() => handleRemoveRow(row.id)}
                        className="inline-flex h-9 items-center gap-1 rounded-lg px-2 text-xs font-medium text-[#B91C1C] hover:bg-[#FEF2F2] transition-colors"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Remove</span>
                      </button>
                    ) : null}
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-xs font-semibold text-[#555963] mb-1">
                        {t('designNumberLabel', lang)} <span className="text-[#B91C1C]">*</span>
                      </label>
                      <input
                        type="text"
                        value={row.designNumber}
                        onChange={(e) => updateRow(row.id, { designNumber: e.target.value })}
                        placeholder="e.g. 501"
                        inputMode="text"
                        className={`w-full min-h-[44px] rounded-xl border px-3 font-mono text-base font-bold text-[#14161A] placeholder:font-sans placeholder:font-normal placeholder:text-[#9AA0AE] focus:outline-none focus:ring-2 focus:ring-[#1D2B4F]/20 ${
                          dupErr
                            ? 'border-[#B91C1C] bg-[#FEF2F2]'
                            : 'border-[#D4D7DF] focus:border-[#1D2B4F]'
                        }`}
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#555963] mb-1">
                        {t('priceLabel', lang)}
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={row.priceInput}
                        onChange={(e) =>
                          updateRow(row.id, { priceInput: e.target.value.replace(/[^0-9.]/g, '') })
                        }
                        placeholder={mainPriceInput ? `${mainPriceInput}` : 'e.g. 450'}
                        className="w-full min-h-[44px] rounded-xl border border-[#D4D7DF] px-3 font-mono text-base font-semibold text-[#14161A] placeholder:font-sans placeholder:font-normal placeholder:text-[#9AA0AE] focus:border-[#1D2B4F] focus:outline-none focus:ring-2 focus:ring-[#1D2B4F]/20"
                      />
                    </div>
                  </div>

                  {dupErr ? (
                    <p className="flex items-start gap-1 text-xs font-medium text-[#B91C1C]">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                      <span>{dupErr}</span>
                    </p>
                  ) : null}

                  <div>
                    <label className="block text-xs font-semibold text-[#555963] mb-1">
                      {t('colorNameLabel', lang)} <span className="text-[#B91C1C]">*</span>
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={row.colorName}
                        onChange={(e) => handleColorNameChange(row.id, e.target.value)}
                        placeholder="e.g. Red, Blue, Black"
                        className="flex-1 min-w-0 min-h-[44px] rounded-xl border border-[#D4D7DF] px-3 text-sm font-medium text-[#14161A] placeholder:text-[#9AA0AE] focus:border-[#1D2B4F] focus:outline-none focus:ring-2 focus:ring-[#1D2B4F]/20"
                      />
                      <label
                        className="flex h-[44px] w-[44px] shrink-0 cursor-pointer items-center justify-center rounded-xl border border-[#D4D7DF] bg-white hover:bg-[#F3F4F8]"
                        title="Pick custom swatch color"
                      >
                        <ColorDot hex={row.colorHex} size="lg" />
                        <input
                          type="color"
                          value={row.colorHex}
                          onChange={(e) => updateRow(row.id, { colorHex: e.target.value })}
                          className="sr-only"
                        />
                      </label>
                    </div>
                  </div>

                  {/* Quick Color Presets */}
                  <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                    {COLOR_PRESETS.slice(0, 10).map((preset) => {
                      const active = row.colorName.trim().toLowerCase() === preset.name.toLowerCase();
                      return (
                        <button
                          key={preset.name}
                          type="button"
                          onClick={() =>
                            updateRow(row.id, {
                              colorName: preset.name,
                              colorHex: preset.hex,
                            })
                          }
                          className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                            active
                              ? 'border-[#1D2B4F] bg-[#1D2B4F] text-white'
                              : 'border-[#E4E5EB] bg-[#F8F8FA] text-[#3A3E47] hover:border-[#C7CAD4]'
                          }`}
                        >
                          <ColorDot hex={preset.hex} size="sm" />
                          <span>{lang === 'hi' ? preset.hi.split('/')[0].trim() : preset.name}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Photo Upload Controls */}
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => galleryInputRefs.current[row.id]?.click()}
                        className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-dashed border-[#BFC4D1] bg-[#F8F8FA] px-3 text-xs font-semibold text-[#14161A] hover:bg-[#F1F2F6] transition-colors"
                      >
                        <ImagePlus className="h-4 w-4 text-[#1D2B4F]" />
                        <span>{t('uploadPhotos', lang, true)}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => cameraInputRefs.current[row.id]?.click()}
                        className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-dashed border-[#BFC4D1] bg-[#F8F8FA] px-3 text-xs font-semibold text-[#14161A] hover:bg-[#F1F2F6] transition-colors"
                      >
                        <Camera className="h-4 w-4 text-[#1D2B4F]" />
                        <span>{t('takePhoto', lang, true)}</span>
                      </button>

                      <input
                        ref={(el) => {
                          galleryInputRefs.current[row.id] = el;
                        }}
                        type="file"
                        accept="image/*"
                        multiple
                        className="hidden"
                        onChange={(e) => {
                          handleAddFiles(row.id, e.target.files);
                          e.target.value = '';
                        }}
                      />
                      <input
                        ref={(el) => {
                          cameraInputRefs.current[row.id] = el;
                        }}
                        type="file"
                        accept="image/*"
                        capture="environment"
                        className="hidden"
                        onChange={(e) => {
                          handleAddFiles(row.id, e.target.files);
                          e.target.value = '';
                        }}
                      />
                    </div>

                    {row.files.length > 0 ? (
                      <div className="flex gap-2 overflow-x-auto no-scrollbar pt-1">
                        {row.files.map((df, pIdx) => (
                          <div
                            key={df.id}
                            className="relative h-24 w-20 shrink-0 overflow-hidden rounded-lg border border-[#E4E5EB] bg-[#F1F2F6]"
                          >
                            <img
                              src={df.previewUrl}
                              alt={`Selected preview ${pIdx + 1}`}
                              className="h-full w-full object-cover"
                            />
                            {pIdx === 0 ? (
                              <span className="absolute bottom-0 left-0 right-0 bg-black/60 py-0.5 text-center text-[10px] font-medium text-white">
                                Cover
                              </span>
                            ) : null}
                            <button
                              type="button"
                              onClick={() => handleRemoveFile(row.id, df.id)}
                              className="absolute top-1 right-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/70 text-white hover:bg-black"
                              aria-label="Remove photo"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>
                </div>
              );
            })}

            <button
              type="button"
              onClick={handleAddRow}
              className="w-full min-h-[46px] flex items-center justify-center gap-2 rounded-xl border border-[#C7CAD4] bg-white px-4 text-sm font-semibold text-[#1D2B4F] hover:bg-[#F3F4F8] active:scale-[0.99] transition-all"
            >
              <Plus className="h-4 w-4" />
              <span>{t('addAnotherColor', lang, true)}</span>
            </button>
          </div>

          {error ? (
            <div className="flex items-start gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-3 text-sm font-medium text-[#B91C1C]">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          ) : null}
        </form>

        {/* Sticky Footer Action */}
        <div className="border-t border-[#E4E5EB] bg-white px-4 py-3 pb-safe flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="min-h-[48px] rounded-xl border border-[#D4D7DF] bg-white px-5 text-sm font-semibold text-[#14161A] hover:bg-[#F3F4F8] transition-colors"
          >
            {t('cancel', lang, true)}
          </button>
          <button
            type="submit"
            form="add-design-form"
            disabled={saving}
            className="flex-1 min-h-[48px] rounded-xl bg-[#1D2B4F] px-5 text-sm font-semibold text-white hover:bg-[#15203B] active:scale-[0.99] disabled:opacity-60 transition-all"
          >
            {saving ? t('saving', lang, true) : t('saveDesign', lang, true)}
          </button>
        </div>
      </div>
    </div>
  );
};
