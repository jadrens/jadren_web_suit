export type StroopColorId = "red" | "blue" | "green" | "amber";
export type StroopTaskMode = "ink" | "switch";
export type StroopPromptType = "ink" | "word";
export type StroopSessionLength = 20 | 30 | 40;
export type StroopConflictLevel = "balanced" | "classic" | "hard";

export interface StroopSettings {
  taskMode: StroopTaskMode;
  trials: StroopSessionLength;
  conflict: StroopConflictLevel;
}

export interface StroopTrial {
  index: number;
  wordColor: StroopColorId;
  inkColor: StroopColorId;
  prompt: StroopPromptType;
  congruent: boolean;
  expected: StroopColorId;
}

export interface StroopResponseRecord {
  trial: StroopTrial;
  chosen: StroopColorId;
  isCorrect: boolean;
  rtMs: number;
}

export interface StroopSummary {
  total: number;
  correct: number;
  accuracy: number;
  avgRtMs: number;
  congruentAvgRtMs: number | null;
  incongruentAvgRtMs: number | null;
  stroopEffectMs: number | null;
}

export interface StroopStats {
  sessions: number;
  bestAccuracy: number;
  fastestAvgRtMs: number;
}

export const STROOP_COLORS: readonly StroopColorId[] = ["red", "blue", "green", "amber"] as const;
export const STROOP_TRIAL_COUNTS: readonly StroopSessionLength[] = [20, 30, 40] as const;

export const STROOP_CONFLICT_RATE: Record<StroopConflictLevel, number> = {
  balanced: 0.5,
  classic: 0.75,
  hard: 0.9,
};

export const STROOP_COLOR_HEX: Record<StroopColorId, { light: string; dark: string }> = {
  red: { light: "#d32f2f", dark: "#ef5350" },
  blue: { light: "#1976d2", dark: "#42a5f5" },
  green: { light: "#2e7d32", dark: "#66bb6a" },
  amber: { light: "#d97706", dark: "#fbbf24" },
};

export const DEFAULT_STROOP_SETTINGS: StroopSettings = {
  taskMode: "ink",
  trials: 20,
  conflict: "classic",
};

export const EMPTY_STROOP_STATS: StroopStats = {
  sessions: 0,
  bestAccuracy: 0,
  fastestAvgRtMs: 0,
};

export function generateStroopTrial(
  index: number,
  settings: StroopSettings,
  previous: StroopTrial | null = null,
  rng: () => number = Math.random
): StroopTrial {
  const incongruentRate = STROOP_CONFLICT_RATE[settings.conflict];
  const congruent = rng() >= incongruentRate;
  const prompt: StroopPromptType = settings.taskMode === "switch"
    ? (rng() < 0.5 ? "ink" : "word")
    : "ink";

  const drawPair = (): { wordColor: StroopColorId; inkColor: StroopColorId } => {
    const wordColor = STROOP_COLORS[Math.floor(rng() * STROOP_COLORS.length)];
    if (congruent) return { wordColor, inkColor: wordColor };
    const others = STROOP_COLORS.filter((color) => color !== wordColor);
    const inkColor = others[Math.floor(rng() * others.length)];
    return { wordColor, inkColor };
  };

  let pair = drawPair();
  for (let attempt = 0; attempt < 4; attempt++) {
    if (!previous || pair.wordColor !== previous.wordColor || pair.inkColor !== previous.inkColor) break;
    pair = drawPair();
  }

  const expected = prompt === "ink" ? pair.inkColor : pair.wordColor;
  return {
    index,
    wordColor: pair.wordColor,
    inkColor: pair.inkColor,
    prompt,
    congruent,
    expected,
  };
}

export function summarizeStroopSession(records: readonly StroopResponseRecord[]): StroopSummary {
  const total = records.length;
  const correctRecords = records.filter((item) => item.isCorrect);
  const correct = correctRecords.length;
  const accuracy = total > 0 ? Math.round((correct / total) * 100) : 0;

  const avg = (items: readonly StroopResponseRecord[]): number | null => {
    if (items.length === 0) return null;
    const sum = items.reduce((acc, item) => acc + item.rtMs, 0);
    return Math.round(sum / items.length);
  };

  const avgRtMs = avg(correctRecords) ?? (avg(records) ?? 0);
  const congruentAvgRtMs = avg(correctRecords.filter((item) => item.trial.congruent));
  const incongruentAvgRtMs = avg(correctRecords.filter((item) => !item.trial.congruent));
  const stroopEffectMs = congruentAvgRtMs !== null && incongruentAvgRtMs !== null
    ? incongruentAvgRtMs - congruentAvgRtMs
    : null;

  return {
    total,
    correct,
    accuracy,
    avgRtMs,
    congruentAvgRtMs,
    incongruentAvgRtMs,
    stroopEffectMs,
  };
}

export function normalizeStroopSettings(raw: unknown): StroopSettings {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_STROOP_SETTINGS };
  const input = raw as Partial<Record<keyof StroopSettings, unknown>>;
  const taskMode: StroopTaskMode = input.taskMode === "ink" || input.taskMode === "switch"
    ? input.taskMode
    : DEFAULT_STROOP_SETTINGS.taskMode;
  const trials: StroopSessionLength = typeof input.trials === "number" && (STROOP_TRIAL_COUNTS as readonly number[]).includes(input.trials)
    ? input.trials as StroopSessionLength
    : DEFAULT_STROOP_SETTINGS.trials;
  const conflict: StroopConflictLevel = input.conflict === "balanced" || input.conflict === "classic" || input.conflict === "hard"
    ? input.conflict
    : DEFAULT_STROOP_SETTINGS.conflict;

  return { taskMode, trials, conflict };
}

export function normalizeStroopStats(raw: unknown): StroopStats {
  if (!raw || typeof raw !== "object") return { ...EMPTY_STROOP_STATS };
  const input = raw as Partial<Record<keyof StroopStats, unknown>>;
  const nonNegativeInt = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0);
  return {
    sessions: nonNegativeInt(input.sessions),
    bestAccuracy: Math.min(100, nonNegativeInt(input.bestAccuracy)),
    fastestAvgRtMs: nonNegativeInt(input.fastestAvgRtMs),
  };
}
