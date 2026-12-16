"use client";

import Link from "next/link";
import BackToEnglishLearner from "../BackToEnglishLearner";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  Autocomplete, Box, Button, Card, CardContent, Chip, CircularProgress,
  Dialog, DialogActions, DialogContent, DialogTitle,
  Divider, IconButton, InputAdornment, Stack, TextField, Tooltip, Typography,
} from "@mui/material";
import BookmarkAddRoundedIcon from "@mui/icons-material/BookmarkAddRounded";
import BookmarksRoundedIcon from "@mui/icons-material/BookmarksRounded";
import SearchRoundedIcon from "@mui/icons-material/SearchRounded";
import MicRoundedIcon from "@mui/icons-material/MicRounded";
import StopCircleRoundedIcon from "@mui/icons-material/StopCircleRounded";
import CollectionDialog from "@components/vocabulary/CollectionDialog";
import Footer from "@components/ui/layout/Footer";
import { toast } from "@components/ui/feedback/toast";
import { ApiError, dictionaryApi, vocabularyDrillApi, type DrillMeaning, type DrillPartOfSpeech, type VocabularyCollection, type VocabularyPhonetic } from "@lib/client-api";
import { useAuth } from "@lib/client-api/use-auth";
import { useI18n } from "@lib/i18n/app";
import { useDocumentTitle } from "@hooks/app/useDocumentTitle";

interface Example { en?: string | null; zh?: string | null }
interface Reference { target?: string; display_target?: string }
interface Sense {
  key: string; number?: string | null; pos?: string | null;
  definition_en?: string | null; definition_zh?: string | null;
  examples?: Example[]; grammar?: string[]; patterns?: string[];
  registers?: string[]; refs?: Reference[];
  group?: { en?: string | null; zh?: string | null };
}
interface Phrase {
  key: string; type?: string; phrase: string; display_phrase?: string | null;
  senses?: Sense[];
}
interface Entry {
  word: string; display_word?: string | null;
  pronunciation?: { br?: string | null; us?: string | null };
  labels?: Record<string, unknown>; forms?: string[]; senses?: Sense[]; phrases?: Phrase[];
}
interface LookupResult { query: string; lookupKey: string; resolvedKey: string; isAlias: boolean; entry: Entry }
interface Suggestion { word: string; lookupKey: string; isAlias: boolean; target: string | null; meaning?: string | null }
type Direction = "en-zh" | "zh-en";
interface BrowserSpeechRecognition {
  lang: string; continuous: boolean; interimResults: boolean; maxAlternatives: number;
  start: () => void; stop: () => void; abort: () => void;
  onstart: (() => void) | null; onend: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onresult: ((event: { results: ArrayLike<{ 0?: { transcript?: string } }> }) => void) | null;
}

const POS: Record<string, { en: string; zh: string }> = {
  noun: { en: "noun", zh: "名词" }, verb: { en: "verb", zh: "动词" },
  adjective: { en: "adjective", zh: "形容词" }, adverb: { en: "adverb", zh: "副词" },
  preposition: { en: "preposition", zh: "介词" }, conjunction: { en: "conjunction", zh: "连词" },
  pronoun: { en: "pronoun", zh: "代词" }, exclamation: { en: "exclamation", zh: "感叹词" },
  determiner: { en: "determiner", zh: "限定词" }, abbreviation: { en: "abbreviation", zh: "缩写" },
};

const POS_COLORS: Record<string, "primary" | "secondary" | "success" | "info" | "warning" | "error" | "default"> = {
  noun: "primary",
  verb: "secondary",
  adjective: "success",
  adverb: "info",
  preposition: "warning",
  conjunction: "warning",
  pronoun: "error",
  exclamation: "error",
  determiner: "info",
  abbreviation: "default",
};

const DICTIONARY_POS_MAP: Record<string, DrillPartOfSpeech> = {
  noun: "n", verb: "v", adjective: "adj", adverb: "adv",
  preposition: "prep", conjunction: "conj", pronoun: "pron",
  exclamation: "int", interjection: "int", number: "num", numeral: "num", article: "art",
};

function labelChipColor(key: string): "primary" | "secondary" | "success" | "info" | "warning" | "default" {
  const lower = key.toLowerCase();
  if (lower.includes("cefr")) return "primary";
  if (lower.includes("oxford")) return "info";
  if (lower.includes("cet") || lower.includes("ielts") || lower.includes("toefl") || lower.includes("gre")) return "success";
  return "default";
}

function cleanDisplayWord(value: string) {
  return value.replace(/[ˈˌ·]/g, "");
}

function directionFor(value: string): Direction {
  return /\p{Script=Han}/u.test(value) ? "zh-en" : "en-zh";
}

