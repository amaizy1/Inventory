import React, { useState } from 'react';
import { Check, ChevronDown, ChevronUp, Copy, Plus, X } from 'lucide-react';
import type {
  GarmentDetails,
  SizeChartColumn,
  SizeChartMeasurements,
  SizeChartRow,
} from '../types/catalogue';

export const SIZE_PRESETS = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL', 'Free Size'] as const;

export const DEFAULT_SIZE_CHART_COLUMNS: SizeChartColumn[] = [
  { key: 'length', label: 'Length' },
  { key: 'chestBust', label: 'Chest / Bust' },
  { key: 'waist', label: 'Waist' },
  { key: 'hip', label: 'Hip' },
];

const QUICK_COLUMN_PRESETS: SizeChartColumn[] = [
  ...DEFAULT_SIZE_CHART_COLUMNS,
  { key: 'shoulder', label: 'Shoulder' },
  { key: 'sleeve', label: 'Sleeve' },
  { key: 'bottomLength', label: 'Bottom Length' },
  { key: 'thigh', label: 'Thigh' },
  { key: 'inseam', label: 'Inseam' },
  { key: 'hem', label: 'Flare / Hem' },
];

type TextFieldKey = Exclude<
  keyof GarmentDetails,
  'sizes' | 'sizeChart' | 'sizeChartColumns' | 'sizeChartUnit'
>;

interface FieldConfig {
  key: TextFieldKey;
  label: string;
  placeholder: string;
  suggestions?: string[];
}

export const DETAIL_FIELDS: FieldConfig[] = [
  {
    key: 'fabric',
    label: 'Kurta / Top Fabric',
    placeholder: 'e.g. Cotton',
    suggestions: ['Cotton', 'Cotton Blend', 'Rayon', 'Georgette', 'Chiffon', 'Silk', 'Crepe', 'Linen', 'Net'],
  },
  {
    key: 'bottomFabric',
    label: 'Bottomwear Fabric',
    placeholder: 'e.g. Cotton',
    suggestions: ['Cotton', 'Cotton Blend', 'Rayon', 'Silk', 'Lycra', 'Georgette', 'Crepe'],
  },
  {
    key: 'stitchType',
    label: 'Stitch Type',
    placeholder: 'e.g. Stitched',
    suggestions: ['Stitched', 'Semi-Stitched', 'Unstitched'],
  },
  {
    key: 'bottomColor',
    label: 'Bottomwear Color',
    placeholder: 'e.g. White',
  },
  {
    key: 'fitShape',
    label: 'Fit / Shape',
    placeholder: 'e.g. A-line',
    suggestions: ['A-line', 'Straight', 'Anarkali', 'Flared', 'Regular', 'Relaxed'],
  },
  {
    key: 'bottomType',
    label: 'Bottom Type',
    placeholder: 'e.g. Palazzos',
    suggestions: ['Palazzos', 'Pant', 'Salwar', 'Churidar', 'Sharara', 'Gharara', 'Skirt', 'No Bottom'],
  },
  {
    key: 'length',
    label: 'Length',
    placeholder: 'e.g. Knee length',
    suggestions: ['Short', 'Knee length', 'Calf length', 'Ankle length', 'Full length'],
  },
  {
    key: 'sleeveLength',
    label: 'Sleeve Length',
    placeholder: 'e.g. Three-Quarter Sleeves',
    suggestions: ['Sleeveless', 'Short Sleeves', 'Three-Quarter Sleeves', 'Long Sleeves'],
  },
  {
    key: 'netQuantity',
    label: 'Net Quantity (N)',
    placeholder: 'e.g. Single / Set of 2',
    suggestions: ['Single', 'Pack of 2', 'Set of 2', 'Set of 3', 'Couple Set'],
  },
  {
    key: 'dupattaFabric',
    label: 'Dupatta Fabric',
    placeholder: 'e.g. Cotton',
    suggestions: ['Cotton', 'Chiffon', 'Georgette', 'Organza', 'Silk', 'Net', 'No Dupatta'],
  },
  {
    key: 'neck',
    label: 'Neck',
    placeholder: 'e.g. Round',
    suggestions: ['Round', 'V-Neck', 'Mandarin', 'Boat Neck', 'Sweetheart', 'Collared', 'Square'],
  },
  {
    key: 'pattern',
    label: 'Print or Pattern Type',
    placeholder: 'e.g. Batik',
    suggestions: ['Solid', 'Printed', 'Floral', 'Batik', 'Embroidered', 'Bandhani', 'Checked', 'Striped'],
  },
  {
    key: 'dupattaColor',
    label: 'Dupatta Color',
    placeholder: 'e.g. White',
  },
];

