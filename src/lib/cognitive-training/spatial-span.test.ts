import { describe, expect, test } from "bun:test";
import {
  DEFAULT_SPATIAL_SETTINGS,
  evaluateSpatialAnswer,
  expectedSpatialSequence,
  generateSpatialSequence,
  maxSpanForGrid,
  nextAdaptiveSpatialLength,
  normalizeSpatialSettings,
  normalizeSpatialStats,
} from "./spatial-span";

function seededRng(seed = 55) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

describe("spatial span logic", () => {
  test("generates unique cell indices within grid bounds", () => {
    const seq = generateSpatialSequence(4, 6, seededRng(10));
    expect(seq).toHaveLength(6);
    expect(new Set(seq).size).toBe(6);
    expect(seq.every((cell) => cell >= 0 && cell < 16)).toBe(true);
  });

  test("caps span length to 9 on 3x3 grid", () => {
    expect(maxSpanForGrid(3)).toBe(9);
    expect(generateSpatialSequence(3, 12, seededRng(1))).toHaveLength(9);
  });

  test("evaluates forward and backward recall accurately", () => {
    const sequence = [1, 5, 10, 14];
    expect(expectedSpatialSequence(sequence, "forward")).toEqual([1, 5, 10, 14]);
    expect(expectedSpatialSequence(sequence, "backward")).toEqual([14, 10, 5, 1]);
    expect(evaluateSpatialAnswer([14, 10, 5, 1], [14, 10, 1, 5])).toEqual({
      isCorrect: false,
      matches: [true, true, false, false],
    });
  });

  test("adapts difficulty and normalizes settings/stats", () => {
    const up = nextAdaptiveSpatialLength(4, 4, 1, 0, true);
    expect(up).toEqual({ length: 5, consecutiveCorrect: 0, consecutiveWrong: 0, delta: 1 });
    const down = nextAdaptiveSpatialLength(4, 4, 0, 1, false);
    expect(down).toEqual({ length: 3, consecutiveCorrect: 0, consecutiveWrong: 0, delta: -1 });
    expect(normalizeSpatialSettings({ gridSize: 3, length: 12 })).toEqual({
      ...DEFAULT_SPATIAL_SETTINGS,
      gridSize: 3,
      length: 9,
    });
    expect(normalizeSpatialStats({ total: 4, correct: 10, streak: 2, bestStreak: 1, bestSpan: 30 })).toEqual({
      total: 4,
      correct: 4,
      streak: 2,
      bestStreak: 2,
      bestSpan: 12,
    });
  });
});
