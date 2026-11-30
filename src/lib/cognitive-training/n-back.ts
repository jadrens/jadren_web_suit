export type NBackMode = "dual" | "position" | "letter";
export type NBackPace = "relaxed" | "normal" | "fast";

export interface NBackSettings {
  mode: NBackMode;
  n: number;
  trials: number;
  pace: NBackPace;
  adaptive: boolean;
  autoSpeak: boolean;
}

export interface NBackTrial {
  index: number;
  position: number; // 0..8 in 3x3 grid
  letter: string;
  positionMatch: boolean;
  letterMatch: boolean;
}

export interface NBackChannelScore {
  hits: number;
  misses: number;
  falseAlarms: number;
  correctRejections: number;
  accuracy: number;
}

export interface NBackSessionScore {
  position: NBackChannelScore | null;
  letter: NBackChannelScore | null;
  combinedAccuracy: number;
  nextN: number;
  nDelta: -1 | 0 | 1;
}

export interface NBackStats {
  sessions: number;
  bestN: number;
  bestAccuracy: number;
}

export const MIN_N_BACK = 1;
export const MAX_N_BACK = 6;
export const N_BACK_TRIAL_COUNTS = [20, 25, 30] as const;

// Phonologically distinct consonants used in standard dual n-back paradigms.
export const N_BACK_LETTERS = ["C", "H", "K", "L", "Q", "R", "S", "T"] as const;

export const N_BACK_PACE_MS: Record<NBackPace, { stimulusMs: number; intervalMs: number }> = {
  relaxed: { stimulusMs: 700, intervalMs: 3000 },
  normal: { stimulusMs: 600, intervalMs: 2500 },
  fast: { stimulusMs: 500, intervalMs: 2000 },
};

export const DEFAULT_N_BACK_SETTINGS: NBackSettings = {
  mode: "dual",
  n: 2,
  trials: 20,
  pace: "normal",
  adaptive: true,
  autoSpeak: false,
};

export const EMPTY_N_BACK_STATS: NBackStats = {
  sessions: 0,
  bestN: 0,
  bestAccuracy: 0,
};

export function clampN(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_N_BACK_SETTINGS.n;
  return Math.min(MAX_N_BACK, Math.max(MIN_N_BACK, Math.round(value)));
}

function pickDifferent<T>(pool: readonly T[], exclude: T, rng: () => number): T {
  const candidates = pool.filter((item) => item !== exclude);
  return candidates[Math.floor(rng() * candidates.length)];
}

function generateChannelValues<T>(
  pool: readonly T[],
  totalTrials: number,
  n: number,
  matchRate: number,
  rng: () => number
): { values: T[]; matches: boolean[] } {
  const values: T[] = [];
  const matches: boolean[] = [];
  const eligibleCount = Math.max(0, totalTrials - n);
  const targetMatches = eligibleCount > 0 ? Math.max(1, Math.round(eligibleCount * matchRate)) : 0;

  // Choose which eligible trial indices will be true n-back matches.
  const eligibleIndices = Array.from({ length: eligibleCount }, (_, idx) => idx + n);
  for (let i = eligibleIndices.length - 1; i > 0; i--) {
    const swap = Math.floor(rng() * (i + 1));
    [eligibleIndices[i], eligibleIndices[swap]] = [eligibleIndices[swap], eligibleIndices[i]];
  }
  const matchIndexSet = new Set(eligibleIndices.slice(0, targetMatches));

  for (let index = 0; index < totalTrials; index++) {
    if (index < n) {
      values.push(pool[Math.floor(rng() * pool.length)]);
      matches.push(false);
      continue;
    }

    const reference = values[index - n];
    if (matchIndexSet.has(index)) {
      values.push(reference);
      matches.push(true);
    } else {
      values.push(pickDifferent(pool, reference, rng));
      matches.push(false);
    }
  }

  return { values, matches };
}

export function generateNBackTrials(
  rawN: number,
  rawTrials: number,
  rng: () => number = Math.random
): NBackTrial[] {
  const n = clampN(rawN);
  const totalTrials = Math.max(n + 5, Math.min(40, Math.round(rawTrials)));
  const positionsPool = [0, 1, 2, 3, 4, 5, 6, 7, 8];

  const pos = generateChannelValues(positionsPool, totalTrials, n, 0.3, rng);
  const letChannel = generateChannelValues(N_BACK_LETTERS, totalTrials, n, 0.3, rng);

  return Array.from({ length: totalTrials }, (_, index) => ({
    index,
    position: pos.values[index],
    letter: letChannel.values[index],
    positionMatch: pos.matches[index],
    letterMatch: letChannel.matches[index],
  }));
}

