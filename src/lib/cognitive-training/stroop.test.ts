import { describe, expect, test } from "bun:test";
import {
  DEFAULT_STROOP_SETTINGS,
  generateStroopTrial,
  normalizeStroopSettings,
  normalizeStroopStats,
  summarizeStroopSession,
  type StroopResponseRecord,
} from "./stroop";

function seededRng(seed = 77) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

describe("stroop trial generation", () => {
  test("expected color matches ink in ink mode and switches between ink/word in switch mode", () => {
    const rng = seededRng(12);
    for (let i = 0; i < 30; i++) {
      const trial = generateStroopTrial(i, DEFAULT_STROOP_SETTINGS, null, rng);
      expect(trial.prompt).toBe("ink");
      expect(trial.expected).toBe(trial.inkColor);
      expect(trial.congruent).toBe(trial.wordColor === trial.inkColor);
    }

    const switchTrials = Array.from({ length: 40 }, (_, i) =>
      generateStroopTrial(i, { ...DEFAULT_STROOP_SETTINGS, taskMode: "switch" }, null, rng)
    );
    expect(switchTrials.some((t) => t.prompt === "ink")).toBe(true);
    expect(switchTrials.some((t) => t.prompt === "word")).toBe(true);
    for (const trial of switchTrials) {
      expect(trial.expected).toBe(trial.prompt === "ink" ? trial.inkColor : trial.wordColor);
    }
  });
});

describe("stroop session summary & normalization", () => {
  test("computes accuracy, congruent/incongruent RT, and Stroop interference effect", () => {
    const records: StroopResponseRecord[] = [
      { trial: { index: 0, wordColor: "red", inkColor: "red", prompt: "ink", congruent: true, expected: "red" }, chosen: "red", isCorrect: true, rtMs: 500 },
      { trial: { index: 1, wordColor: "blue", inkColor: "blue", prompt: "ink", congruent: true, expected: "blue" }, chosen: "blue", isCorrect: true, rtMs: 600 },
      { trial: { index: 2, wordColor: "red", inkColor: "green", prompt: "ink", congruent: false, expected: "green" }, chosen: "green", isCorrect: true, rtMs: 700 },
      { trial: { index: 3, wordColor: "amber", inkColor: "blue", prompt: "ink", congruent: false, expected: "blue" }, chosen: "amber", isCorrect: false, rtMs: 900 },
    ];
    const summary = summarizeStroopSession(records);
    expect(summary.total).toBe(4);
    expect(summary.correct).toBe(3);
    expect(summary.accuracy).toBe(75);
    expect(summary.congruentAvgRtMs).toBe(550);
    expect(summary.incongruentAvgRtMs).toBe(700);
    expect(summary.stroopEffectMs).toBe(150);
  });

  test("normalizes corrupt persisted data", () => {
    expect(normalizeStroopSettings({ taskMode: "x", trials: 99, conflict: "z" })).toEqual(DEFAULT_STROOP_SETTINGS);
    expect(normalizeStroopStats({ sessions: 3, bestAccuracy: 120, fastestAvgRtMs: -5 })).toEqual({
      sessions: 3,
      bestAccuracy: 100,
      fastestAvgRtMs: 0,
    });
  });
});