function SenseView({
  sense,
  labels,
  onSelectRef,
}: {
  sense: Sense;
  labels: { examples: string; reference: string };
  onSelectRef?: (word: string) => void;
}) {
  const meta = [...(sense.grammar || []), ...(sense.patterns || []), ...(sense.registers || [])];
  const refs = (sense.refs || [])
    .map(ref => ({
      label: cleanDisplayWord(ref.display_target || ref.target || "").trim(),
      target: cleanDisplayWord(ref.target || ref.display_target || "").trim(),
    }))
    .filter(ref => Boolean(ref.label));
  return <Box sx={{ display: "grid", gridTemplateColumns: "28px minmax(0, 1fr)", gap: 1.5, py: 2 }}>
    <Box sx={{ width: 26, height: 26, mt: 0.15, borderRadius: 1.5, display: "grid", placeItems: "center", bgcolor: "action.selected", color: "primary.main", fontSize: "0.8rem", fontWeight: 800 }}>
      {sense.number || "•"}
    </Box>
    <Stack spacing={0.9} sx={{ minWidth: 0 }}>
      {sense.definition_en && <Typography sx={{ fontWeight: 600, fontSize: "1rem", lineHeight: 1.55, color: "text.primary" }}>{sense.definition_en}</Typography>}
      {sense.definition_zh && <Typography sx={{ color: "text.secondary", fontSize: "0.95rem", lineHeight: 1.6 }}>{sense.definition_zh}</Typography>}
      {meta.length > 0 && <Stack direction="row" useFlexGap spacing={0.75} sx={{ flexWrap: "wrap", pt: 0.25 }}>{meta.map((item, index) => <Chip key={`${item}-${index}`} size="small" variant="outlined" label={item} sx={{ height: 24, fontSize: "0.75rem", borderRadius: 1.5 }} />)}</Stack>}
      {(sense.examples || []).length > 0 && <Box sx={{ px: 1.75, py: 1.25, mt: 0.5, borderRadius: 2, borderLeft: 3, borderColor: "primary.main", bgcolor: "action.hover" }}>
        <Typography variant="caption" color="text.secondary" sx={{ display: "block", fontWeight: 750, letterSpacing: "0.06em", textTransform: "uppercase", mb: 0.75 }}>{labels.examples}</Typography>
        <Stack spacing={1}>
          {(sense.examples || []).map((example, index) => <Box key={index}>
            {example.en && <Typography variant="body2" sx={{ fontStyle: "italic", color: "text.primary", lineHeight: 1.55 }}>{example.en}</Typography>}
            {example.zh && <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.55, mt: 0.15 }}>{example.zh}</Typography>}
          </Box>)}
        </Stack>
      </Box>}
      {refs.length > 0 && <Stack direction="row" spacing={0.75} useFlexGap sx={{ flexWrap: "wrap", alignItems: "center", pt: 0.5 }}>
        <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>{labels.reference}:</Typography>
        {refs.map((ref, index) => <Chip
          key={`${ref.target}-${index}`}
          size="small"
          variant="outlined"
          color="primary"
          label={ref.label}
          onClick={onSelectRef ? () => onSelectRef(ref.target) : undefined}
          sx={{ height: 24, fontSize: "0.75rem", fontWeight: 600, borderRadius: 1.5 }}
        />)}
      </Stack>}
    </Stack>
  </Box>;
}

