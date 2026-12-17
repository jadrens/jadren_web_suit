import { describe, expect, test } from "bun:test";
import { isForgotRetypeActive, isReadyToAdvance, isWordTypingMode } from "./practice-flow";

describe("vocabulary practice flow", () => {
  test("identifies English word-typing modes", () => {
    expect(isWordTypingMode("phonetic")).toBe(true);
    expect(isWordTypingMode("meaning")).toBe(true);
    expect(isWordTypingMode("word")).toBe(false);
  });

  test("requires retyping only after forgetting in English word-typing modes", () => {
    expect(isForgotRetypeActive("phonetic", true, false)).toBe(true);
    expect(isForgotRetypeActive("meaning", true, false)).toBe(true);

    expect(isForgotRetypeActive("phonetic", false, false)).toBe(false);
    expect(isForgotRetypeActive("meaning", false, false)).toBe(false);

    expect(isForgotRetypeActive("phonetic", true, true)).toBe(false);
    expect(isForgotRetypeActive("meaning", true, true)).toBe(false);

    expect(isForgotRetypeActive("word", true, false)).toBe(false);
    expect(isForgotRetypeActive("word", false, false)).toBe(false);
    expect(isForgotRetypeActive("word", true, true)).toBe(false);
  });

  test("blocks advancing on forgotten word-typing questions until answered correctly", () => {
    expect(isReadyToAdvance("phonetic", true, false)).toBe(false);
    expect(isReadyToAdvance("meaning", true, false)).toBe(false);

    expect(isReadyToAdvance("phonetic", true, true)).toBe(true);
    expect(isReadyToAdvance("meaning", true, true)).toBe(true);

    expect(isReadyToAdvance("word", true, false)).toBe(true);

    expect(isReadyToAdvance("phonetic", false, false)).toBe(false);
    expect(isReadyToAdvance("meaning", false, false)).toBe(false);
    expect(isReadyToAdvance("word", false, false)).toBe(false);
  });
});
