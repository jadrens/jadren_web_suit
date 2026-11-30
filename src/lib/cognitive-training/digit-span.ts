export type DigitSpanRule =
  | "forward"
  | "backward"
  | "ascending"
  | "descending"
  | "oddThenEven"
  | "plusOne";

export type PresentationMode = "sequential" | "simultaneous";
export type CueTiming = "post" | "pre";
export type PacePreset = "slow" | "normal" | "fast" | "blitz";

export interface DigitSpanSettings {
  enabledRules: DigitSpanRule[];
  cueTiming: CueTiming;
  presentation: PresentationMode;
  pace: PacePreset;
  length: number;
  adaptive: boolean;
  allowRepeats: boolean;
  autoSpeak: boolean;
}

export interface DigitSpanRoundRecord {
  id: number;
  sequence: number[];
  rule: DigitSpanRule;
  expected: number[];
  answer: number[];
  isCorrect: boolean;
  revealed: boolean;
  elapsedMs: number;
}

export interface DigitSpanStats {
  total: number;
  correct: number;
  streak: number;
  bestStreak: number;
  bestSpan: number;
}

export const MIN_SPAN_LENGTH = 3;
export const MAX_SPAN_LENGTH = 12;

export const ALL_DIGIT_SPAN_RULES: readonly DigitSpanRule[] = [
  "forward",
  "backward",
  "ascending",
  "descending",
  "oddThenEven",
  "plusOne",
] as const;

export const DEFAULT_ENABLED_RULES: readonly DigitSpanRule[] = [
  "forward",
  "backward",
  "ascending",
  "descending",
] as const;

export const PACE_TIMING_MS: Record<PacePreset, { showMs: number; gapMs: number; simultaneousPerDigitMs: number }> = {
  slow: { showMs: 1200, gapMs: 260, simultaneousPerDigitMs: 950 },
  normal: { showMs: 850, gapMs: 220, simultaneousPerDigitMs: 700 },
  fast: { showMs: 550, gapMs: 180, simultaneousPerDigitMs: 500 },
  blitz: { showMs: 350, gapMs: 140, simultaneousPerDigitMs: 360 },
};

export const DEFAULT_DIGIT_SPAN_SETTINGS: DigitSpanSettings = {
  enabledRules: [...DEFAULT_ENABLED_RULES],
  cueTiming: "post",
  presentation: "sequential",
  pace: "normal",
  length: 5,
  adaptive: true,
  allowRepeats: false,
  autoSpeak: false,
};

export const EMPTY_DIGIT_SPAN_STATS: DigitSpanStats = {
  total: 0,
  correct: 0,
  streak: 0,
  bestStreak: 0,
  bestSpan: 0,
};

export function clampSpanLength(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_DIGIT_SPAN_SETTINGS.length;
  return Math.min(MAX_SPAN_LENGTH, Math.max(MIN_SPAN_LENGTH, Math.round(value)));
}

export function transformSequence(digits: readonly number[], rule: DigitSpanRule): number[] {
  switch (rule) {
    case "forward":
      return [...digits];
    case "backward":
      return [...digits].reverse();
    case "ascending":
      return [...digits].sort((left, right) => left - right);
    case "descending":
      return [...digits].sort((left, right) => right - left);
    case "oddThenEven":
      return [
        ...digits.filter((digit) => Math.abs(digit) % 2 === 1),
        ...digits.filter((digit) => Math.abs(digit) % 2 === 0),
      ];
    case "plusOne":
      return digits.map((digit) => (digit + 1) % 10);
  }
}

function isTriviallyMonotonic(digits: readonly number[]): boolean {
  if (digits.length < 3) return false;
  let ascending = true;
  let descending = true;
  for (let index = 1; index < digits.length; index++) {
    if (digits[index] < digits[index - 1]) ascending = false;
    if (digits[index] > digits[index - 1]) descending = false;
  }
  return ascending || descending;
}

export function generateDigitSequence(
  rawLength: number,
  options: { allowRepeats?: boolean; rng?: () => number } = {}
): number[] {
  const length = clampSpanLength(rawLength);
  const rng = options.rng ?? Math.random;
  const allowRepeats = Boolean(options.allowRepeats) || length > 10;

  const drawOnce = (): number[] => {
    if (!allowRepeats) {
      const pool = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
      for (let index = pool.length - 1; index > 0; index--) {
        const swap = Math.floor(rng() * (index + 1));
        [pool[index], pool[swap]] = [pool[swap], pool[index]];
      }
      return pool.slice(0, length);
    }

    const result: number[] = [];
    for (let index = 0; index < length; index++) {
      let digit = Math.floor(rng() * 10);
      // Avoid three identical digits in a row so sequences remain varied.
      if (index >= 2 && result[index - 1] === digit && result[index - 2] === digit) {
        digit = (digit + 1 + Math.floor(rng() * 9)) % 10;
      }
      result.push(digit);
    }
    return result;
  };

  for (let attempt = 0; attempt < 6; attempt++) {
    const candidate = drawOnce();
    if (!isTriviallyMonotonic(candidate)) return candidate;
  }
  return drawOnce();
}