export function DictionaryLookup({ initialWord = "", embedded = false }: { initialWord?: string; embedded?: boolean }) {
  const { t, locale } = useI18n();
  const zh = locale === "zh";
  const copy = t.tools.dictionary;
  const { status, user } = useAuth();
  const canBookmark = status === "authenticated" && user?.status === 1;
  const [input, setInput] = useState(initialWord);
  const direction = directionFor(input);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [result, setResult] = useState<LookupResult | null>(null);
  const [loading, setLoading] = useState(false);
  const requestRef = useRef(0);
  const initialLookupRef = useRef(false);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const [listening, setListening] = useState(false);
  const [collections, setCollections] = useState<VocabularyCollection[]>([]);
  const [collectionId, setCollectionId] = useState("");
  const [bookmarkOpen, setBookmarkOpen] = useState(false);
  const [collectionDialogOpen, setCollectionDialogOpen] = useState(false);
  const [loadingCollections, setLoadingCollections] = useState(false);
  const [savingBookmark, setSavingBookmark] = useState(false);
  const loadedAccountRef = useRef<string | null>(null);
  const activeRef = useRef(true);

  useEffect(() => {
    activeRef.current = true;
    return () => { activeRef.current = false; };
  }, []);

  const openBookmarkDialog = async () => {
    if (!canBookmark || !result) return;
    setBookmarkOpen(true);
    const accountId = user?.userId || null;
    if (loadedAccountRef.current === accountId && collections.length > 0) return;
    setLoadingCollections(true);
    try {
      const data = await vocabularyDrillApi.userData();
      if (!activeRef.current) return;
      loadedAccountRef.current = accountId;
      setCollections(data.collections);
      setCollectionId(current => data.collections.some(item => item.collectionId === current) ? current : (data.collections[0]?.collectionId || ""));
    } catch {
      if (activeRef.current) toast.error(zh ? "无法加载收藏夹。" : "Unable to load collections.");
    } finally {
      if (activeRef.current) setLoadingCollections(false);
    }
  };

  const saveBookmark = async () => {
    if (!result || !collectionId || savingBookmark) return;
    const entry = result.entry;
    const word = cleanDisplayWord(entry.display_word || entry.word).trim();
    if (!word) return;
    const phonetics: VocabularyPhonetic[] = [
      ...(entry.pronunciation?.br?.trim() ? [{ accent: "uk" as const, text: entry.pronunciation.br.trim() }] : []),
      ...(entry.pronunciation?.us?.trim() ? [{ accent: "us" as const, text: entry.pronunciation.us.trim() }] : []),
    ];
    const seenParts = new Set<DrillPartOfSpeech>();
    const meanings: DrillMeaning[] = (entry.senses || []).flatMap(sense => {
      const text = (sense.definition_zh?.trim() || sense.definition_en?.trim() || "");
      const partOfSpeech = DICTIONARY_POS_MAP[sense.pos?.toLowerCase() || ""] || "other";
      if (!text || seenParts.has(partOfSpeech)) return [];
      seenParts.add(partOfSpeech);
      return [{ partOfSpeech, text }];
    }).slice(0, 3);
    if (!meanings.length) meanings.push({ partOfSpeech: "other", text: word });
    const definition = (entry.senses || []).find(sense => sense.definition_en?.trim())?.definition_en?.trim() || "";
    const example = (entry.senses || []).flatMap(sense => sense.examples || []).find(item => item.en?.trim())?.en?.trim() || "";
    setSavingBookmark(true);
    try {
      const { saved, item } = await vocabularyDrillApi.addItem({
        collectionId,
        dataset: "custom",
        word,
        phonetic: phonetics[0]?.text || "",
        phonetics,
        meanings,
        example,
        definition,
      });
      if (!activeRef.current) return;
      if (!saved || !item) throw new Error("Word was not saved");
      setCollections(current => current.map(collection => {
        if (collection.collectionId !== collectionId || collection.items.some(existing => existing.dataset === item.dataset && existing.sourceWordId === item.sourceWordId)) return collection;
        return { ...collection, items: [...collection.items, item] };
      }));
      setBookmarkOpen(false);
      toast.success(zh ? `已将 “${word}” 加入收藏夹` : `Saved "${word}" to collection`);
    } catch {
      if (activeRef.current) toast.error(zh ? "加入收藏夹失败，词条可能已存在。" : "Unable to bookmark word; it may already exist.");
    } finally {
      if (activeRef.current) setSavingBookmark(false);
    }
  };

  useEffect(() => {
    const query = input.trim();
    if (!query || query.length > 120) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const data = await dictionaryApi.search(query, direction, 10, { signal: controller.signal });
        setSuggestions(data.results as unknown as Suggestion[]);
      } catch { /* Suggestions are optional. */ }
    }, 220);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [direction, input]);

  const lookup = async (rawValue = input, lookupDirection: Direction = directionFor(rawValue)) => {
    const query = rawValue.trim();
    if (!query || query.length > 120) { toast.warning(copy.invalid); return; }
    const request = ++requestRef.current;
    setInput(query); setLoading(true);
    try {
      const data = await dictionaryApi.lookup(query, lookupDirection);
      if (request !== requestRef.current) return;
      setResult(data as unknown as LookupResult);
    } catch (error) {
      if (request !== requestRef.current) return;
      const status = error instanceof ApiError ? error.status : 0;
      if (status) setResult(null);
      toast[status === 404 ? "info" : status === 400 ? "warning" : "error"](
        status === 404 ? copy.noResults : status === 400 ? copy.invalid : copy.unavailable,
      );
    } finally {
      if (request === requestRef.current) setLoading(false);
    }
  };

  useEffect(() => {
    if (!initialWord.trim() || initialLookupRef.current) return;
    const timer = window.setTimeout(() => {
      initialLookupRef.current = true;
      void lookup(initialWord);
    }, 0);
    return () => window.clearTimeout(timer);
  // The initial word is intentionally looked up only once per mounted panel.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialWord]);

  const submit = (event: FormEvent) => { event.preventDefault(); void lookup(); };
  const toggleDictation = () => {
    if (recognitionRef.current) { recognitionRef.current.stop(); return; }
    const speechWindow = window as unknown as {
      SpeechRecognition?: new () => BrowserSpeechRecognition;
      webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
    };
    const Recognition = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
    if (!Recognition) { toast.info(copy.dictationUnavailable); return; }
    const recognition = new Recognition();
    recognition.lang = input.trim() ? (direction === "zh-en" ? "zh-CN" : "en-US") : locale === "zh" ? "zh-CN" : "en-US";
    recognition.continuous = false; recognition.interimResults = false; recognition.maxAlternatives = 1;
    recognition.onstart = () => setListening(true);
    recognition.onresult = event => {
      const transcript = event.results[0]?.[0]?.transcript?.trim();
      if (transcript) { setInput(transcript); setSuggestions([]); }
    };
    recognition.onerror = event => { if (event.error !== "aborted") toast.warning(copy.dictationFailed); };
    recognition.onend = () => { if (recognitionRef.current === recognition) recognitionRef.current = null; setListening(false); };
    recognitionRef.current = recognition;
    try { recognition.start(); } catch { recognitionRef.current = null; setListening(false); toast.warning(copy.dictationFailed); }
  };
  useEffect(() => () => { requestRef.current++; recognitionRef.current?.abort(); }, []);
  const groupedSenses = useMemo(() => {
    const groups = new Map<string, Sense[]>();
    for (const sense of result?.entry.senses || []) {
      const key = sense.pos || "other";
      groups.set(key, [...(groups.get(key) || []), sense]);
    }
    return [...groups.entries()];
  }, [result]);

  const outlineSections = useMemo(() => {
    if (!result) return [];
    const items: Array<{
      id: string;
      label: string;
      count?: number;
      dotColor: string;
      subItems: Array<{ id: string; label: string }>;
    }> = [
      {
        id: "overview",
        label: zh ? "词条概览" : "Overview",
        dotColor: "text.secondary",
        subItems: [],
      },
      ...groupedSenses.map(([pos, senses]) => ({
        id: `pos:${pos}`,
        label: POS[pos]?.[locale] || pos,
        count: senses.length,
        dotColor: POS_COLORS[pos] && POS_COLORS[pos] !== "default" ? `${POS_COLORS[pos]}.main` : "text.secondary",
        subItems: senses.map((sense, index) => ({
          id: `sense:${sense.key}`,
          label: `${sense.number || index + 1}. ${(sense.definition_zh || sense.definition_en || "").trim()}`.trim(),
        })),
      })),
    ];
    const phrases = result.entry.phrases || [];
    if (phrases.length > 0) {
      items.push({
        id: "phrases",
        label: copy.phrases,
        count: phrases.length,
        dotColor: "warning.main",
        subItems: phrases.map(phrase => ({
          id: `phrase:${phrase.key}`,
          label: cleanDisplayWord(phrase.display_phrase || phrase.phrase),
        })),
      });
    }
    return items;
  }, [copy.phrases, groupedSenses, locale, result, zh]);

  const [activeSection, setActiveSection] = useState("overview");
  const containerRef = useRef<HTMLDivElement | null>(null);

  const jumpToSection = (id: string) => {
    const target = containerRef.current?.querySelector<HTMLElement>(`[data-dict-target="${CSS.escape(id)}"]`);
    if (!target) return;
    setActiveSection(id);
    target.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  useEffect(() => {
    if (!result || !outlineSections.length) return;
    const container = containerRef.current;
    if (!container) return;
    let scrollRoot: HTMLElement | null = null;
    let node = container.parentElement;
    while (node) {
      const overflowY = window.getComputedStyle(node).overflowY;
      if (overflowY === "auto" || overflowY === "scroll") {
        scrollRoot = node;
        break;
      }
      node = node.parentElement;
    }
    const observed = Array.from(container.querySelectorAll<HTMLElement>("[data-dict-section]"));
    if (!observed.length) return;
    const observer = new IntersectionObserver(
      entries => {
        const visible = entries
          .filter(entry => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        const topId = visible[0]?.target.getAttribute("data-dict-section");
        if (topId) setActiveSection(topId);
      },
      { root: scrollRoot, rootMargin: "-12% 0px -68% 0px", threshold: 0 },
    );
    for (const element of observed) observer.observe(element);
    return () => observer.disconnect();
  }, [outlineSections, result]);

  const sectionScrollMargin = embedded ? 2 : 11;

  return <>
    <Box ref={containerRef} component={embedded ? "div" : "main"} className={embedded ? undefined : "page-below-navbar"} sx={{ flex: 1, px: embedded ? 0 : 3, py: embedded ? 0 : { xs: 5, md: 8 } }}>
      <Box sx={{ width: "100%", maxWidth: embedded ? "100%" : 1060, mx: "auto" }}>
        {!embedded && <BackToEnglishLearner sx={{ mb: 2 }} />}
        <Box component="form" onSubmit={submit} sx={{ mb: embedded ? 2.5 : 4 }}>
          <Box sx={{ display: "flex", gap: 1, alignItems: "center" }}>
          <Autocomplete<Suggestion, false, false, true>
            freeSolo fullWidth size={embedded ? "small" : "medium"} options={suggestions} filterOptions={options => options}
            getOptionLabel={option => typeof option === "string" ? cleanDisplayWord(option) : cleanDisplayWord(option.word)}
            inputValue={input} onInputChange={(_event, value) => { setInput(value); if (!value.trim()) setSuggestions([]); }}
            onChange={(_event, value) => { if (value && typeof value !== "string") void lookup(value.lookupKey); }}
            renderOption={(props, option) => <li {...props} key={`${option.lookupKey}-${option.target || "entry"}`}>
              <Box sx={{ minWidth: 0 }}><Typography>{cleanDisplayWord(option.word)}</Typography>{option.meaning && <Typography variant="caption" color="text.secondary">{option.meaning}</Typography>}{option.isAlias && option.target && <Typography variant="caption" color="text.secondary">→ {cleanDisplayWord(option.target)}</Typography>}</Box>
            </li>}
            renderInput={params => <TextField
              {...params}
              autoFocus={!embedded}
              placeholder={copy.placeholder}
              slotProps={{
                ...params.slotProps,
                input: {
                  ...params.slotProps.input,
                  startAdornment: <InputAdornment position="start"><SearchRoundedIcon color="action" fontSize={embedded ? "small" : "medium"} /></InputAdornment>,
                },
                htmlInput: { ...params.slotProps.htmlInput, maxLength: 120, "aria-label": copy.placeholder },
              }}
            />}
          />
          <Tooltip title={listening ? copy.stopDictation : copy.dictate}><IconButton type="button" color={listening ? "error" : "default"} aria-label={listening ? copy.stopDictation : copy.dictate} aria-pressed={listening} onClick={toggleDictation} sx={{ width: embedded ? 40 : 52, height: embedded ? 40 : 52, border: 1, borderColor: listening ? "error.main" : "divider", borderRadius: 1.5 }}>{listening ? <StopCircleRoundedIcon fontSize={embedded ? "small" : "medium"} /> : <MicRoundedIcon fontSize={embedded ? "small" : "medium"} />}</IconButton></Tooltip>
          <Button type="submit" variant="contained" size={embedded ? "medium" : "large"} disabled={loading || !input.trim()} sx={{ minWidth: { xs: embedded ? 44 : 52, sm: embedded ? 96 : 112 }, height: embedded ? 40 : undefined, px: { xs: 1.5, sm: 2.5 }, borderRadius: 1.5, whiteSpace: "nowrap", flexShrink: 0 }}>
            {loading ? <CircularProgress size={20} color="inherit" /> : <><SearchRoundedIcon sx={{ display: { sm: "none" } }} /><Box component="span" sx={{ display: { xs: "none", sm: "inline" } }}>{copy.search}</Box></>}
          </Button>
          </Box>
        </Box>

        {!result && !loading && <Card variant="outlined" sx={{ borderRadius: 3 }}><CardContent sx={{ py: 7, textAlign: "center" }}>
          <Typography color="text.secondary">{copy.startHint}</Typography>
        </CardContent></Card>}

        {result && <Box sx={{ display: { xs: "block", md: "grid" }, gridTemplateColumns: { md: "196px minmax(0, 1fr)" }, gap: 2.5, alignItems: "start" }}>
          <Box
            component="nav"
            aria-label={zh ? "词条目录书签" : "Entry bookmarks"}
            sx={{
              display: { xs: "flex", md: "none" },
              gap: 0.75,
              overflowX: "auto",
              pb: 1.25,
              mb: 1.5,
              position: "sticky",
              top: embedded ? -16 : 64,
              zIndex: 2,
              bgcolor: "background.default",
              "&::-webkit-scrollbar": { display: "none" },
            }}
          >
            {outlineSections.map(section => {
              const active = activeSection === section.id;
              return (
                <Chip
                  key={section.id}
                  size="small"
                  clickable
                  color={active ? "primary" : "default"}
                  variant={active ? "filled" : "outlined"}
                  label={section.count !== undefined ? `${section.label} (${section.count})` : section.label}
                  onClick={() => jumpToSection(section.id)}
                  sx={{ flexShrink: 0, fontWeight: active ? 700 : 500, borderRadius: 1.5 }}
                />
              );
            })}
          </Box>

          <Card
            component="aside"
            variant="outlined"
            aria-label={zh ? "词条目录书签" : "Entry bookmarks"}
            sx={{
              display: { xs: "none", md: "block" },
              position: "sticky",
              top: embedded ? 0 : 88,
              maxHeight: embedded ? "calc(84dvh - 150px)" : "calc(100dvh - 120px)",
              overflowY: "auto",
              borderRadius: 3,
              bgcolor: "background.paper",
            }}
          >
            <CardContent sx={{ p: 1.5, "&:last-child": { pb: 1.5 } }}>
              <Stack direction="row" spacing={0.75} sx={{ alignItems: "center", px: 1, pb: 1, mb: 0.75, borderBottom: 1, borderColor: "divider" }}>
                <BookmarksRoundedIcon fontSize="small" color="primary" sx={{ fontSize: 16 }} />
                <Typography variant="caption" sx={{ fontWeight: 800, letterSpacing: "0.05em", textTransform: "uppercase", color: "text.secondary" }}>
                  {zh ? "目录书签" : "Bookmarks"}
                </Typography>
              </Stack>
              <Stack spacing={0.5}>
                {outlineSections.map(section => {
                  const active = activeSection === section.id || section.subItems.some(sub => sub.id === activeSection);
                  return (
                    <Box key={section.id}>
                      <Button
                        fullWidth
                        size="small"
                        color="inherit"
                        onClick={() => jumpToSection(section.id)}
                        sx={{
                          justifyContent: "space-between",
                          textTransform: "none",
                          px: 1,
                          py: 0.6,
                          borderRadius: 1.5,
                          fontSize: "0.82rem",
                          fontWeight: active ? 750 : 600,
                          color: active ? "primary.main" : "text.primary",
                          bgcolor: active ? "action.selected" : "transparent",
                          "&:hover": { bgcolor: "action.hover" },
                        }}
                      >
                        <Stack direction="row" spacing={0.85} sx={{ alignItems: "center", minWidth: 0 }}>
                          <Box component="span" sx={{ width: 7, height: 7, borderRadius: "50%", bgcolor: section.dotColor, flexShrink: 0 }} />
                          <Typography component="span" variant="body2" noWrap sx={{ fontSize: "inherit", fontWeight: "inherit" }}>{section.label}</Typography>
                        </Stack>
                        {section.count !== undefined && (
                          <Typography component="span" variant="caption" color="text.secondary" sx={{ ml: 0.75, fontWeight: 700, flexShrink: 0 }}>
                            {section.count}
                          </Typography>
                        )}
                      </Button>
                      {section.subItems.length > 0 && (
                        <Stack spacing={0.25} sx={{ pl: 1.75, mt: 0.25, borderLeft: 1, borderColor: "divider", ml: 1.35 }}>
                          {section.subItems.map(sub => {
                            const subActive = activeSection === sub.id;
                            return (
                              <Button
                                key={sub.id}
                                fullWidth
                                size="small"
                                color="inherit"
                                onClick={() => jumpToSection(sub.id)}
                                sx={{
                                  justifyContent: "flex-start",
                                  textAlign: "left",
                                  textTransform: "none",
                                  px: 0.85,
                                  py: 0.35,
                                  minHeight: 0,
                                  borderRadius: 1,
                                  fontSize: "0.75rem",
                                  fontWeight: subActive ? 700 : 400,
                                  color: subActive ? "primary.main" : "text.secondary",
                                  bgcolor: subActive ? "action.selected" : "transparent",
                                  "&:hover": { color: "text.primary", bgcolor: "action.hover" },
                                }}
                              >
                                <Typography component="span" variant="caption" noWrap sx={{ fontSize: "inherit", fontWeight: "inherit" }}>
                                  {sub.label}
                                </Typography>
                              </Button>
                            );
                          })}
                        </Stack>
                      )}
                    </Box>
                  );
                })}
              </Stack>
            </CardContent>
          </Card>

          <Stack spacing={2.5} sx={{ minWidth: 0 }}>
          <Card data-dict-target="overview" data-dict-section="overview" variant="outlined" sx={{ borderRadius: 3, overflow: "hidden", scrollMarginTop: sectionScrollMargin }}><CardContent sx={{ p: { xs: 2.5, sm: 3.5 } }}>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2} sx={{ justifyContent: "space-between", alignItems: { sm: "flex-start" } }}>
              <Box sx={{ minWidth: 0 }}>
                <Typography variant="h3" component="h1" sx={{ fontWeight: 800, letterSpacing: "-0.02em", lineHeight: 1.15, overflowWrap: "anywhere" }}>{cleanDisplayWord(result.entry.display_word || result.entry.word)}</Typography>
                {result.isAlias && <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>{copy.alias}: {result.query}</Typography>}
              </Box>
              <Stack direction="row" spacing={1.25} useFlexGap sx={{ flexWrap: "wrap", alignItems: "center" }}>
                {result.entry.pronunciation?.br && <Stack direction="row" spacing={1} sx={{ alignItems: "center", px: 1.25, py: 0.65, borderRadius: 2, border: 1, borderColor: "divider", bgcolor: "action.hover" }}>
                  <Box component="span" sx={{ minWidth: 28, px: 0.7, py: 0.2, borderRadius: 1, bgcolor: "primary.main", color: "primary.contrastText", fontSize: 11, lineHeight: 1.4, fontWeight: 800, letterSpacing: "0.06em", textAlign: "center", textTransform: "uppercase" }}>UK</Box>
                  <Typography component="span" sx={{ fontFamily: 'var(--font-inter), "MiSans", "Noto Sans", sans-serif', fontSize: "0.98rem", fontWeight: 500, letterSpacing: "0.02em" }}>{result.entry.pronunciation.br}</Typography>
                </Stack>}
                {result.entry.pronunciation?.us && <Stack direction="row" spacing={1} sx={{ alignItems: "center", px: 1.25, py: 0.65, borderRadius: 2, border: 1, borderColor: "divider", bgcolor: "action.hover" }}>
                  <Box component="span" sx={{ minWidth: 28, px: 0.7, py: 0.2, borderRadius: 1, bgcolor: "secondary.main", color: "secondary.contrastText", fontSize: 11, lineHeight: 1.4, fontWeight: 800, letterSpacing: "0.06em", textAlign: "center", textTransform: "uppercase" }}>US</Box>
                  <Typography component="span" sx={{ fontFamily: 'var(--font-inter), "MiSans", "Noto Sans", sans-serif', fontSize: "0.98rem", fontWeight: 500, letterSpacing: "0.02em" }}>{result.entry.pronunciation.us}</Typography>
                </Stack>}
                <Tooltip title={zh ? (canBookmark ? "加入收藏夹" : "登录后可加入收藏夹") : (canBookmark ? "Add to collection" : "Sign in to bookmark")}>
                  <span>
                    <IconButton
                      size="small"
                      color="primary"
                      aria-label={zh ? "加入收藏夹" : "Add to collection"}
                      disabled={!canBookmark}
                      onClick={() => void openBookmarkDialog()}
                      sx={{ width: 38, height: 38, border: 1, borderColor: "divider", borderRadius: 2, bgcolor: "action.hover" }}
                    >
                      <BookmarkAddRoundedIcon fontSize="small" />
                    </IconButton>
                  </span>
                </Tooltip>
              </Stack>
            </Stack>
            {Object.entries(result.entry.labels || {}).filter(([, value]) => Boolean(value)).length > 0 && <Stack direction="row" spacing={0.75} useFlexGap sx={{ mt: 2, flexWrap: "wrap" }}>
              {Object.entries(result.entry.labels || {}).filter(([, value]) => Boolean(value)).map(([key, value]) => <Chip key={key} size="small" variant="outlined" color={labelChipColor(key)} label={value === true ? key.toUpperCase() : `${key.toUpperCase()} ${String(value)}`} sx={{ height: 24, fontSize: "0.72rem", fontWeight: 750, letterSpacing: "0.04em", borderRadius: 1.5 }} />)}
            </Stack>}
            {(result.entry.forms || []).length > 0 && <Stack direction="row" spacing={0.75} useFlexGap sx={{ mt: 2, flexWrap: "wrap", alignItems: "center" }}>
              <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>{copy.wordForms}:</Typography>
              {(result.entry.forms || []).map((form, index) => <Chip key={`${form}-${index}`} size="small" label={form} sx={{ height: 24, fontSize: "0.78rem", borderRadius: 1.5 }} />)}
            </Stack>}
          </CardContent></Card>

          {groupedSenses.map(([pos, senses]) => <Card key={pos} data-dict-target={`pos:${pos}`} data-dict-section={`pos:${pos}`} variant="outlined" sx={{ borderRadius: 3, scrollMarginTop: sectionScrollMargin }}><CardContent sx={{ p: { xs: 2.5, sm: 3.5 } }}>
            <Stack direction="row" spacing={1} sx={{ alignItems: "center", mb: 1.25 }}>
              <Chip size="small" color={POS_COLORS[pos] || "default"} label={POS[pos]?.[locale] || pos} sx={{ height: 26, px: 0.5, fontWeight: 800, fontStyle: "italic", fontSize: "0.85rem", borderRadius: 1.5 }} />
              <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>{senses.length}</Typography>
            </Stack>
            <Divider />
            <Stack divider={<Divider flexItem sx={{ opacity: 0.5 }} />}>
              {senses.map(sense => <Box key={sense.key} data-dict-target={`sense:${sense.key}`} sx={{ scrollMarginTop: sectionScrollMargin }}><SenseView sense={sense} labels={copy} onSelectRef={word => void lookup(word)} /></Box>)}
            </Stack>
          </CardContent></Card>)}

          {(result.entry.phrases || []).length > 0 && <Card data-dict-target="phrases" data-dict-section="phrases" variant="outlined" sx={{ borderRadius: 3, scrollMarginTop: sectionScrollMargin }}><CardContent sx={{ p: { xs: 2.5, sm: 3.5 } }}>
            <Stack direction="row" spacing={1} sx={{ alignItems: "center", mb: 1.25 }}>
              <Typography variant="subtitle1" sx={{ fontWeight: 800 }}>{copy.phrases}</Typography>
              <Chip size="small" label={(result.entry.phrases || []).length} sx={{ height: 22, fontSize: "0.75rem", fontWeight: 700 }} />
            </Stack>
            <Divider />
            <Stack divider={<Divider flexItem />}>
              {(result.entry.phrases || []).map(phrase => <Box key={phrase.key} data-dict-target={`phrase:${phrase.key}`} sx={{ py: 2, scrollMarginTop: sectionScrollMargin }}>
                <Typography sx={{ fontWeight: 750, color: "primary.main", fontSize: "1.02rem", mb: 0.25 }}>{cleanDisplayWord(phrase.display_phrase || phrase.phrase)}</Typography>
                {(phrase.senses || []).map(sense => <SenseView key={sense.key} sense={sense} labels={copy} onSelectRef={word => void lookup(word)} />)}
              </Box>)}
            </Stack>
          </CardContent></Card>}
          </Stack>
        </Box>}

        {!embedded && <Box sx={{ mt: 3, textAlign: "right" }}><Button component={Link} href="/docs/dictionary" size="small">{locale === "zh" ? "查看词典 API 文档 →" : "Dictionary API documentation →"}</Button></Box>}
      </Box>
    </Box>
    {!embedded && <Footer />}
    <Dialog open={bookmarkOpen} onClose={savingBookmark ? undefined : () => setBookmarkOpen(false)} fullWidth maxWidth="xs">
      <DialogTitle>{zh ? "加入收藏夹" : "Add to collection"}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          {loadingCollections ? (
            <Box sx={{ display: "grid", placeItems: "center", py: 2 }}><CircularProgress size={24} /></Box>
          ) : (
            <Autocomplete
              options={[...collections, { collectionId: "__new__", name: zh ? "+ 新建收藏夹" : "+ New collection", items: [] }]}
              value={collections.find(item => item.collectionId === collectionId) || null}
              getOptionLabel={item => item.name}
              isOptionEqualToValue={(a, b) => a.collectionId === b.collectionId}
              onChange={(_event, value) => {
                if (value?.collectionId === "__new__") {
                  setBookmarkOpen(false);
                  setCollectionDialogOpen(true);
                } else {
                  setCollectionId(value?.collectionId || "");
                }
              }}
              renderInput={params => (
                <TextField
                  {...params}
                  label={zh ? "选择收藏夹" : "Choose collection"}
                  slotProps={{
                    ...params.slotProps,
                    htmlInput: { ...params.slotProps.htmlInput, readOnly: true, sx: { userSelect: "none", cursor: "pointer" } },
                  }}
                />
              )}
            />
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button disabled={savingBookmark} onClick={() => setBookmarkOpen(false)}>{zh ? "取消" : "Cancel"}</Button>
        <Button
          variant="contained"
          disabled={savingBookmark || loadingCollections || !collections.some(item => item.collectionId === collectionId)}
          onClick={() => void saveBookmark()}
        >
          {savingBookmark ? <CircularProgress size={18} color="inherit" /> : (zh ? "收藏" : "Bookmark")}
        </Button>
      </DialogActions>
    </Dialog>
    <CollectionDialog
      open={collectionDialogOpen}
      locale={locale}
      onClose={() => { setCollectionDialogOpen(false); setBookmarkOpen(true); }}
      onCreated={collection => {
        setCollections(current => [...current, collection]);
        setCollectionId(collection.collectionId);
        setBookmarkOpen(true);
      }}
    />
  </>;
}

export default function DictionaryClient() {
  const { t } = useI18n();
  useDocumentTitle(t.tools.dictionary.title);
  return <DictionaryLookup />;
}
