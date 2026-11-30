import { describe, expect, test } from "bun:test";
import {
  DEFAULT_DIGIT_SPAN_SETTINGS,
  evaluateAnswer,
  generateDigitSequence,
  MAX_SPAN_LENGTH,
  MIN_SPAN_LENGTH,
  nextAdaptiveLength,
  normalizeSettings,
  normalizeStats,
  pickRule,
  transformSequence,
} from "./digit-span";

function seededRng(seed = 42) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

describe("digit span transformations", () => {
  const sample = [4, 9, 2, 7, 0];

  test("forward preserves order without mutating input", () => {
    const output = transformSequence(sample, "forward");
    expect(output).toEqual([4, 9, 2, 7, 0]);
    expect(output).not.toBe(sample);
  });

  test("backward reverses order without mutating input", () => {
    expect(transformSequence(sample, "backward")).toEqual([0, 7, 2, 9, 4]);
    expect(sample).toEqual([4, 9, 2, 7, 0]);
  });

  test("ascending and descending sort digits accurately including duplicates", () => {
    expect(transformSequence([5, 1, 9, 1, 4], "ascending")).toEqual([1, 1, 4, 5, 9]);
    expect(transformSequence([5, 1, 9, 1, 4], "descending")).toEqual([9, 5, 4, 1, 1]);
  });

  test("oddThenEven groups odd digits before even digits while preserving relative order", () => {
    expect(transformSequence([4, 9, 2, 7, 0, 3], "oddThenEven")).toEqual([9, 7, 3, 4, 2, 0]);
  });

  test("plusOne adds 1 modulo 10 to every digit", () => {
    expect(transformSequence([0, 4, 9, 8], "plusOne")).toEqual([1, 5, 0, 9]);
  });
});

describe("digit sequence generation", () => {
  test("generates unique digits when allowRepeats is false and length <= 10", () => {
    const rng = seededRng(101);
    for (let trial = 0; trial < 20; trial++) {
      const seq = generateDigitSequence(7, { allowRepeats: false, rng });
      expect(seq).toHaveLength(7);
      expect(new Set(seq).size).toBe(7);
      expect(seq.every((digit) => digit >= 0 && digit <= 9)).toBe(true);
    }
  });

  test("supports lengths beyond 10 and clamps out-of-range values", () => {
    const rng = seededRng(7);
    expect(generateDigitSequence(1, { rng })).toHaveLength(MIN_SPAN_LENGTH);
    expect(generateDigitSequence(99, { rng })).toHaveLength(MAX_SPAN_LENGTH);
    const eleven = generateDigitSequence(11, { allowRepeats: false, rng });
    expect(eleven).toHaveLength(11);
    expect(eleven.every((digit) => digit >= 0 && digit <= 9)).toBe(true);
  });
});

describe("rule selection and answer evaluation", () => {
  test("pickRule falls back cleanly and honors single enabled rule", () => {
    expect(pickRule(["ascending"], "ascending", seededRng(1))).toBe("ascending");
    expect(["forward", "backward", "ascending", "descending"]).toContain(pickRule([], null, seededRng(2)));
  });

  test("evaluateAnswer strips spaces/separators and reports per-digit matches", () => {
    expect(evaluateAnswer([7, 2, 9, 4], "7 2-9 4")).toEqual({
      isCorrect: true,
      parsed: [7, 2, 9, 4],
      matches: [true, true, true, true],
    });
    expect(evaluateAnswer([7, 2, 9, 4], "7249")).toEqual({
      isCorrect: false,
      parsed: [7, 2, 4, 9],
      matches: [true, true, false, false],
    });
    expect(evaluateAnswer([7, 2, 9, 4], "72945")).toEqual({
      isCorrect: false,
      parsed: [7, 2, 9, 4, 5],
      matches: [true, true, true, true],
    });
  });
});

describe("adaptive difficulty and storage normalization", () => {
  test("increases after two consecutive correct answers and decreases after two consecutive misses", () => {
    const firstOk = nextAdaptiveLength(5, 0, 0, true);
    expect(firstOk).toEqual({ length: 5, consecutiveCorrect: 1, consecutiveWrong: 0, delta: 0 });
    const secondOk = nextAdaptiveLength(firstOk.length, firstOk.consecutiveCorrect, firstOk.consecutiveWrong, true);
    expect(secondOk).toEqual({ length: 6, consecutiveCorrect: 0, consecutiveWrong: 0, delta: 1 });

    const firstMiss = nextAdaptiveLength(6, 1, 0, false);
    expect(firstMiss).toEqual({ length: 6, consecutiveCorrect: 0, consecutiveWrong: 1, delta: 0 });
    const secondMiss = nextAdaptiveLength(firstMiss.length, firstMiss.consecutiveCorrect, firstMiss.consecutiveWrong, false);
    expect(secondMiss).toEqual({ length: 5, consecutiveCorrect: 0, consecutiveWrong: 0, delta: -1 });
  });

  test("respects min and max bounds", () => {
    expect(nextAdaptiveLength(MAX_SPAN_LENGTH, 1, 0, true)).toEqual({
      length: MAX_SPAN_LENGTH,
      consecutiveCorrect: 0,
      consecutiveWrong: 0,
      delta: 0,
    });
    expect(nextAdaptiveLength(MIN_SPAN_LENGTH, 0, 1, false)).toEqual({
      length: MIN_SPAN_LENGTH,
      consecutiveCorrect: 0,
      consecutiveWrong: 0,
      delta: 0,
    });
  });

  test("normalizes corrupt persisted settings and stats safely", () => {
    expect(normalizeSettings({ enabledRules: ["bogus"], length: 99, pace: "invalid", cueTiming: "pre" })).toEqual({
      ...DEFAULT_DIGIT_SPAN_SETTINGS,
      cueTiming: "pre",
      length: MAX_SPAN_LENGTH,
    });
    expect(normalizeStats({ total: 5, correct: 9, streak: 3, bestStreak: 1, bestSpan: 20 })).toEqual({
      total: 5,
      correct: 5,
      streak: 3,
      bestStreak: 3,
      bestSpan: MAX_SPAN_LENGTH,
    });
  });
});
