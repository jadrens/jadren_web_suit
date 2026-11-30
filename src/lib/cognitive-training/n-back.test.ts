import { describe, expect, test } from "bun:test";
import {
  DEFAULT_N_BACK_SETTINGS,
  evaluateNBackSession,
  generateNBackTrials,
  MAX_N_BACK,
  MIN_N_BACK,
  normalizeNBackSettings,
  normalizeNBackStats,
} from "./n-back";

function seededRng(seed = 1234) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

describe("n-back trial generation", () => {
  test("marks match flags consistently with the N-back history", () => {
    const trials = generateNBackTrials(2, 20, seededRng(99));
    expect(trials).toHaveLength(20);
    for (let i = 0; i < trials.length; i++) {
      if (i < 2) {
        expect(trials[i].positionMatch).toBe(false);
        expect(trials[i].letterMatch).toBe(false);
      } else {
        expect(trials[i].positionMatch).toBe(trials[i].position === trials[i - 2].position);
        expect(trials[i].letterMatch).toBe(trials[i].letter === trials[i - 2].letter);
      }
    }
    expect(trials.filter((t) => t.positionMatch).length).toBeGreaterThanOrEqual(4);
    expect(trials.filter((t) => t.letterMatch).length).toBeGreaterThanOrEqual(4);
  });
});

describe("n-back scoring & adaptive level", () => {
  test("scores perfect dual n-back session at 100% and levels up", () => {
    const trials = generateNBackTrials(2, 20, seededRng(5));
    const posResponses = trials.map((t) => t.positionMatch);
    const letResponses = trials.map((t) => t.letterMatch);
    const score = evaluateNBackSession(trials, posResponses, letResponses, {
      mode: "dual",
      n: 2,
      adaptive: true,
    });
    expect(score.combinedAccuracy).toBe(100);
    expect(score.position?.misses).toBe(0);
    expect(score.position?.falseAlarms).toBe(0);
    expect(score.letter?.misses).toBe(0);
    expect(score.nextN).toBe(3);
    expect(score.nDelta).toBe(1);
  });

  test("levels down when accuracy is below 60% and respects bounds", () => {
    const trials = generateNBackTrials(3, 20, seededRng(11));
    const empty = trials.map(() => false);
    const score = evaluateNBackSession(trials, empty, empty, {
      mode: "position",
      n: 3,
      adaptive: true,
    });
    expect(score.letter).toBeNull();
    expect(score.combinedAccuracy).toBe(0);
    expect(score.nextN).toBe(2);
    expect(score.nDelta).toBe(-1);

    const floorScore = evaluateNBackSession(trials, empty, empty, {
      mode: "position",
      n: MIN_N_BACK,
      adaptive: true,
    });
    expect(floorScore.nextN).toBe(MIN_N_BACK);
    expect(floorScore.nDelta).toBe(0);
  });

  test("normalizes corrupt persisted values safely", () => {
    expect(normalizeNBackSettings({ mode: "weird", n: 99, trials: 13 })).toEqual({
      ...DEFAULT_N_BACK_SETTINGS,
      n: MAX_N_BACK,
    });
    expect(normalizeNBackStats({ sessions: -1, bestN: 50, bestAccuracy: 150 })).toEqual({
      sessions: 0,
      bestN: MAX_N_BACK,
      bestAccuracy: 100,
    });
  });
});
