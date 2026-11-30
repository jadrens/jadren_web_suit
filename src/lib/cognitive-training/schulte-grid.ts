export type SchulteGridSize = 3 | 4 | 5 | 6;
export type SchulteMode = "ascending" | "descending" | "alternating";

export interface SchulteSettings {
  size: SchulteGridSize;
  mode: SchulteMode;
  dimCompleted: boolean;
  centerDot: boolean;
}

export interface SchulteCell {
  id: string;
  label: string;
  orderIndex: number; // 0 .. size*size - 1
}

export interface SchulteBestTimes {
  [key: string]: number; // `${size}:${mode}` -> best ms
}

export const SCHULTE_SIZES: readonly SchulteGridSize[] = [3, 4, 5, 6] as const;

export const DEFAULT_SCHULTE_SETTINGS: SchulteSettings = {
  size: 5,
  mode: "ascending",
  dimCompleted: true,
  centerDot: false,
};

export function schulteRecordKey(size: SchulteGridSize, mode: SchulteMode): string {
  return `${size}:${mode}`;
}

export function buildOrderedLabels(size: SchulteGridSize, mode: SchulteMode): string[] {
  const total = size * size;
  if (mode === "ascending") {
    return Array.from({ length: total }, (_, index) => String(index + 1));
  }
  if (mode === "descending") {
    return Array.from({ length: total }, (_, index) => String(total - index));
  }
  // Trail-Making-style alternating numbers & letters: 1, A, 2, B, 3, C...
  const labels: string[] = [];
  let num = 1;
  let letterIdx = 0;
  for (let index = 0; index < total; index++) {
    if (index % 2 === 0) {
      labels.push(String(num++));
    } else {
      labels.push(String.fromCharCode(65 + (letterIdx % 26)));
      letterIdx += 1;
    }
  }
  return labels;
}

export function generateSchulteGrid(
  size: SchulteGridSize,
  mode: SchulteMode,
  rng: () => number = Math.random
): { cells: SchulteCell[]; orderedLabels: string[] } {
  const orderedLabels = buildOrderedLabels(size, mode);
  const cells: SchulteCell[] = orderedLabels.map((label, orderIndex) => ({
    id: `${orderIndex}-${label}`,
    label,
    orderIndex,
  }));

  for (let index = cells.length - 1; index > 0; index--) {
    const swap = Math.floor(rng() * (index + 1));
    [cells[index], cells[swap]] = [cells[swap], cells[index]];
  }

  return { cells, orderedLabels };
}

export function normalizeSchulteSettings(raw: unknown): SchulteSettings {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_SCHULTE_SETTINGS };
  const input = raw as Partial<Record<keyof SchulteSettings, unknown>>;
  const size: SchulteGridSize = typeof input.size === "number" && (SCHULTE_SIZES as readonly number[]).includes(input.size)
    ? input.size as SchulteGridSize
    : DEFAULT_SCHULTE_SETTINGS.size;
  const mode: SchulteMode = input.mode === "ascending" || input.mode === "descending" || input.mode === "alternating"
    ? input.mode
    : DEFAULT_SCHULTE_SETTINGS.mode;
  return {
    size,
    mode,
    dimCompleted: typeof input.dimCompleted === "boolean" ? input.dimCompleted : DEFAULT_SCHULTE_SETTINGS.dimCompleted,
    centerDot: typeof input.centerDot === "boolean" ? input.centerDot : DEFAULT_SCHULTE_SETTINGS.centerDot,
  };
}

export function normalizeSchulteBestTimes(raw: unknown): SchulteBestTimes {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const result: SchulteBestTimes = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value === "number" && Number.isFinite(value) && value > 0) {
      result[key] = Math.round(value);
    }
  }
  return result;
}