export function scoreChannel(
  trials: readonly NBackTrial[],
  responses: readonly boolean[],
  n: number,
  selector: (trial: NBackTrial) => boolean
): NBackChannelScore {
  let hits = 0;
  let misses = 0;
  let falseAlarms = 0;
  let correctRejections = 0;

  for (let index = n; index < trials.length; index++) {
    const isMatch = selector(trials[index]);
    const pressed = Boolean(responses[index]);
    if (isMatch && pressed) hits += 1;
    else if (isMatch && !pressed) misses += 1;
    else if (!isMatch && pressed) falseAlarms += 1;
    else correctRejections += 1;
  }

  // Standard n-back accuracy: hits / (hits + misses + falseAlarms), or 100% if no errors and no targets.
  const denominator = hits + misses + falseAlarms;
  const accuracy = denominator > 0 ? Math.round((hits / denominator) * 100) : 100;

  return { hits, misses, falseAlarms, correctRejections, accuracy };
}

export function evaluateNBackSession(
  trials: readonly NBackTrial[],
  positionResponses: readonly boolean[],
  letterResponses: readonly boolean[],
  settings: Pick<NBackSettings, "mode" | "n" | "adaptive">
): NBackSessionScore {
  const n = clampN(settings.n);
  const position = settings.mode === "letter"
    ? null
    : scoreChannel(trials, positionResponses, n, (trial) => trial.positionMatch);
  const letter = settings.mode === "position"
    ? null
    : scoreChannel(trials, letterResponses, n, (trial) => trial.letterMatch);

  const active = [position, letter].filter((item): item is NBackChannelScore => item !== null);
  const combinedAccuracy = active.length > 0
    ? Math.round(active.reduce((sum, item) => sum + item.accuracy, 0) / active.length)
    : 0;

  let nextN = n;
  let nDelta: -1 | 0 | 1 = 0;
  if (settings.adaptive) {
    if (combinedAccuracy >= 85 && n < MAX_N_BACK) {
      nextN = n + 1;
      nDelta = 1;
    } else if (combinedAccuracy < 60 && n > MIN_N_BACK) {
      nextN = n - 1;
      nDelta = -1;
    }
  }

  return { position, letter, combinedAccuracy, nextN, nDelta };
}

export function normalizeNBackSettings(raw: unknown): NBackSettings {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_N_BACK_SETTINGS };
  const input = raw as Partial<Record<keyof NBackSettings, unknown>>;
  const mode: NBackMode = input.mode === "dual" || input.mode === "position" || input.mode === "letter"
    ? input.mode
    : DEFAULT_N_BACK_SETTINGS.mode;
  const pace: NBackPace = typeof input.pace === "string" && Object.hasOwn(N_BACK_PACE_MS, input.pace)
    ? input.pace as NBackPace
    : DEFAULT_N_BACK_SETTINGS.pace;
  const trials = typeof input.trials === "number" && (N_BACK_TRIAL_COUNTS as readonly number[]).includes(input.trials)
    ? input.trials
    : DEFAULT_N_BACK_SETTINGS.trials;

  return {
    mode,
    n: typeof input.n === "number" ? clampN(input.n) : DEFAULT_N_BACK_SETTINGS.n,
    trials,
    pace,
    adaptive: typeof input.adaptive === "boolean" ? input.adaptive : DEFAULT_N_BACK_SETTINGS.adaptive,
    autoSpeak: typeof input.autoSpeak === "boolean" ? input.autoSpeak : DEFAULT_N_BACK_SETTINGS.autoSpeak,
  };
}

export function normalizeNBackStats(raw: unknown): NBackStats {
  if (!raw || typeof raw !== "object") return { ...EMPTY_N_BACK_STATS };
  const input = raw as Partial<Record<keyof NBackStats, unknown>>;
  const nonNegativeInt = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0);
  return {
    sessions: nonNegativeInt(input.sessions),
    bestN: Math.min(MAX_N_BACK, nonNegativeInt(input.bestN)),
    bestAccuracy: Math.min(100, nonNegativeInt(input.bestAccuracy)),
  };
}
