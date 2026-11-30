import { describe, expect, test } from "bun:test";
import {
  buildOrderedLabels,
  DEFAULT_SCHULTE_SETTINGS,
  generateSchulteGrid,
  normalizeSchulteBestTimes,
  normalizeSchulteSettings,
} from "./schulte-grid";

function seededRng(seed = 9) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

describe("schulte grid generation", () => {
  test("builds ascending, descending, and alternating number-letter sequences", () => {
    expect(buildOrderedLabels(3, "ascending")).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9"]);
    expect(buildOrderedLabels(3, "descending")).toEqual(["9", "8", "7", "6", "5", "4", "3", "2", "1"]);
    expect(buildOrderedLabels(3, "alternating")).toEqual(["1", "A", "2", "B", "3", "C", "4", "D", "5"]);
  });

  test("shuffles all cells with unique order indexes", () => {
    const { cells, orderedLabels } = generateSchulteGrid(5, "ascending", seededRng(3));
    expect(cells).toHaveLength(25);
    expect(orderedLabels).toHaveLength(25);
    expect(new Set(cells.map((c) => c.orderIndex)).size).toBe(25);
    expect(new Set(cells.map((c) => c.label)).size).toBe(25);
  });

  test("normalizes persisted settings and best times", () => {
    expect(normalizeSchulteSettings({ size: 7, mode: "bad" })).toEqual(DEFAULT_SCHULTE_SETTINGS);
    expect(normalizeSchulteBestTimes({ "5:ascending": 18234.6, bad: -10, nope: "123" })).toEqual({
      "5:ascending": 18235,
    });
  });
});