export function pickRule(
  enabledRules: readonly DigitSpanRule[],
  lastRule: DigitSpanRule | null = null,
  rng: () => number = Math.random
): DigitSpanRule {
  const valid = enabledRules.filter((rule): rule is DigitSpanRule =>
    (ALL_DIGIT_SPAN_RULES as readonly string[]).includes(rule)
  );
  const pool = valid.length > 0 ? valid : [...DEFAULT_ENABLED_RULES];
  if (pool.length === 1) return pool[0];
  if (lastRule && pool.includes(lastRule) && rng() < 0.7) {
    const others = pool.filter((rule) => rule !== lastRule);
    return others[Math.floor(rng() * others.length)];
  }
  return pool[Math.floor(rng() * pool.length)];
}

export function parseDigits(input: string): number[] {
  return [...input.replace(/\D+/g, "")].map((character) => Number(character));
}

export function evaluateAnswer(expected: readonly number[], input: string): {
  isCorrect: boolean;
  parsed: number[];
  matches: boolean[];
} {
  const parsed = parseDigits(input);
  const matches = expected.map((digit, index) => parsed[index] === digit);
  const isCorrect = parsed.length === expected.length && matches.every(Boolean);
  return { isCorrect, parsed, matches };
}

export function nextAdaptiveLength(
  current: number,
  consecutiveCorrect: number,
  consecutiveWrong: number,
  isCorrect: boolean
): {
  length: number;
  consecutiveCorrect: number;
  consecutiveWrong: number;
  delta: -1 | 0 | 1;
} {
  const clamped = clampSpanLength(current);
  if (isCorrect) {
    const nextCorrect = consecutiveCorrect + 1;
    if (nextCorrect >= 2) {
      const nextLength = clampSpanLength(clamped + 1);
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
    const nextLength = clampSpanLength(clamped - 1);
    return {
      length: nextLength,
      consecutiveCorrect: 0,
      consecutiveWrong: 0,
      delta: nextLength < clamped ? -1 : 0,
    };
  }
  return { length: clamped, consecutiveCorrect: 0, consecutiveWrong: nextWrong, delta: 0 };
}

export function normalizeSettings(raw: unknown): DigitSpanSettings {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_DIGIT_SPAN_SETTINGS, enabledRules: [...DEFAULT_ENABLED_RULES] };
  const input = raw as Partial<Record<keyof DigitSpanSettings, unknown>>;
  const enabledRules = Array.isArray(input.enabledRules)
    ? input.enabledRules.filter((item): item is DigitSpanRule =>
      typeof item === "string" && (ALL_DIGIT_SPAN_RULES as readonly string[]).includes(item)
    )
    : [];
  const cueTiming: CueTiming = input.cueTiming === "pre" || input.cueTiming === "post" ? input.cueTiming : DEFAULT_DIGIT_SPAN_SETTINGS.cueTiming;
  const presentation: PresentationMode = input.presentation === "sequential" || input.presentation === "simultaneous" ? input.presentation : DEFAULT_DIGIT_SPAN_SETTINGS.presentation;
  const pace: PacePreset = typeof input.pace === "string" && Object.hasOwn(PACE_TIMING_MS, input.pace)
    ? input.pace as PacePreset
    : DEFAULT_DIGIT_SPAN_SETTINGS.pace;

  return {
    enabledRules: enabledRules.length > 0 ? [...new Set(enabledRules)] : [...DEFAULT_ENABLED_RULES],
    cueTiming,
    presentation,
    pace,
    length: typeof input.length === "number" ? clampSpanLength(input.length) : DEFAULT_DIGIT_SPAN_SETTINGS.length,
    adaptive: typeof input.adaptive === "boolean" ? input.adaptive : DEFAULT_DIGIT_SPAN_SETTINGS.adaptive,
    allowRepeats: typeof input.allowRepeats === "boolean" ? input.allowRepeats : DEFAULT_DIGIT_SPAN_SETTINGS.allowRepeats,
    autoSpeak: typeof input.autoSpeak === "boolean" ? input.autoSpeak : DEFAULT_DIGIT_SPAN_SETTINGS.autoSpeak,
  };
}

export function normalizeStats(raw: unknown): DigitSpanStats {
  if (!raw || typeof raw !== "object") return { ...EMPTY_DIGIT_SPAN_STATS };
  const input = raw as Partial<Record<keyof DigitSpanStats, unknown>>;
  const nonNegativeInt = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0);
  const total = nonNegativeInt(input.total);
  const correct = Math.min(total, nonNegativeInt(input.correct));
  const streak = nonNegativeInt(input.streak);
  const bestStreak = Math.max(streak, nonNegativeInt(input.bestStreak));
  const bestSpan = Math.min(MAX_SPAN_LENGTH, nonNegativeInt(input.bestSpan));
  return { total, correct, streak, bestStreak, bestSpan };
}
