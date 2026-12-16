export type SpatialGridSize = 3 | 4 | 5;
export type SpatialRule = "forward" | "backward";
export type SpatialMode = "random" | "forward" | "backward";
export type SpatialPace = "slow" | "normal" | "fast";

export interface SpatialSpanSettings {
  gridSize: SpatialGridSize;
  mode: SpatialMode;
  pace: SpatialPace;
  length: number;
  adaptive: boolean;
  sound: boolean;
}

export interface SpatialSpanStats {
  total: number;
  correct: number;
  streak: number;
  bestStreak: number;
  bestSpan: number;
}

export const SPATIAL_GRID_SIZES: readonly SpatialGridSize[] = [3, 4, 5] as const;
export const MIN_SPATIAL_SPAN = 3;
export const MAX_SPATIAL_SPAN = 12;

export const SPATIAL_PACE_MS: Record<SpatialPace, { showMs: number; gapMs: number }> = {
  slow: { showMs: 900, gapMs: 260 },
  normal: { showMs: 650, gapMs: 220 },
  fast: { showMs: 420, gapMs: 160 },
};

export const DEFAULT_SPATIAL_SETTINGS: SpatialSpanSettings = {
  gridSize: 4,
  mode: "random",
  pace: "normal",
  length: 4,
  adaptive: true,
  sound: true,
};

export const EMPTY_SPATIAL_STATS: SpatialSpanStats = {
  total: 0,
  correct: 0,
  streak: 0,
  bestStreak: 0,
  bestSpan: 0,
};

export function maxSpanForGrid(gridSize: SpatialGridSize): number {
  return Math.min(MAX_SPATIAL_SPAN, gridSize * gridSize);
}

export function clampSpatialLength(value: number, gridSize: SpatialGridSize): number {
  const upper = maxSpanForGrid(gridSize);
  if (!Number.isFinite(value)) return Math.min(upper, DEFAULT_SPATIAL_SETTINGS.length);
  return Math.min(upper, Math.max(MIN_SPATIAL_SPAN, Math.round(value)));
}

export function generateSpatialSequence(
  gridSize: SpatialGridSize,
  rawLength: number,
  rng: () => number = Math.random
): number[] {
  const totalCells = gridSize * gridSize;
  const length = clampSpatialLength(rawLength, gridSize);
  const pool = Array.from({ length: totalCells }, (_, index) => index);
  for (let index = pool.length - 1; index > 0; index--) {
    const swap = Math.floor(rng() * (index + 1));
    [pool[index], pool[swap]] = [pool[swap], pool[index]];
  }
  return pool.slice(0, length);
}

export function pickSpatialRule(
  mode: SpatialMode,
  lastRule: SpatialRule | null = null,
  rng: () => number = Math.random
): SpatialRule {
  if (mode === "forward" || mode === "backward") return mode;
  if (lastRule && rng() < 0.65) {
    return lastRule === "forward" ? "backward" : "forward";
  }
  return rng() < 0.5 ? "forward" : "backward";
}

export function expectedSpatialSequence(sequence: readonly number[], rule: SpatialRule): number[] {
  return rule === "backward" ? [...sequence].reverse() : [...sequence];
}

export function evaluateSpatialAnswer(
  expected: readonly number[],
  tapped: readonly number[]
): { isCorrect: boolean; matches: boolean[] } {
  const matches = expected.map((cell, index) => tapped[index] === cell);
  const isCorrect = tapped.length === expected.length && matches.every(Boolean);
  return { isCorrect, matches };
}

export function nextAdaptiveSpatialLength(
  current: number,
  gridSize: SpatialGridSize,
  consecutiveCorrect: number,
  consecutiveWrong: number,
  isCorrect: boolean
): {
  length: number;
  consecutiveCorrect: number;
  consecutiveWrong: number;
  delta: -1 | 0 | 1;
} {
  const clamped = clampSpatialLength(current, gridSize);
  if (isCorrect) {
    const nextCorrect = consecutiveCorrect + 1;
    if (nextCorrect >= 2) {
      const nextLength = clampSpatialLength(clamped + 1, gridSize);
      return {
        length: nextLength,
        consecutiveCorrect: 0,
        consecutiveWrong: 0,
        delta: nextLength > clamped ? 1 : 0,
      };
    }
    return { length: clamped, consecutiveCorrect: nextCorrect, consecutiveWrong: 0, delta: 0 };
  }

  const nextWrong = consecutiveWrong + 1;
  if (nextWrong >= 2) {
    const nextLength = clampSpatialLength(clamped - 1, gridSize);
    return {
      length: nextLength,
      consecutiveCorrect: 0,
      consecutiveWrong: 0,
      delta: nextLength < clamped ? -1 : 0,
    };
  }
  return { length: clamped, consecutiveCorrect: 0, consecutiveWrong: nextWrong, delta: 0 };
}

export function normalizeSpatialSettings(raw: unknown): SpatialSpanSettings {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_SPATIAL_SETTINGS };
  const input = raw as Partial<Record<keyof SpatialSpanSettings, unknown>>;
  const gridSize: SpatialGridSize = typeof input.gridSize === "number" && (SPATIAL_GRID_SIZES as readonly number[]).includes(input.gridSize)
    ? input.gridSize as SpatialGridSize
    : DEFAULT_SPATIAL_SETTINGS.gridSize;
  const mode: SpatialMode = input.mode === "random" || input.mode === "forward" || input.mode === "backward"
    ? input.mode
    : DEFAULT_SPATIAL_SETTINGS.mode;
  const pace: SpatialPace = typeof input.pace === "string" && Object.hasOwn(SPATIAL_PACE_MS, input.pace)
    ? input.pace as SpatialPace
    : DEFAULT_SPATIAL_SETTINGS.pace;
  const length = typeof input.length === "number"
    ? clampSpatialLength(input.length, gridSize)
    : clampSpatialLength(DEFAULT_SPATIAL_SETTINGS.length, gridSize);

  return {
    gridSize,
    mode,
    pace,
    length,
    adaptive: typeof input.adaptive === "boolean" ? input.adaptive : DEFAULT_SPATIAL_SETTINGS.adaptive,
    sound: typeof input.sound === "boolean" ? input.sound : DEFAULT_SPATIAL_SETTINGS.sound,
  };
}

export function normalizeSpatialStats(raw: unknown): SpatialSpanStats {
  if (!raw || typeof raw !== "object") return { ...EMPTY_SPATIAL_STATS };
  const input = raw as Partial<Record<keyof SpatialSpanStats, unknown>>;
  const nonNegativeInt = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0);
  const total = nonNegativeInt(input.total);
  const correct = Math.min(total, nonNegativeInt(input.correct));
  const streak = nonNegativeInt(input.streak);
  const bestStreak = Math.max(streak, nonNegativeInt(input.bestStreak));
  const bestSpan = Math.min(MAX_SPATIAL_SPAN, nonNegativeInt(input.bestSpan));
  return { total, correct, streak, bestStreak, bestSpan };
}