function slugifyColumnKey(label: string, existingKeys: Set<string>): string {
  const base =
    label
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'col';
  if (!existingKeys.has(base)) return base;
  let i = 2;
  while (existingKeys.has(`${base}_${i}`)) i++;
  return `${base}_${i}`;
}

export function getActiveChartColumns(columns: SizeChartColumn[] | undefined): SizeChartColumn[] {
  if (Array.isArray(columns) && columns.length > 0) {
    return columns.filter((c) => c.key.trim() && c.label.trim());
  }
  return DEFAULT_SIZE_CHART_COLUMNS;
}

function getUnitMeasurements(
  row: SizeChartRow | undefined,
  unit: 'inch' | 'cm',
  legacyUnit?: 'inch' | 'cm',
): SizeChartMeasurements {
  if (!row) return {};
  const topLevel: SizeChartMeasurements = {};
  for (const [k, v] of Object.entries(row)) {
    if (k === 'size' || k === 'cm') continue;
    if (typeof v === 'string') topLevel[k] = v;
  }
  if (unit === 'cm') {
    if (row.cm) return row.cm;
    if (legacyUnit === 'cm') return topLevel;
    return {};
  }
  if (legacyUnit === 'cm' && !row.cm) {
    return {};
  }
  return topLevel;
}

function hasMeasurements(
  m: SizeChartMeasurements | undefined,
  columns?: SizeChartColumn[],
): boolean {
  if (!m) return false;
  if (columns && columns.length > 0) {
    return columns.some((c) => Boolean(m[c.key]?.trim()));
  }
  return Object.values(m).some((v) => typeof v === 'string' && v.trim().length > 0);
}

function hasAnyMeasurement(row: SizeChartRow, columns?: SizeChartColumn[]): boolean {
  const topLevel: SizeChartMeasurements = {};
  for (const [k, v] of Object.entries(row)) {
    if (k === 'size' || k === 'cm') continue;
    if (typeof v === 'string') topLevel[k] = v;
  }
  return hasMeasurements(topLevel, columns) || hasMeasurements(row.cm, columns);
}

function cleanMeasurementsForColumns(
  raw: SizeChartMeasurements | undefined,
  allowedKeys: Set<string>,
): SizeChartMeasurements | undefined {
  if (!raw) return undefined;
  const cleaned: SizeChartMeasurements = {};
  for (const key of allowedKeys) {
    const val = raw[key]?.trim();
    if (val) cleaned[key] = val;
  }
  return Object.keys(cleaned).length > 0 ? cleaned : undefined;
}

export function cleanGarmentDetails(raw: GarmentDetails | undefined): GarmentDetails | undefined {
  if (!raw) return undefined;
  const cleaned: GarmentDetails = {};
  if (Array.isArray(raw.sizes) && raw.sizes.length > 0) {
    const valid = raw.sizes.map((s) => s.trim()).filter(Boolean);
    if (valid.length > 0) cleaned.sizes = valid;
  }

  const columns = getActiveChartColumns(raw.sizeChartColumns);
  const allowedKeys = new Set(columns.map((c) => c.key));

  if (Array.isArray(raw.sizeChartColumns) && raw.sizeChartColumns.length > 0) {
    cleaned.sizeChartColumns = columns;
  }

  if (Array.isArray(raw.sizeChart) && raw.sizeChart.length > 0) {
    const validRows: SizeChartRow[] = [];
    for (const r of raw.sizeChart) {
      const size = r.size.trim();
      if (!size) continue;
      const inch = cleanMeasurementsForColumns(
        getUnitMeasurements(r, 'inch', raw.sizeChartUnit),
        allowedKeys,
      );
      const cm = cleanMeasurementsForColumns(
        getUnitMeasurements(r, 'cm', raw.sizeChartUnit),
        allowedKeys,
      );
      if (!inch && !cm) continue;
      validRows.push({
        size,
        ...(inch ?? {}),
        ...(cm ? { cm } : {}),
      });
    }
    if (validRows.length > 0) {
      cleaned.sizeChart = validRows;
      cleaned.sizeChartColumns = columns;
      cleaned.sizeChartUnit = raw.sizeChartUnit === 'cm' ? 'cm' : 'inch';
    }
  }
  for (const field of DETAIL_FIELDS) {
    const val = raw[field.key]?.trim();
    if (val) cleaned[field.key] = val;
  }
  return Object.keys(cleaned).length > 0 ? cleaned : undefined;
}

