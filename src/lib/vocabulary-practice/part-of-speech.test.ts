import { describe, expect, test } from "bun:test";
import { normalizeDictionaryPartOfSpeech, resolveOtherMeanings } from "./part-of-speech";

describe("normalizeDictionaryPartOfSpeech", () => {
  test("maps full part-of-speech names", () => {
    expect(normalizeDictionaryPartOfSpeech("noun")).toBe("n");
    expect(normalizeDictionaryPartOfSpeech("verb")).toBe("v");
    expect(normalizeDictionaryPartOfSpeech("adjective")).toBe("adj");
    expect(normalizeDictionaryPartOfSpeech("adverb")).toBe("adv");
    expect(normalizeDictionaryPartOfSpeech("preposition")).toBe("prep");
    expect(normalizeDictionaryPartOfSpeech("conjunction")).toBe("conj");
    expect(normalizeDictionaryPartOfSpeech("pronoun")).toBe("pron");
    expect(normalizeDictionaryPartOfSpeech("exclamation")).toBe("int");
    expect(normalizeDictionaryPartOfSpeech("interjection")).toBe("int");
    expect(normalizeDictionaryPartOfSpeech("number")).toBe("num");
    expect(normalizeDictionaryPartOfSpeech("numeral")).toBe("num");
    expect(normalizeDictionaryPartOfSpeech("article")).toBe("art");
    expect(normalizeDictionaryPartOfSpeech("determiner")).toBe("art");
  });

  test("maps Oxford abbreviations with and without trailing periods", () => {
    expect(normalizeDictionaryPartOfSpeech("n.")).toBe("n");
    expect(normalizeDictionaryPartOfSpeech("n")).toBe("n");
    expect(normalizeDictionaryPartOfSpeech("v.")).toBe("v");
    expect(normalizeDictionaryPartOfSpeech("v")).toBe("v");
    expect(normalizeDictionaryPartOfSpeech("vt.")).toBe("vt");
    expect(normalizeDictionaryPartOfSpeech("vi.")).toBe("vi");
    expect(normalizeDictionaryPartOfSpeech("vti")).toBe("v");
    expect(normalizeDictionaryPartOfSpeech("adj.")).toBe("adj");
    expect(normalizeDictionaryPartOfSpeech("adj")).toBe("adj");
    expect(normalizeDictionaryPartOfSpeech("adv.")).toBe("adv");
    expect(normalizeDictionaryPartOfSpeech("prep.")).toBe("prep");
    expect(normalizeDictionaryPartOfSpeech("conj.")).toBe("conj");
    expect(normalizeDictionaryPartOfSpeech("pron.")).toBe("pron");
    expect(normalizeDictionaryPartOfSpeech("int.")).toBe("int");
    expect(normalizeDictionaryPartOfSpeech("interj.")).toBe("int");
    expect(normalizeDictionaryPartOfSpeech("exclam.")).toBe("int");
    expect(normalizeDictionaryPartOfSpeech("num.")).toBe("num");
    expect(normalizeDictionaryPartOfSpeech("art.")).toBe("art");
    expect(normalizeDictionaryPartOfSpeech("det.")).toBe("art");
  });

  test("maps compound and multi-part-of-speech labels", () => {
    expect(normalizeDictionaryPartOfSpeech("adj., adv.")).toBe("adj");
    expect(normalizeDictionaryPartOfSpeech("auxiliary verb")).toBe("v");
    expect(normalizeDictionaryPartOfSpeech("modal verb")).toBe("v");
    expect(normalizeDictionaryPartOfSpeech("linking verb")).toBe("v");
    expect(normalizeDictionaryPartOfSpeech("phrasal verb")).toBe("v");
    expect(normalizeDictionaryPartOfSpeech("definite article")).toBe("art");
    expect(normalizeDictionaryPartOfSpeech("ordinal number")).toBe("num");
    expect(normalizeDictionaryPartOfSpeech("plural noun")).toBe("n");
  });

  test("returns other for non-matching or empty values", () => {
    expect(normalizeDictionaryPartOfSpeech("abbreviation")).toBe("other");
    expect(normalizeDictionaryPartOfSpeech("abbr.")).toBe("other");
    expect(normalizeDictionaryPartOfSpeech("")).toBe("other");
    expect(normalizeDictionaryPartOfSpeech(null)).toBe("other");
    expect(normalizeDictionaryPartOfSpeech(undefined)).toBe("other");
    expect(normalizeDictionaryPartOfSpeech("non-standard")).toBe("other");
  });
});

describe("resolveOtherMeanings", () => {
  test("repairs pleasant stored as other using Oxford adj. senses", () => {
    const entry = {
      word: "pleasant",
      senses: [
        { pos: "adj.", definition_en: "fun, attractive, or giving pleasure", definition_zh: "愉快的；给人快乐的" },
        { pos: "adj.", definition_en: "friendly and polite", definition_zh: "友好的；和善的；文雅的" },
      ],
    };
    expect(
      resolveOtherMeanings(
        [{ partOfSpeech: "other", text: "愉快的；给人快乐的/友好的；和善的；文雅的" }],
        entry,
      ),
    ).toEqual([
      { partOfSpeech: "adj", text: "愉快的；给人快乐的/友好的；和善的；文雅的" },
    ]);
  });

  test("splits merged multi-POS meanings stored under other back into distinct POS rows", () => {
    const entry = {
      word: "work",
      senses: [
        { pos: "n.", definition_zh: "工作" },
        { pos: "v.", definition_zh: "干活；运行" },
      ],
    };
    expect(
      resolveOtherMeanings([{ partOfSpeech: "other", text: "工作/干活；运行" }], entry),
    ).toEqual([
      { partOfSpeech: "n", text: "工作" },
      { partOfSpeech: "v", text: "干活；运行" },
    ]);
  });

  test("preserves existing non-other meanings and unmatched custom other notes", () => {
    const entry = {
      word: "test",
      senses: [{ pos: "noun", definition_zh: "考试" }],
    };
    expect(
      resolveOtherMeanings(
        [
          { partOfSpeech: "n", text: "测验" },
          { partOfSpeech: "other", text: "自定义补充" },
        ],
        entry,
      ),
    ).toEqual([
      { partOfSpeech: "n", text: "测验" },
      { partOfSpeech: "other", text: "自定义补充" },
    ]);
  });

  test("handles dictionary senses whose definition_zh itself contains slashes", () => {
    const entry = {
      word: "sample",
      senses: [
        { pos: "adj.", definition_zh: "愉快/高兴" },
        { pos: "adj.", definition_zh: "友好的" },
      ],
    };
    expect(
      resolveOtherMeanings([{ partOfSpeech: "other", text: "愉快/高兴/友好的" }], entry),
    ).toEqual([
      { partOfSpeech: "adj", text: "愉快/高兴/友好的" },
    ]);
  });
});
