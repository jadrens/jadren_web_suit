import type { DrillPartOfSpeech } from "@lib/client-api/types";

export interface MeaningItem {
  text: string;
  partOfSpeech: string;
}

export interface DictionaryEntryLike {
  word?: string | null;
  display_word?: string | null;
  senses?: unknown[];
  phrases?: unknown[];
}

export function normalizeDictionaryPartOfSpeech(value: unknown): DrillPartOfSpeech {
  if (typeof value !== "string") return "other";
  const part = value.trim().toLocaleLowerCase("en");
  if (!part) return "other";
  if (/^(?:noun|n(?:\.|[\s,/]|$)|(?:plural|countable|uncountable)\s+noun(?:\.|[\s,/]|$))/.test(part)) return "n";
  if (/^(?:vt(?:\.|[\s,/]|$)|transitive\s+verb(?:\.|[\s,/]|$))/.test(part)) return "vt";
  if (/^(?:vi(?:\.|[\s,/]|$)|intransitive\s+verb(?:\.|[\s,/]|$))/.test(part)) return "vi";
  if (/^(?:verb|vti(?:\.|[\s,/]|$)|v(?:\.|[\s,/]|$)|(?:auxiliary|modal|linking|phrasal)\s+verb(?:\.|[\s,/]|$))/.test(part)) return "v";
  if (/^(?:adjective|adj(?:\.|[\s,/]|$))/.test(part)) return "adj";
  if (/^(?:adverb|adv(?:\.|[\s,/]|$))/.test(part)) return "adv";
  if (/^(?:preposition|prep(?:\.|[\s,/]|$))/.test(part)) return "prep";
  if (/^(?:conjunction|conj(?:\.|[\s,/]|$))/.test(part)) return "conj";
  if (/^(?:pronoun|pron(?:\.|[\s,/]|$))/.test(part)) return "pron";
  if (/^(?:exclamation|interjection|exclam(?:\.|[\s,/]|$)|interj(?:\.|[\s,/]|$)|int(?:\.|[\s,/]|$))/.test(part)) return "int";
  if (/^(?:number|numeral|num(?:\.|[\s,/]|$)|(?:ordinal|cardinal)\s+number(?:\.|[\s,/]|$))/.test(part)) return "num";
  if (/^(?:article|art(?:\.|[\s,/]|$)|(?:definite|indefinite)\s+article(?:\.|[\s,/]|$)|determiner|det(?:\.|[\s,/]|$))/.test(part)) return "art";
  return "other";
}

function normalizeDefinition(value: string): string {
  return value
    .replace(/\s+/g, " ")
    .replace(/^[ ；;/]+|[ ；;/]+$/g, "")
    .replace(/[’]/g, "'")
    .toLocaleLowerCase("en");
}

function cleanPhraseText(value: unknown): string {
  return normalizeDefinition(String(value ?? "").replace(/[ˈˌ·]/g, ""));
}

function relevantSenses(entry: DictionaryEntryLike): unknown[] {
  if (Array.isArray(entry.senses) && entry.senses.length > 0) return entry.senses;
  const phrases = Array.isArray(entry.phrases) ? entry.phrases : [];
  const entryKey = cleanPhraseText(entry.word || entry.display_word || "");
  const exactPhraseSenses = entryKey
    ? phrases.flatMap((phrase) => {
        if (!phrase || typeof phrase !== "object") return [];
        const record = phrase as { phrase?: unknown; display_phrase?: unknown; senses?: unknown };
        const phraseKey = cleanPhraseText(record.phrase || record.display_phrase || "");
        return phraseKey === entryKey && Array.isArray(record.senses) ? record.senses : [];
      })
    : [];
  if (exactPhraseSenses.length > 0) return exactPhraseSenses;
  return phrases.flatMap((phrase) => {
    if (!phrase || typeof phrase !== "object") return [];
    const senses = (phrase as { senses?: unknown }).senses;
    return Array.isArray(senses) ? senses : [];
  });
}

export function resolveOtherMeanings(
  meanings: ReadonlyArray<MeaningItem>,
  entry: DictionaryEntryLike | null | undefined,
): MeaningItem[] {
  if (!entry || !meanings.some((meaning) => meaning.partOfSpeech === "other")) {
    return [...meanings];
  }

  const exactDefPos = new Map<string, DrillPartOfSpeech>();
  const subDefCandidates = new Map<string, Set<DrillPartOfSpeech>>();

  for (const rawSense of relevantSenses(entry)) {
    if (!rawSense || typeof rawSense !== "object") continue;
    const sense = rawSense as { pos?: unknown; definition_zh?: unknown; definition_en?: unknown };
    const pos = normalizeDictionaryPartOfSpeech(sense.pos);
    if (pos === "other") continue;

    for (const rawDef of [sense.definition_zh, sense.definition_en]) {
      if (typeof rawDef !== "string") continue;
      const key = normalizeDefinition(rawDef);
      if (key && !exactDefPos.has(key)) exactDefPos.set(key, pos);
    }

    if (typeof sense.definition_zh === "string" && sense.definition_zh.includes("/")) {
      for (const part of sense.definition_zh.split("/")) {
        const subKey = normalizeDefinition(part);
        if (!subKey) continue;
        let candidates = subDefCandidates.get(subKey);
        if (!candidates) {
          candidates = new Set();
          subDefCandidates.set(subKey, candidates);
        }
        candidates.add(pos);
      }
    }
  }

  const subDefPos = new Map<string, DrillPartOfSpeech>();
  for (const [subKey, candidates] of subDefCandidates) {
    if (candidates.size === 1) {
      const [only] = candidates;
      subDefPos.set(subKey, only);
    }
  }

  if (exactDefPos.size === 0 && subDefPos.size === 0) {
    return [...meanings];
  }

  const resolved: MeaningItem[] = [];
  for (const meaning of meanings) {
    if (meaning.partOfSpeech !== "other") {
      resolved.push({ text: meaning.text, partOfSpeech: meaning.partOfSpeech });
      continue;
    }

    const fullKey = normalizeDefinition(meaning.text);
    const directPos = fullKey ? exactDefPos.get(fullKey) : undefined;
    if (directPos) {
      resolved.push({ text: meaning.text, partOfSpeech: directPos });
      continue;
    }

    const segments = meaning.text.split(/\s*\/\s*/).map((segment) => segment.trim()).filter(Boolean);
    if (!segments.length) {
      resolved.push({ text: meaning.text, partOfSpeech: meaning.partOfSpeech });
      continue;
    }

    const groups = new Map<string, { items: string[]; seen: Set<string> }>();
    for (const segment of segments) {
      const segKey = normalizeDefinition(segment);
      const segmentPos = (segKey && (exactDefPos.get(segKey) ?? subDefPos.get(segKey))) || "other";
      let group = groups.get(segmentPos);
      if (!group) {
        group = { items: [], seen: new Set() };
        groups.set(segmentPos, group);
      }
      if (!segKey || !group.seen.has(segKey)) {
        if (segKey) group.seen.add(segKey);
        group.items.push(segment);
      }
    }

    for (const [partOfSpeech, group] of groups) {
      resolved.push({ partOfSpeech, text: group.items.join("/") });
    }
  }

  return resolved;
}