interface ProductDetailsEditorProps {
  value: GarmentDetails;
  onChange: (next: GarmentDetails) => void;
  defaultOpen?: boolean;
}

export const ProductDetailsEditor: React.FC<ProductDetailsEditorProps> = ({
  value,
  onChange,
  defaultOpen = false,
}) => {
  const [expanded, setExpanded] = useState(defaultOpen);
  const [activeEditUnit, setActiveEditUnit] = useState<'inch' | 'cm'>(
    value.sizeChartUnit === 'cm' ? 'cm' : 'inch',
  );
  const [newColName, setNewColName] = useState('');
  const selectedSizes = value.sizes ?? [];
  const existingRows = value.sizeChart ?? [];
  const chartColumns = getActiveChartColumns(value.sizeChartColumns);

  const filledChartCount = existingRows.filter((r) => hasAnyMeasurement(r, chartColumns)).length;
  const filledCount =
    (selectedSizes.length > 0 ? 1 : 0) +
    (filledChartCount > 0 ? 1 : 0) +
    DETAIL_FIELDS.reduce((acc, f) => acc + (value[f.key]?.trim() ? 1 : 0), 0);

  const toggleSize = (size: string) => {
    const exists = selectedSizes.includes(size);
    const nextSizes = exists
      ? selectedSizes.filter((s) => s !== size)
      : [...selectedSizes, size];
    const nextChart = exists
      ? existingRows.filter((r) => r.size !== size)
      : existingRows.some((r) => r.size === size)
        ? existingRows
        : [...existingRows, { size }];
    onChange({
      ...value,
      sizes: nextSizes,
      sizeChart: nextChart,
      sizeChartColumns: chartColumns,
    });
  };

  const handleAddColumn = (rawLabel: string, explicitKey?: string) => {
    const label = rawLabel.trim();
    if (!label) return;
    if (chartColumns.some((c) => c.label.toLowerCase() === label.toLowerCase())) {
      setNewColName('');
      return;
    }
    const existingKeys = new Set(chartColumns.map((c) => c.key));
    const key =
      explicitKey && !existingKeys.has(explicitKey)
        ? explicitKey
        : slugifyColumnKey(label, existingKeys);
    onChange({
      ...value,
      sizeChartColumns: [...chartColumns, { key, label }],
    });
    setNewColName('');
  };

  const handleRemoveColumn = (colKey: string) => {
    if (chartColumns.length <= 1) return;
    const nextCols = chartColumns.filter((c) => c.key !== colKey);
    const allowed = new Set(nextCols.map((c) => c.key));
    const nextRows = existingRows.map((row) => {
      const inch = { ...getUnitMeasurements(row, 'inch', value.sizeChartUnit) };
      const cm = { ...getUnitMeasurements(row, 'cm', value.sizeChartUnit) };
      for (const k of Object.keys(inch)) {
        if (!allowed.has(k)) delete inch[k];
      }
      for (const k of Object.keys(cm)) {
        if (!allowed.has(k)) delete cm[k];
      }
      return {
        size: row.size,
        ...inch,
        ...(hasMeasurements(cm) ? { cm } : {}),
      };
    });
    onChange({
      ...value,
      sizeChartColumns: nextCols,
      sizeChart: nextRows,
      sizeChartUnit: 'inch',
    });
  };

  const updateChartCell = (
    size: string,
    colKey: string,
    nextVal: string,
  ) => {
    const cleanedVal = nextVal.replace(/[^0-9.\-]/g, '');
    const found = existingRows.some((r) => r.size === size);
    const normalizeRow = (row: SizeChartRow): SizeChartRow => {
      const baseInch = getUnitMeasurements(row, 'inch', value.sizeChartUnit);
      const baseCm = getUnitMeasurements(row, 'cm', value.sizeChartUnit);
      return {
        size: row.size,
        ...baseInch,
        ...(hasMeasurements(baseCm) ? { cm: baseCm } : {}),
      };
    };

    const applyPatch = (row: SizeChartRow): SizeChartRow => {
      const baseInch = getUnitMeasurements(row, 'inch', value.sizeChartUnit);
      const baseCm = getUnitMeasurements(row, 'cm', value.sizeChartUnit);
      if (activeEditUnit === 'cm') {
        return {
          size: row.size,
          ...baseInch,
          cm: {
            ...baseCm,
            [colKey]: cleanedVal,
          },
        };
      }
      return {
        size: row.size,
        ...baseInch,
        [colKey]: cleanedVal,
        ...(hasMeasurements(baseCm) ? { cm: baseCm } : {}),
      };
    };

    const nextRows = found
      ? existingRows.map((r) => (r.size === size ? applyPatch(r) : normalizeRow(r)))
      : [...existingRows.map(normalizeRow), applyPatch({ size })];
    onChange({
      ...value,
      sizeChart: nextRows,
      sizeChartColumns: chartColumns,
      sizeChartUnit: 'inch',
    });
  };

  const getChartCell = (size: string, colKey: string): string => {
    const row = existingRows.find((r) => r.size === size);
    return getUnitMeasurements(row, activeEditUnit, value.sizeChartUnit)[colKey] ?? '';
  };

  const availableQuickPresets = QUICK_COLUMN_PRESETS.filter(
    (p) =>
      !chartColumns.some(
        (c) => c.key === p.key || c.label.toLowerCase() === p.label.toLowerCase(),
      ),
  );

  const updateField = (key: TextFieldKey, nextVal: string) => {
    onChange({ ...value, [key]: nextVal });
  };

  // Order chart rows consistently matching SIZE_PRESETS order
  const orderedChartSizes = [
    ...SIZE_PRESETS.filter((s) => selectedSizes.includes(s)),
    ...selectedSizes.filter((s) => !SIZE_PRESETS.includes(s as (typeof SIZE_PRESETS)[number])),
  ];

  return (
    <div className="rounded-xl border border-[#E4E5EB] bg-[#F8F8FA] overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="w-full flex items-center justify-between gap-2 px-3.5 py-3 text-left hover:bg-[#F1F2F6] transition-colors"
      >
        <div className="min-w-0">
          <span className="text-xs font-bold text-[#14161A]">
            Sizes, Size Chart &amp; Product Details
          </span>
          <span className="ml-2 text-[11px] font-medium text-[#7F8594]">
            {filledCount > 0 ? `${filledCount} added` : 'Optional'}
          </span>
        </div>
        {expanded ? (
          <ChevronUp className="h-4 w-4 text-[#555963] shrink-0" />
        ) : (
          <ChevronDown className="h-4 w-4 text-[#555963] shrink-0" />
        )}
      </button>

      {expanded ? (
        <div className="px-3.5 pb-3.5 pt-2 space-y-3 border-t border-[#E4E5EB] bg-white">
          {/* Selectable Size Chips */}
          <div>
            <label className="block text-xs font-semibold text-[#555963] mb-1.5">
              Available Sizes
            </label>
            <div className="flex flex-wrap gap-1.5">
              {SIZE_PRESETS.map((size) => {
                const active = selectedSizes.includes(size);
                return (
                  <button
                    key={size}
                    type="button"
                    onClick={() => toggleSize(size)}
                    className={`min-h-[34px] rounded-full border px-3 text-xs font-semibold transition-colors ${
                      active
                        ? 'border-[#1D2B4F] bg-[#1D2B4F] text-white'
                        : 'border-[#D4D7DF] bg-white text-[#3A3E47] hover:border-[#1D2B4F]'
                    }`}
                  >
                    {size}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Size Chart Measurement Editor (separate independent values for inch & cm) */}
          {orderedChartSizes.length > 0 ? (
            <div className="rounded-xl border border-[#E4E5EB] bg-[#F8F8FA] p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#14161A]">
                  Size Chart <span className="font-medium text-[#7F8594]">(Separate {activeEditUnit})</span>
                </span>
                <div className="inline-flex rounded-lg border border-[#D4D7DF] bg-white p-0.5">
                  {(['inch', 'cm'] as const).map((unit) => (
                    <button
                      key={unit}
                      type="button"
                      onClick={() => setActiveEditUnit(unit)}
                      className={`rounded-md px-2.5 py-1 text-[11px] font-bold transition-colors ${
                        activeEditUnit === unit
                          ? 'bg-[#1D2B4F] text-white'
                          : 'text-[#555963] hover:text-[#14161A]'
                      }`}
                    >
                      {unit}
                    </button>
                  ))}
                </div>
              </div>

              <div className="overflow-x-auto -mx-1 px-1">
                <table className="w-full min-w-[290px] text-center border-collapse">
                  <thead>
                    <tr className="text-[10px] font-semibold text-[#555963] leading-tight">
                      <th className="py-1 pr-1 text-left align-bottom">Size</th>
                      {chartColumns.map((col) => (
                        <th key={col.key} className="py-1 px-0.5 align-bottom">
                          <div className="flex flex-col items-center gap-0.5">
                            <div className="inline-flex items-center gap-0.5">
                              <span className="whitespace-nowrap">{col.label}</span>
                              {chartColumns.length > 1 ? (
                                <button
                                  type="button"
                                  onClick={() => handleRemoveColumn(col.key)}
                                  aria-label={`Remove ${col.label} column`}
                                  title={`Remove ${col.label}`}
                                  className="inline-flex h-4 w-4 items-center justify-center rounded-full text-[#9AA0AE] hover:bg-[#FEE2E2] hover:text-[#B91C1C] transition-colors"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              ) : null}
                            </div>
                            <span className="font-normal text-[#7F8594]">({activeEditUnit})</span>
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E4E5EB]">
                    {orderedChartSizes.map((size) => (
                      <tr key={size}>
                        <td className="py-1.5 pr-1 text-left text-xs font-bold text-[#14161A] whitespace-nowrap">
                          {size}
                        </td>
                        {chartColumns.map((col) => (
                          <td key={col.key} className="py-1 px-0.5">
                            <input
                              type="text"
                              inputMode="decimal"
                              value={getChartCell(size, col.key)}
                              onChange={(e) => updateChartCell(size, col.key, e.target.value)}
                              placeholder="—"
                              className="w-full min-w-[52px] h-8 rounded-md border border-[#D4D7DF] bg-white px-1 text-center font-mono text-xs font-semibold text-[#14161A] placeholder:text-[#B4B9C5] focus:border-[#1D2B4F] focus:outline-none"
                            />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Add / Restore Column Controls */}
              <div className="pt-2 border-t border-[#E4E5EB] space-y-2">
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={newColName}
                    onChange={(e) => setNewColName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddColumn(newColName);
                      }
                    }}
                    placeholder="Add column (e.g. Shoulder)"
                    className="flex-1 min-w-0 h-8 rounded-lg border border-[#D4D7DF] bg-white px-2.5 text-xs font-medium text-[#14161A] placeholder:text-[#9AA0AE] focus:border-[#1D2B4F] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={!newColName.trim()}
                    onClick={() => handleAddColumn(newColName)}
                    className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-[#1D2B4F] px-2.5 text-[11px] font-semibold text-white disabled:opacity-40"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add</span>
                  </button>
                </div>

                {availableQuickPresets.length > 0 ? (
                  <div className="flex flex-wrap gap-1">
                    {availableQuickPresets.slice(0, 6).map((preset) => (
                      <button
                        key={preset.key}
                        type="button"
                        onClick={() => handleAddColumn(preset.label, preset.key)}
                        className="inline-flex items-center gap-0.5 rounded-md border border-dashed border-[#BFC4D1] bg-white px-2 py-0.5 text-[10px] font-semibold text-[#555963] hover:border-[#1D2B4F] hover:text-[#1D2B4F] transition-colors"
                      >
                        <Plus className="h-2.5 w-2.5" />
                        <span>{preset.label}</span>
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}

          {/* 2-column Spec Inputs */}
          <div className="grid grid-cols-2 gap-2.5">
            {DETAIL_FIELDS.map((field) => {
              const listId = field.suggestions ? `gdc-spec-${field.key}` : undefined;
              return (
                <div key={field.key}>
                  <label className="block text-[11px] font-semibold text-[#555963] mb-1 truncate">
                    {field.label}
                  </label>
                  <input
                    type="text"
                    list={listId}
                    value={value[field.key] ?? ''}
                    onChange={(e) => updateField(field.key, e.target.value)}
                    placeholder={field.placeholder}
                    className="w-full min-h-[38px] rounded-lg border border-[#D4D7DF] bg-white px-2.5 text-xs font-medium text-[#14161A] placeholder:text-[#9AA0AE] focus:border-[#1D2B4F] focus:outline-none"
                  />
                  {field.suggestions ? (
                    <datalist id={listId}>
                      {field.suggestions.map((s) => (
                        <option key={s} value={s} />
                      ))}
                    </datalist>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
};

interface ProductDetailsViewProps {
  details?: GarmentDetails;
  activeColorName?: string;
  title?: string;
  onNotify?: (message: string) => void;
}

export const ProductDetailsView: React.FC<ProductDetailsViewProps> = ({
  details,
  activeColorName,
  title,
  onNotify,
}) => {
  const [additionalOpen, setAdditionalOpen] = useState(true);
  const [sizeChartOpen, setSizeChartOpen] = useState(true);
  const [copied, setCopied] = useState(false);

  const legacyUnit = details?.sizeChartUnit;
  const chartColumns = getActiveChartColumns(details?.sizeChartColumns);
  const allChartRows = (details?.sizeChart ?? []).filter(
    (r) => r.size && hasAnyMeasurement(r, chartColumns),
  );
  const hasInchRows = allChartRows.some((r) =>
    hasMeasurements(getUnitMeasurements(r, 'inch', legacyUnit), chartColumns),
  );
  const hasCmRows = allChartRows.some((r) =>
    hasMeasurements(getUnitMeasurements(r, 'cm', legacyUnit), chartColumns),
  );

  const [displayUnit, setDisplayUnit] = useState<'inch' | 'cm'>(
    hasInchRows ? 'inch' : hasCmRows ? 'cm' : 'inch',
  );

  if (!details) return null;

  const sizes = details.sizes?.filter((s) => s.trim()) ?? [];
  const sizeChartRows = allChartRows;

  // 2-column Highlights block (matches screenshot layout)
  const highlights: { label: string; value: string }[] = [];
  if (details.bottomFabric?.trim()) {
    highlights.push({ label: 'Bottomwear Fabric', value: details.bottomFabric.trim() });
  }
  if (activeColorName?.trim()) {
    highlights.push({ label: 'Color', value: activeColorName.trim() });
  } else if (details.fabric?.trim()) {
    highlights.push({ label: 'Kurta / Top Fabric', value: details.fabric.trim() });
  }
  if (details.stitchType?.trim()) {
    highlights.push({ label: 'Stitch Type', value: details.stitchType.trim() });
  }
  if (details.bottomColor?.trim()) {
    highlights.push({ label: 'Bottomwear Color', value: details.bottomColor.trim() });
  }
  if (highlights.length < 4 && activeColorName?.trim() && details.fabric?.trim()) {
    highlights.push({ label: 'Kurta / Top Fabric', value: details.fabric.trim() });
  }

  // Additional Details rows (all populated fields)
  const additionalRows: { label: string; value: string }[] = [];
  const orderedAdditionalKeys: TextFieldKey[] = [
    'fitShape',
    'fabric',
    'bottomType',
    'length',
    'sleeveLength',
    'netQuantity',
    'dupattaFabric',
    'neck',
    'pattern',
    'dupattaColor',
    'bottomFabric',
    'stitchType',
    'bottomColor',
  ];
  const highlightLabels = new Set(highlights.map((h) => h.label));
  for (const key of orderedAdditionalKeys) {
    const val = details[key]?.trim();
    if (!val) continue;
    const cfg = DETAIL_FIELDS.find((f) => f.key === key);
    if (!cfg) continue;
    // Skip duplicates already shown in top Highlights except Fabric which users expect in both
    if (highlightLabels.has(cfg.label) && key !== 'fabric') continue;
    additionalRows.push({ label: cfg.label, value: val });
  }

  if (
    sizes.length === 0 &&
    sizeChartRows.length === 0 &&
    highlights.length === 0 &&
    additionalRows.length === 0
  ) {
    return null;
  }

  const handleCopyAll = () => {
    const lines: string[] = [];
    if (title?.trim()) lines.push(title.trim());
    if (sizes.length > 0) lines.push(`Sizes: ${sizes.join(', ')}`);
    if (sizeChartRows.length > 0) {
      const unitRows = sizeChartRows
        .map((r) => ({ size: r.size, m: getUnitMeasurements(r, displayUnit, legacyUnit) }))
        .filter((x) => hasMeasurements(x.m, chartColumns));
      if (unitRows.length > 0) {
        lines.push(`Size Chart (${displayUnit}):`);
        for (const { size, m } of unitRows) {
          const parts = [`${size}:`];
          for (const col of chartColumns) {
            const val = m[col.key]?.trim();
            if (val) parts.push(`${col.label}-${val}`);
          }
          lines.push(parts.join(' '));
        }
      }
    }
    for (const h of highlights) lines.push(`${h.label}: ${h.value}`);
    for (const r of additionalRows) {
      if (highlights.some((h) => h.label === r.label)) continue;
      lines.push(`${r.label}: ${r.value}`);
    }
    const text = lines.join('\n');
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text).then(
        () => {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1800);
          onNotify?.('Product details copied.');
        },
        () => {
          onNotify?.('Could not copy details.');
        },
      );
    } else {
      onNotify?.('Copy not supported on this browser.');
    }
  };

  return (
    <div className="space-y-2.5">
      {/* Available Sizes + Size Chart */}
      {(sizes.length > 0 || sizeChartRows.length > 0) ? (
        <div className="rounded-2xl bg-white border border-[#E4E5EB] overflow-hidden">
          {sizes.length > 0 ? (
            <div className="p-4 space-y-2.5">
              <h3 className="text-sm font-bold text-[#14161A]">Available Sizes</h3>
              <div className="flex flex-wrap gap-2">
                {sizes.map((size) => (
                  <span
                    key={size}
                    className="inline-flex min-h-[34px] items-center justify-center rounded-full border border-[#3A3E47]/70 bg-white px-4 text-xs font-semibold text-[#14161A]"
                  >
                    {size}
                  </span>
                ))}
              </div>
            </div>
          ) : null}

          {sizeChartRows.length > 0 ? (
            <div className={sizes.length > 0 ? 'border-t border-[#EFEFF4]' : ''}>
              <button
                type="button"
                onClick={() => setSizeChartOpen((prev) => !prev)}
                className="w-full flex items-center justify-between gap-2 px-4 py-3 text-left hover:bg-[#FAFBFD] transition-colors"
              >
                <span className="text-sm font-bold text-[#14161A]">Size Chart</span>
                {sizeChartOpen ? (
                  <ChevronUp className="h-4 w-4 text-[#555963]" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-[#555963]" />
                )}
              </button>

              {sizeChartOpen ? (
                <div className="pb-2">
                  <div className="flex items-center justify-between gap-2 px-4 pb-2.5">
                    <span className="text-xs font-medium text-[#555963]">
                      Measurement unit:
                    </span>
                    <div className="inline-flex rounded-lg border border-[#D4D7DF] bg-[#F1F2F6] p-0.5">
                      {(['inch', 'cm'] as const).map((unit) => (
                        <button
                          key={unit}
                          type="button"
                          onClick={() => setDisplayUnit(unit)}
                          className={`rounded-md px-3 py-1 text-xs font-bold transition-colors ${
                            displayUnit === unit
                              ? 'bg-white text-[#9333EA] border border-[#9333EA]/45 shadow-xs'
                              : 'text-[#555963] hover:text-[#14161A]'
                          }`}
                        >
                          {unit}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-center border-collapse">
                      <thead>
                        <tr className="bg-[#F8F8FA] border-y border-[#EFEFF4] text-[11px] font-semibold text-[#3A3E47] leading-tight">
                          <th className="py-2.5 px-2 text-left pl-4 whitespace-nowrap">Size</th>
                          {chartColumns.map((col, idx) => (
                            <th
                              key={col.key}
                              className={`py-2.5 px-1.5 whitespace-nowrap ${
                                idx === chartColumns.length - 1 ? 'pr-4' : ''
                              }`}
                            >
                              {col.label}
                              <br />
                              <span className="font-normal text-[#7F8594]">({displayUnit})</span>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EFEFF4] text-[13px] tabular-nums">
                        {sizeChartRows.map((row) => {
                          const m = getUnitMeasurements(row, displayUnit, legacyUnit);
                          return (
                            <tr key={row.size}>
                              <td className="py-2.5 px-2 pl-4 text-left font-bold text-[#14161A] whitespace-nowrap">
                                {row.size}
                              </td>
                              {chartColumns.map((col, idx) => (
                                <td
                                  key={col.key}
                                  className={`py-2.5 px-1.5 text-[#3A3E47] ${
                                    idx === chartColumns.length - 1 ? 'pr-4' : ''
                                  }`}
                                >
                                  {m[col.key]?.trim() || '—'}
                                </td>
                              ))}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                    {((displayUnit === 'inch' && !hasInchRows) || (displayUnit === 'cm' && !hasCmRows)) ? (
                      <p className="px-4 py-2 text-center text-xs text-[#7F8594]">
                        No {displayUnit} numbers added yet. Edit design to enter {displayUnit} measurements.
                      </p>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Product Highlights + Additional Details Card (Meesho layout) */}
      {(highlights.length > 0 || additionalRows.length > 0) ? (
        <div className="rounded-2xl bg-white border border-[#E4E5EB] p-4 space-y-4">
          {highlights.length > 0 ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[15px] font-bold text-[#14161A]">Product Highlights</h3>
                <button
                  type="button"
                  onClick={handleCopyAll}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-bold tracking-wide text-[#7E22CE] hover:bg-[#FAF5FF] transition-colors"
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copied ? 'COPIED' : 'COPY'}</span>
                </button>
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-3">
                {highlights.map((item) => (
                  <div key={item.label} className="min-w-0">
                    <div className="text-[11px] font-medium text-[#7F8594] truncate">
                      {item.label}
                    </div>
                    <div className="mt-0.5 text-[13px] font-semibold text-[#14161A] break-words">
                      {item.value}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {additionalRows.length > 0 ? (
            <div className={highlights.length > 0 ? 'pt-3 border-t border-[#EFEFF4]' : ''}>
              <button
                type="button"
                onClick={() => setAdditionalOpen((prev) => !prev)}
                className="w-full flex items-center justify-between gap-2 text-left"
              >
                <span className="text-[15px] font-bold text-[#14161A]">Additional Details</span>
                {additionalOpen ? (
                  <ChevronUp className="h-4 w-4 text-[#555963]" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-[#555963]" />
                )}
              </button>

              {additionalOpen ? (
                <div className="mt-3 space-y-2.5">
                  {additionalRows.map((row) => (
                    <div key={row.label} className="grid grid-cols-12 gap-2 text-[13px] leading-snug">
                      <span className="col-span-5 text-[#7F8594] font-medium">
                        {row.label}
                      </span>
                      <span className="col-span-7 text-[#14161A] font-medium break-words">
                        {row.value}
                      </span>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};
