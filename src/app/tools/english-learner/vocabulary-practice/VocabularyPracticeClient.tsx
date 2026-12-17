"use client";

import { Fragment, useCallback, useEffect, useEffectEvent, useRef, useState, type RefObject } from "react";
import Link from "next/link";
import BackToEnglishLearner from "../BackToEnglishLearner";
import { Alert, Autocomplete, Box, Button, Card, CardContent, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, IconButton, LinearProgress, Stack, Switch, Tab, Tabs, TextField, Tooltip, Typography } from "@mui/material";
import { toast as globalToast } from "@components/ui/feedback/toast";
import BookmarkAddRoundedIcon from "@mui/icons-material/BookmarkAddRounded";
import CloudDownloadRoundedIcon from "@mui/icons-material/CloudDownloadRounded";
import CloudUploadRoundedIcon from "@mui/icons-material/CloudUploadRounded";
import CloudSyncRoundedIcon from "@mui/icons-material/CloudSyncRounded";
import ChevronLeftRoundedIcon from "@mui/icons-material/ChevronLeftRounded";
import SearchRoundedIcon from "@mui/icons-material/SearchRounded";
import DeleteOutlineRoundedIcon from "@mui/icons-material/DeleteOutlineRounded";
import DriveFileMoveRoundedIcon from "@mui/icons-material/DriveFileMoveRounded";
import CampaignRoundedIcon from "@mui/icons-material/CampaignRounded";
import NavigateNextRoundedIcon from "@mui/icons-material/NavigateNextRounded";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import RestartAltRoundedIcon from "@mui/icons-material/RestartAltRounded";
import MenuBookRoundedIcon from "@mui/icons-material/MenuBookRounded";
import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import PauseCircleOutlineRoundedIcon from "@mui/icons-material/PauseCircleOutlineRounded";
import VolumeUpRoundedIcon from "@mui/icons-material/VolumeUpRounded";
import RecordVoiceOverRoundedIcon from "@mui/icons-material/RecordVoiceOverRounded";
import CreateNewFolderRoundedIcon from "@mui/icons-material/CreateNewFolderRounded";
import DeleteForeverRoundedIcon from "@mui/icons-material/DeleteForeverRounded";
import Footer from "@components/ui/layout/Footer";
import CollectionDialog from "@components/vocabulary/CollectionDialog";
import VocabularyItemDialog from "@components/vocabulary/VocabularyItemDialog";
import { useDocumentTitle } from "@hooks/app/useDocumentTitle";
import { useI18n } from "@lib/i18n/app";
import { vocabularyPracticeTranslations } from "@lib/i18n/vocabulary-practice";
import { useSiteUrl } from "@lib/site-url";
import { getLlmModels, getLlmProfiles, LlmClient, type LlmModelProfile, type LlmProfile } from "@lib/llm";
import { useAuth } from "@lib/client-api/use-auth";
import { ApiError, authSession, dictionaryApi, toolsApi, vocabularyDrillApi, type DrillMeaning, type VocabularyCollection } from "@lib/client-api";
import { isForgotRetypeActive, isReadyToAdvance, type PracticeMode } from "@lib/vocabulary-practice/practice-flow";
import { dictionaryQuizSenses } from "@lib/vocabulary-practice/word-quiz";
import { DictionaryLookup } from "../dictionary/DictionaryClient";

type Mode = PracticeMode;
interface Exercise { id: number; english: string; phonetic: string; phonetics?: Array<{ accent: "uk" | "us" | "other"; text: string }>; chinese: string; examples?: Array<{ en: string; zh: string }>; hintIndexes: number[]; duplicateCount: number; exerciseKind?: "meanings" | "dictionary"; meanings?: DrillMeaning[]; meaningHints?: string[]; sourceDataset?: string; quizDataset?: string }
interface Grade { isCorrect: boolean; feedback: string }
interface LocalProgress { orderGeneratedAt?: string; order: number[]; index: number }

const PROGRESS_PREFIX = "vocabulary-practice-progress-v2:";
const AUTO_SAVE_PROGRESS_PREFIX = "vocabulary-practice-auto-save-progress:";
const AUTO_SPEAK_KEY = "vocabulary-practice-auto-speak";
const FIRST_LETTER_HINT_KEY = "vocabulary-practice-first-letter-hint";
const PAUSE_AFTER_CORRECT_KEY = "vocabulary-practice-pause-after-correct";
const SPEAK_AFTER_CORRECT_KEY = "vocabulary-practice-speak-after-correct";
const STAT_DELTAS_PREFIX = "vocabulary-practice-stat-deltas-v1:";
const DEFAULT_BUCKET_SIZE = 20;
const DEFAULT_REFILL_THRESHOLD = 6;
const WORD_INITIAL_BUCKET_SIZE = 5;
const WORD_BUCKET_SIZE = 10;
const WORD_REFILL_THRESHOLD = 3;
const WORD_WORKERS = 3;
const builtInDatasets = [{ id: "ncee", name: "NCEE · 全国高考词汇（3,796）" }];
const modes: Mode[] = ["phonetic", "meaning", "word"];
const phoneticTabGlyphs = ["ə", "æ", "ʃ", "θ", "ŋ", "ɜ", "ɔ", "ʊ"];
interface StatDelta { reviews?: import("@lib/vocabulary-practice/collection-memory").ReviewEvent[]; lastReviewedAt?: string; collectionId: string; dataset: string; sourceWordId: number; appearances: number; correct: number; wrong: number }


function normalize(value: string) { return value.trim().toLocaleLowerCase().replace(/[’]/g, "'").replace(/\s+/g, " "); }
function lettersOnly(value: string) { return value.toLocaleLowerCase().replace(/[^a-z]/g, ""); }
function wordInputOnly(value: string) { return value.toLocaleLowerCase().replace(/[^a-z -]/g, ""); }
function isImeEvent(event: { isComposing?: boolean; nativeEvent?: { isComposing?: boolean }; keyCode?: number }) { return Boolean(event.isComposing || event.nativeEvent?.isComposing || event.keyCode === 229); }
function modeFromHash(hash: string): Mode | null { const value = hash.replace(/^#/, "").toLocaleLowerCase(); return modes.includes(value as Mode) ? value as Mode : null; }
function shuffled<T>(items: T[]) { const result = [...items]; for (let index = result.length - 1; index > 0; index--) { const swap = Math.floor(Math.random() * (index + 1)); [result[index], result[swap]] = [result[swap], result[index]]; } return result; }
function isSameCatalog(order: number[], ids: number[]) { if (order.length !== ids.length) return false; const available = new Set(ids); return order.every(id => available.has(id)); }
function isCatalogOrder(order: number[], ids: number[]) { return order.length === ids.length && order.every((id, index) => id === ids[index]); }
function randomHintIndexes(word: string, firstMustBeInitial = false) { const count = lettersOnly(word).length; if (count <= 1) return []; const hintCount = count <= 6 ? 1 : 2; const indexes = Array.from({ length: count }, (_, index) => index).filter(index => !firstMustBeInitial || index !== 0); for (let index = indexes.length - 1; index > 0; index--) { const swap = Math.floor(Math.random() * (index + 1)); [indexes[index], indexes[swap]] = [indexes[swap], indexes[index]]; } return [...(firstMustBeInitial ? [0] : []), ...indexes.slice(0, hintCount - (firstMustBeInitial ? 1 : 0))].sort((a, b) => a - b); }
function normalizeMeanings(value: unknown): DrillMeaning[] { let parsed = value; if (typeof parsed === "string") { try { parsed = JSON.parse(parsed); } catch { return []; } } if (!Array.isArray(parsed)) return []; return parsed.flatMap(item => { if (!item || typeof item !== "object") return []; const text = String((item as { text?: unknown }).text || "").trim(); const rawPart = String((item as { partOfSpeech?: unknown }).partOfSpeech || "other"); const normalizedPart = rawPart === "vti" ? "v" : rawPart; const allowed: DrillMeaning["partOfSpeech"][] = ["vt", "vi", "v", "adj", "adv", "n", "prep", "conj", "pron", "int", "num", "art", "other"]; const partOfSpeech = allowed.includes(normalizedPart as DrillMeaning["partOfSpeech"]) ? normalizedPart as DrillMeaning["partOfSpeech"] : "other"; return text ? [{ text, partOfSpeech }] : []; }); }
function exerciseMeanings(exercise: Exercise) { return (exercise.meanings?.length ? exercise.meanings : [{ text: exercise.chinese, partOfSpeech: "other" as const }]).slice(0, 4); }

const meaningColors: Record<DrillMeaning["partOfSpeech"], "primary" | "secondary" | "success" | "info" | "warning" | "error" | "default"> = {
  n: "primary", v: "secondary", vt: "secondary", vi: "secondary",
  adj: "success", adv: "info", prep: "warning", conj: "warning",
  pron: "error", int: "error", num: "info", art: "default", other: "default",
};

function MeaningDisplay({ exercise, label }: { exercise: Exercise; label: string }) {
  const meanings = exercise.meanings?.length
    ? exercise.meanings
    : [{ partOfSpeech: "other" as const, text: exercise.chinese }];
  return <Box role="region" aria-label={label} tabIndex={0} sx={{ width: "100%", maxWidth: 800, maxHeight: "min(46dvh, 440px)", overflowY: "auto", overscrollBehavior: "contain", display: "grid", gridTemplateColumns: "auto minmax(0,1fr)", columnGap: 1.25, px: 1.5, py: .5, border: 1, borderColor: "divider", borderRadius: 2, bgcolor: "background.paper", textAlign: "left" }}>
    {meanings.map((meaning, meaningIndex) => {
      const definitions = meaning.text.split(/\s*\/\s*/).map(item => item.trim()).filter(Boolean);
      const rowSx = { py: .9, borderTop: meaningIndex ? 1 : 0, borderColor: "divider" };
      return <Fragment key={`${meaning.partOfSpeech}-${meaningIndex}`}>
        <Box sx={rowSx}><Chip size="small" color={meaningColors[meaning.partOfSpeech]} label={meaning.partOfSpeech} sx={{ minWidth: 44, height: 22, fontWeight: 800, textTransform: "lowercase" }} /></Box>
        <Typography sx={{ ...rowSx, minWidth: 0, fontSize: { xs: ".95rem", sm: "1rem" }, fontWeight: 520, lineHeight: 1.6, overflowWrap: "anywhere" }}>
          {definitions.map((definition, index) => <Fragment key={`${definition}-${index}`}>{index > 0 && <Box component="span" aria-hidden sx={{ mx: .75, color: "text.disabled" }}>·</Box>}<Box component="span">{definition}</Box></Fragment>)}
        </Typography>
      </Fragment>;
    })}
  </Box>;
}

function RevealedWordBanner({ answerLabel, word, notice }: { answerLabel: string; word: string; notice: string }) {
  return <Box role="status" sx={{ px: 1.5, py: 1, borderLeft: 3, borderColor: "warning.main", bgcolor: "rgba(255, 193, 7, .14)", borderRadius: 1.5, textAlign: "left" }}>
    <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap", alignItems: "baseline", justifyContent: "space-between" }}>
      <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>{answerLabel}</Typography>
      <Typography variant="caption" color="text.secondary">{notice}</Typography>
    </Stack>
    <Typography sx={{ mt: .25, fontFamily: 'var(--font-inter), "MiSans", "Noto Sans", sans-serif', fontSize: { xs: "1.15rem", sm: "1.3rem" }, fontWeight: 750, letterSpacing: ".02em", overflowWrap: "anywhere" }}>{word}</Typography>
  </Box>;
}

function InitialHintIcon({ active }: { active: boolean }) {
  return <Box aria-hidden sx={{ display: "inline-flex", alignItems: "baseline", minWidth: 26, fontFamily: "var(--font-inter)", fontWeight: 850, letterSpacing: "-.12em" }}><Box component="span" sx={{ color: active ? "primary.contrastText" : "primary.main", fontSize: 18 }}>A</Box><Box component="span" sx={{ color: active ? "rgba(255,255,255,.6)" : "text.disabled", fontSize: 15 }}>b</Box></Box>;
}

function ModeLabel({ from, to }: { from: string; to: string }) {
  return <Stack direction="row" spacing={.65} sx={{ alignItems: "center", fontWeight: 750, fontSize: { xs: 16, sm: 18 }, lineHeight: 1 }}><Box component="span">{from}</Box><Box component="span" sx={{ color: "text.secondary", fontSize: 14 }}>→</Box><Box component="span">{to}</Box></Stack>;
}

function FirstLetterHintButton({ copy, active, onClick }: { copy: typeof vocabularyPracticeTranslations.en; active: boolean; onClick: () => void }) {
  return <Tooltip title={copy.firstLetterHintDescription}><IconButton size="small" aria-label={copy.firstLetterHint} aria-pressed={active} onClick={onClick} sx={{ width: 36, height: 36, borderRadius: 1.5, color: active ? "primary.contrastText" : "text.secondary", bgcolor: active ? "primary.main" : "transparent", "&:hover": { bgcolor: active ? "primary.dark" : "action.hover" } }}><InitialHintIcon active={active} /></IconButton></Tooltip>;
}

function PauseAfterCorrectButton({ copy, active, onClick }: { copy: typeof vocabularyPracticeTranslations.en; active: boolean; onClick: () => void }) {
  return <Tooltip title={copy.pauseAfterCorrectDescription}><IconButton size="small" aria-label={copy.pauseAfterCorrect} aria-pressed={active} onClick={onClick} sx={{ width: 36, height: 36, borderRadius: 1.5, color: active ? "primary.contrastText" : "text.secondary", bgcolor: active ? "primary.main" : "transparent", "&:hover": { bgcolor: active ? "primary.dark" : "action.hover" } }}><PauseCircleOutlineRoundedIcon fontSize="small" /></IconButton></Tooltip>;
}

function SpeakAfterCorrectButton({ copy, active, onClick }: { copy: typeof vocabularyPracticeTranslations.en; active: boolean; onClick: () => void }) {
  return <Tooltip title={copy.speakAfterCorrectDescription}><IconButton size="small" aria-label={copy.speakAfterCorrect} aria-pressed={active} onClick={onClick} sx={{ width: 36, height: 36, borderRadius: 1.5, color: active ? "primary.contrastText" : "text.secondary", bgcolor: active ? "primary.main" : "transparent", "&:hover": { bgcolor: active ? "primary.dark" : "action.hover" } }}><RecordVoiceOverRoundedIcon fontSize="small" /></IconButton></Tooltip>;
}

function AutoSpeakButton({ copy, active, onClick }: { copy: typeof vocabularyPracticeTranslations.en; active: boolean; onClick: () => void }) {
  return <Tooltip title={copy.autoSpeakDescription}><IconButton size="small" aria-label={copy.autoSpeakLabel} aria-pressed={active} onClick={onClick} sx={{ width: 36, height: 36, borderRadius: 1.5, color: active ? "primary.contrastText" : "text.secondary", bgcolor: active ? "primary.main" : "transparent", "&:hover": { bgcolor: active ? "primary.dark" : "action.hover" } }}><VolumeUpRoundedIcon fontSize="small" /></IconButton></Tooltip>;
}

function PronunciationCard({ exercise, listenLabel, onSpeak }: { exercise: Exercise; listenLabel: string; onSpeak?: () => void }) {
  const pronunciations = exercise.phonetics?.length
    ? exercise.phonetics
    : exercise.phonetic ? [{ accent: "other" as const, text: exercise.phonetic }] : [];
  return <Box sx={{ display: "flex", alignItems: "stretch", maxWidth: "100%", border: 1, borderColor: "divider", borderRadius: 2.5, overflow: "hidden", bgcolor: "background.paper", boxShadow: "0 8px 28px rgba(0,0,0,.08)" }}>
    <Stack direction="row" spacing={{ xs: 1.5, sm: 2.5 }} useFlexGap sx={{ px: { xs: 1.75, sm: 2.5 }, py: 1.5, flexWrap: "wrap", alignItems: "center", justifyContent: "center" }}>
      {pronunciations.map(item => <Stack key={`${item.accent}-${item.text}`} direction="row" spacing={1} sx={{ alignItems: "center" }}>
        <Box component="span" sx={{ minWidth: 30, px: .75, py: .25, borderRadius: 1, bgcolor: item.accent === "uk" ? "primary.main" : item.accent === "us" ? "secondary.main" : "text.secondary", color: item.accent === "uk" ? "primary.contrastText" : item.accent === "us" ? "secondary.contrastText" : "background.paper", fontSize: 11, lineHeight: 1.5, fontWeight: 800, letterSpacing: ".08em", textAlign: "center", textTransform: "uppercase" }}>{item.accent === "other" ? "IPA" : item.accent}</Box>
        <Typography component="span" sx={{ color: "text.primary", fontFamily: 'var(--font-inter), "MiSans", "Noto Sans", sans-serif', fontSize: { xs: "1.2rem", sm: "1.4rem" }, fontWeight: 500, letterSpacing: ".025em", lineHeight: 1.35 }}>{item.text}</Typography>
      </Stack>)}
    </Stack>
    {onSpeak && <Tooltip title={listenLabel}><IconButton aria-label={listenLabel} onClick={onSpeak} sx={{ width: 52, borderRadius: 0, borderLeft: 1, borderColor: "divider", color: "primary.main", bgcolor: "action.hover", "&:hover": { bgcolor: "primary.main", color: "primary.contrastText" } }}><CampaignRoundedIcon /></IconButton></Tooltip>}
  </Box>;
}

function WordMeaningAnswers({ exercise, values, onChange, onForget, onSubmit, inputRef, forgotten, correct, copy }: { exercise: Exercise; values: string[]; onChange: (index: number, value: string) => void; onForget: () => void; onSubmit: () => void; inputRef: RefObject<HTMLInputElement | null>; forgotten: boolean; correct: boolean; copy: typeof vocabularyPracticeTranslations.en }) {
  const [showHint, setShowHint] = useState(false);
  const meanings = exerciseMeanings(exercise);
  const hints = exercise.meaningHints || [];
  return <Stack spacing={1}>
    {meanings.map((meaning, index) => <Stack key={`${meaning.partOfSpeech}-${index}`} direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ alignItems: { sm: "flex-start" } }}>
      <Chip size="small" color={meaningColors[meaning.partOfSpeech]} label={meaning.partOfSpeech} sx={{ mt: { sm: 1.5 }, minWidth: 48, alignSelf: { xs: "flex-start", sm: "auto" }, fontWeight: 800 }} />
      <TextField inputRef={index === 0 ? inputRef : undefined} autoFocus={index === 0} fullWidth multiline minRows={1} label={`${copy.answerMeaning} ${index + 1}`} value={values[index] || ""} slotProps={{ htmlInput: { readOnly: correct || forgotten } }} onChange={event => { if (!correct && !forgotten) onChange(index, event.target.value); }} onKeyDown={event => { if (isImeEvent(event)) return; if (correct || forgotten) { if (event.key === "Enter" && !event.shiftKey && !event.repeat) { event.preventDefault(); onSubmit(); } return; } if (event.key === ";") { event.preventDefault(); onForget(); } else if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); onSubmit(); } }} helperText={!forgotten && !correct && showHint && hints[index] ? hints[index] : undefined} sx={correct ? { bgcolor: "rgba(46, 125, 50, .16)", borderRadius: 1, "& .MuiOutlinedInput-notchedOutline": { borderColor: "success.main" }, "& .MuiInputBase-input": { color: "success.main", fontWeight: 700 } } : forgotten ? { bgcolor: "rgba(255, 193, 7, .18)" } : undefined} />
    </Stack>)}
    {!forgotten && !correct && hints.some(Boolean) && <Button size="small" sx={{ alignSelf: "flex-start" }} onClick={() => setShowHint(current => !current)}>{showHint ? copy.hideMeaningHint : copy.showMeaningHint}</Button>}
    {(forgotten || correct) && <Box sx={{ px: 1.5, py: 1, borderLeft: 2, borderColor: correct ? "success.main" : "primary.main", bgcolor: "action.hover", borderRadius: 1 }}><Typography variant="caption" color="text.secondary">{copy.referenceMeanings}</Typography>{meanings.map((meaning, index) => <Typography key={index} variant="body2"><b>{meaning.partOfSpeech}</b> {meaning.text}</Typography>)}</Box>}
  </Stack>;
}

function concurrentOrderedMap<T, R>(items: T[], limit: number, worker: (item: T) => Promise<R>, onProgress: (ready: R[]) => void) {
  const results: Array<R | undefined> = Array(items.length); let nextIndex = 0; let readyCount = 0; let resolveFirst!: (value: R) => void;
  const first = new Promise<R>(resolve => { resolveFirst = resolve; });
  const run = async () => { while (true) { const index = nextIndex++; if (index >= items.length) return; results[index] = await worker(items[index]); const previousReadyCount = readyCount; while (readyCount < results.length && results[readyCount] !== undefined) readyCount++; if (readyCount !== previousReadyCount) { const ready = results.slice(0, readyCount) as R[]; if (previousReadyCount === 0) resolveFirst(ready[0]); onProgress(ready); } } };
  const done = items.length ? Promise.all(Array.from({ length: Math.min(limit, items.length) }, run)).then(() => results as R[]) : Promise.resolve([] as R[]);
  return { first, done };
}

export default function VocabularyPracticeClient() {
  const { locale } = useI18n(); const copy = vocabularyPracticeTranslations[locale]; const settingsUrl = useSiteUrl("main", "/settings"); const { status, user } = useAuth(); useDocumentTitle(copy.title);
  const [dataset, setDataset] = useState("ncee"); const [mode, setMode] = useState<Mode>("phonetic"); const [hashReady, setHashReady] = useState(false); const [exercise, setExercise] = useState<Exercise | null>(null); const [answer, setAnswer] = useState("");
  const [meaningAnswers, setMeaningAnswers] = useState<string[]>([]); const [collections, setCollections] = useState<VocabularyCollection[]>([]); const [favoriteOpen, setFavoriteOpen] = useState(false); const [collectionId, setCollectionId] = useState("");
  const [customWordOpen, setCustomWordOpen] = useState(false); const [collectionDialogOpen, setCollectionDialogOpen] = useState(false);
  const [resumeFavoriteAfterCollectionCreate, setResumeFavoriteAfterCollectionCreate] = useState(false);
  const [collectionDeleteOpen, setCollectionDeleteOpen] = useState(false); const [deletingCollection, setDeletingCollection] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false); const [syncBusy, setSyncBusy] = useState(false); const [syncError, setSyncError] = useState("");
  const [autoSaveAccount, setAutoSaveAccount] = useState<string | null>(null);
  const progressUploadsRef = useRef(new Map<string, Promise<void>>());
  const autoSaveFailedRef = useRef(false);
  const [searchWord, setSearchWord] = useState("");
  const [searchOpen, setSearchOpen] = useState(false); const [searchBusy, setSearchBusy] = useState(false); const [searchResults, setSearchResults] = useState<Exercise[]>([]);
  const [dictionaryOpen, setDictionaryOpen] = useState(false);
  const speechRequestRef = useRef(0);
  const speechCancelRef = useRef<(() => void) | null>(null);
  const speechAbortRef = useRef<AbortController | null>(null);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);
  const generatedAudioRef = useRef(new Map<string, string>());
  const browserTtsFailedRef = useRef(false);
  const systemTtsFailedRef = useRef(false);
  const [deleting, setDeleting] = useState(false); const [transferring, setTransferring] = useState(false);
  const [grade, setGrade] = useState<Grade | null>(null); const [loading, setLoading] = useState(false); const [error, setError] = useState(""); const [autoSpeak, setAutoSpeak] = useState(true);
  const [firstLetterHint, setFirstLetterHint] = useState(false);
  const [pauseAfterCorrect, setPauseAfterCorrect] = useState(false); const [speakAfterCorrect, setSpeakAfterCorrect] = useState(false); const [answerCorrect, setAnswerCorrect] = useState(false);
  const [phoneticTabGlyph, setPhoneticTabGlyph] = useState("ə");
  const [phoneticRevealed, setPhoneticRevealed] = useState(false);
  const [wrongFlash, setWrongFlash] = useState(false); const [forgotten, setForgotten] = useState(false);
  const [position, setPosition] = useState(0); const [total, setTotal] = useState(0); const [bucketRemaining, setBucketRemaining] = useState(0); const [tokenUsage, setTokenUsage] = useState(0);
  const bucketRef = useRef<Exercise[]>([]); const pendingBucketRef = useRef<Promise<Exercise[]> | null>(null); const refillInFlightRef = useRef(false); const awaitingExerciseRef = useRef(false); const progressRef = useRef<LocalProgress | null>(null); const loadingRef = useRef(false); const loadSequenceRef = useRef(0); const collectionsRef = useRef<VocabularyCollection[]>([]);
  const shownQuestionRef = useRef(""); const outcomeRecordedRef = useRef(false); const statsFlushRef = useRef<Promise<void> | null>(null);
  const answerInputRef = useRef<HTMLInputElement>(null);
  const [models, setModels] = useState<LlmModelProfile[]>([]); const [providers, setProviders] = useState<LlmProfile[]>([]); const [modelId, setModelId] = useState("");
  const selected = models.find((item) => item.id === modelId); const provider = providers.find((item) => item.id === selected?.providerId);
  const firstLetterHintRef = useRef(firstLetterHint);
  const selectedRef = useRef(selected);
  const providerRef = useRef(provider);
  const statusRef = useRef(status);
  const copyLoadFailedRef = useRef(copy.loadFailed);
  const copyAutoSaveFailedRef = useRef(copy.autoSaveFailed);
  const searchRequestRef = useRef(0);
  const anyDialogOpen = dictionaryOpen || searchOpen || syncOpen || favoriteOpen || customWordOpen || collectionDialogOpen || collectionDeleteOpen;
  const forgotRetypeActive = isForgotRetypeActive(mode, forgotten, answerCorrect);
  const readyToAdvance = isReadyToAdvance(mode, forgotten, answerCorrect);
  const datasets = [...builtInDatasets, ...collections.map(item => ({ id: `collection:${item.collectionId}`, name: `★ ${item.name} (${item.items.length})` }))];
  const selectedCollection = dataset.startsWith("collection:") ? collections.find(item => item.collectionId === dataset.slice(11)) : undefined;
  const bucketCapacity = mode === "word" ? WORD_BUCKET_SIZE : DEFAULT_BUCKET_SIZE; const refillThreshold = mode === "word" ? WORD_REFILL_THRESHOLD : DEFAULT_REFILL_THRESHOLD;
  const choosePhoneticTabGlyph = () => setPhoneticTabGlyph(phoneticTabGlyphs[Math.floor(Math.random() * phoneticTabGlyphs.length)]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const loadedProviders = getLlmProfiles();
      const providerIds = new Set(loadedProviders.map((item) => item.id));
      const available = getLlmModels().filter((item) => item.id && item.providerId && providerIds.has(item.providerId) && item.modelId.trim());
      setModels(available);
      setProviders(loadedProviders);
      setModelId(available[0]?.id || "");
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);
  useEffect(() => {
    const applyHash = () => {
      const hashMode = modeFromHash(window.location.hash);
      if (hashMode) setMode(hashMode);
      else window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}#phonetic`);
      setHashReady(true);
    };
    const timer = window.setTimeout(applyHash, 0);
    window.addEventListener("hashchange", applyHash);
    return () => { window.clearTimeout(timer); window.removeEventListener("hashchange", applyHash); };
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const savedAutoSpeak = localStorage.getItem(AUTO_SPEAK_KEY);
      const savedFirstLetterHint = localStorage.getItem(FIRST_LETTER_HINT_KEY);
      const savedPauseAfterCorrect = localStorage.getItem(PAUSE_AFTER_CORRECT_KEY);
      const savedSpeakAfterCorrect = localStorage.getItem(SPEAK_AFTER_CORRECT_KEY);
      if (savedAutoSpeak !== null) setAutoSpeak(savedAutoSpeak === "true");
      if (savedFirstLetterHint !== null) {
        const checked = savedFirstLetterHint === "true";
        firstLetterHintRef.current = checked;
        setFirstLetterHint(checked);
      }
      if (savedPauseAfterCorrect !== null) setPauseAfterCorrect(savedPauseAfterCorrect === "true");
      if (savedSpeakAfterCorrect !== null) setSpeakAfterCorrect(savedSpeakAfterCorrect === "true");
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);
  useEffect(() => { collectionsRef.current = collections; }, [collections]);
  useEffect(() => { firstLetterHintRef.current = firstLetterHint; }, [firstLetterHint]);
  useEffect(() => { selectedRef.current = selected; }, [selected]);
  useEffect(() => { providerRef.current = provider; }, [provider]);
  useEffect(() => { statusRef.current = status; }, [status]);
  useEffect(() => { copyLoadFailedRef.current = copy.loadFailed; }, [copy.loadFailed]);
  useEffect(() => { copyAutoSaveFailedRef.current = copy.autoSaveFailed; }, [copy.autoSaveFailed]);
  useEffect(() => {
    const account = user?.userId;
    if (!account) return;
    const key = AUTO_SAVE_PROGRESS_PREFIX + account;
    const readPreference = () => setAutoSaveAccount(localStorage.getItem(key) === "true" ? account : null);
    const timer = window.setTimeout(readPreference, 0);
    window.addEventListener("storage", readPreference);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("storage", readPreference);
    };
  }, [user?.userId]);

  const queueProgressUpload = useCallback((account: string, dataset: string, mode: Mode, progress: LocalProgress, automatic = false) => {
    const key = `${account}:${dataset}:${mode}`;
    const uploads = progressUploadsRef.current;
    const snapshot = { ...progress, order: [...progress.order], dataset, mode };
    const previousUpload = uploads.get(key) ?? Promise.resolve();
    const upload: Promise<void> = previousUpload.catch(() => undefined).then(async () => {
      if (authSession.getSnapshot().user?.userId !== account) throw new Error("Account changed");
      if (automatic && (uploads.get(key) !== upload || localStorage.getItem(AUTO_SAVE_PROGRESS_PREFIX + account) !== "true")) return;
      const { saved } = await vocabularyDrillApi.saveProgress(snapshot);
      if (!saved) throw new Error("Progress was not saved");
      autoSaveFailedRef.current = false;
    }).finally(() => {
      if (uploads.get(key) === upload) uploads.delete(key);
    });
    uploads.set(key, upload);
    return upload;
  }, []);

  const persistProgress = useCallback((dataset: string, mode: Mode, progress: LocalProgress, changed = true) => {
    localStorage.setItem(`${PROGRESS_PREFIX}${dataset}:${mode}`, JSON.stringify(progress));
    const { user } = authSession.getSnapshot();
    if (!changed || user?.status !== 1 || !user.userId || localStorage.getItem(AUTO_SAVE_PROGRESS_PREFIX + user.userId) !== "true") return;
    void queueProgressUpload(user.userId, dataset, mode, progress, true).catch(() => {
      if (autoSaveFailedRef.current || authSession.getSnapshot().user?.userId !== user.userId) return;
      autoSaveFailedRef.current = true;
      globalToast.error(copyAutoSaveFailedRef.current);
    });
  }, [queueProgressUpload]);
  const speak = useCallback((word: string, notifyOnFailure = false) => {
    const requestId = ++speechRequestRef.current;
    speechCancelRef.current?.();
    speechAbortRef.current?.abort();
    activeAudioRef.current?.pause();
    activeAudioRef.current = null;
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();

    let reported = false;
    const reportFailure = () => {
      if (reported || requestId !== speechRequestRef.current || !notifyOnFailure) return;
      reported = true;
      globalToast.warning(copy.pronunciationUnavailable);
    };
    const speakWithBrowser = (voice?: SpeechSynthesisVoice) => new Promise<"ok" | "blocked" | "failed">((resolve) => {
      if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
        resolve("failed");
        return;
      }
      const synthesis = window.speechSynthesis;
      const utterance = new SpeechSynthesisUtterance(word);
      utterance.lang = "en-US";
      utterance.rate = .9;
      if (voice) utterance.voice = voice;
      let startedAt = 0;
      let finished = false;
      let timer: number;
      const finish = (outcome: "ok" | "blocked" | "failed") => {
        if (finished) return;
        finished = true;
        window.clearTimeout(timer);
        utterance.onstart = null;
        utterance.onend = null;
        utterance.onerror = null;
        if (speechCancelRef.current === cancel) speechCancelRef.current = null;
        resolve(requestId === speechRequestRef.current ? outcome : "blocked");
      };
      const cancel = () => { synthesis.cancel(); finish("blocked"); };
      speechCancelRef.current = cancel;
      utterance.onstart = () => {
        startedAt = performance.now();
        window.clearTimeout(timer);
        timer = window.setTimeout(() => { synthesis.cancel(); finish("failed"); }, 15_000);
      };
      utterance.onend = () => finish(startedAt > 0 ? "ok" : "failed");
      utterance.onerror = (event) => {
        const code = event?.error;
        finish(code === "not-allowed" || code === "interrupted" || code === "canceled" ? "blocked" : "failed");
      };
      timer = window.setTimeout(() => { synthesis.cancel(); finish("failed"); }, 4_000);
      try { synthesis.speak(utterance); } catch { finish("failed"); }
    });

    const playGenerated = async () => {
      try {
        let audioUrl = generatedAudioRef.current.get(word);
        if (!audioUrl) {
          const controller = new AbortController();
          speechAbortRef.current = controller;
          const timeout = window.setTimeout(() => controller.abort(), 10_000);
          try {
            let blob: Blob;
            try {
              blob = await toolsApi.pronounce(word, { signal: controller.signal });
            } catch (error) {
              if (error instanceof ApiError && error.status === 429) {
                if (notifyOnFailure && requestId === speechRequestRef.current) {
                  reported = true;
                  globalToast.warning(copy.pronunciationRateLimited);
                }
                return;
              }
              throw error;
            }
            if (!blob.size || blob.size > 2_000_000 || !blob.type.startsWith("audio/")) throw new Error("Invalid pronunciation audio");
            if (requestId !== speechRequestRef.current) return;
            audioUrl = URL.createObjectURL(blob);
            const cache = generatedAudioRef.current;
            cache.set(word, audioUrl);
            if (cache.size > 16) {
              const oldest = cache.keys().next().value;
              if (oldest) { URL.revokeObjectURL(cache.get(oldest)!); cache.delete(oldest); }
            }
          } finally {
            window.clearTimeout(timeout);
            if (speechAbortRef.current === controller) speechAbortRef.current = null;
          }
        }
        if (requestId !== speechRequestRef.current) return;
        const audio = new Audio(audioUrl);
        activeAudioRef.current = audio;
        audio.onended = () => { if (activeAudioRef.current === audio) activeAudioRef.current = null; };
        audio.onerror = () => {
          if (activeAudioRef.current === audio) activeAudioRef.current = null;
          if (generatedAudioRef.current.get(word) === audioUrl) {
            generatedAudioRef.current.delete(word);
            URL.revokeObjectURL(audioUrl);
          }
          reportFailure();
        };
        await audio.play();
      } catch { reportFailure(); }
    };

    void (async () => {
      const voices = "speechSynthesis" in window ? window.speechSynthesis.getVoices() : [];
      const browserVoice = voices.find((voice) => !voice.localService && /^en-US$/i.test(voice.lang))
        || voices.find((voice) => /^en-US$/i.test(voice.lang))
        || voices.find((voice) => !voice.localService && /^en(?:-|_)/i.test(voice.lang))
        || voices.find((voice) => /^en(?:-|_)/i.test(voice.lang));
      if (!browserTtsFailedRef.current) {
        const outcome = await speakWithBrowser(browserVoice);
        if (outcome === "ok" || requestId !== speechRequestRef.current) return;
        if (outcome === "failed" && notifyOnFailure) browserTtsFailedRef.current = true;
      }
      const localVoice = !systemTtsFailedRef.current && "speechSynthesis" in window
        ? window.speechSynthesis.getVoices().find((voice) => voice.localService && /^en(?:-|_)/i.test(voice.lang) && voice.voiceURI !== browserVoice?.voiceURI)
        : undefined;
      if (localVoice) {
        const outcome = await speakWithBrowser(localVoice);
        if (outcome === "ok" || requestId !== speechRequestRef.current) return;
        if (outcome === "failed" && notifyOnFailure) systemTtsFailedRef.current = true;
      }
      await playGenerated();
    })();
  }, [copy.pronunciationRateLimited, copy.pronunciationUnavailable]);
  useEffect(() => () => {
    speechRequestRef.current++;
    speechCancelRef.current?.();
    speechAbortRef.current?.abort();
    activeAudioRef.current?.pause();
    for (const url of generatedAudioRef.current.values()) URL.revokeObjectURL(url);
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  }, []);
  const flushStats = useCallback(async () => {
    const { status, user } = authSession.getSnapshot();
    if (status !== "authenticated" || user?.status !== 1 || !user.userId) return;
    if (statsFlushRef.current) return statsFlushRef.current;
    const task = (async () => {
      const key = `${STAT_DELTAS_PREFIX}${user.userId}`; const snapshot = localStorage.getItem(key); if (!snapshot) return;
      let deltas: StatDelta[]; try { deltas = JSON.parse(snapshot); } catch { localStorage.removeItem(key); return; }
      if (!Array.isArray(deltas) || !deltas.length) { localStorage.removeItem(key); return; }
      await vocabularyDrillApi.saveStatDeltas(deltas);
      const currentRaw = localStorage.getItem(key); if (!currentRaw) return;
      try {
        const current = JSON.parse(currentRaw) as StatDelta[]; const sent = new Map(deltas.map(item => [`${item.collectionId}\u0000${item.dataset}\u0000${item.sourceWordId}`, item]));
        const remaining = current.flatMap(item => { const prior = sent.get(`${item.collectionId}\u0000${item.dataset}\u0000${item.sourceWordId}`); if (!prior) return [item]; const sentReviews = new Set(prior.reviews?.map(event => event.id)); const next = { ...item, reviews: item.reviews?.filter(event => !sentReviews.has(event.id)), appearances: Math.max(0, item.appearances - prior.appearances), correct: Math.max(0, item.correct - prior.correct), wrong: Math.max(0, item.wrong - prior.wrong) }; return next.appearances || next.correct || next.wrong ? [next] : []; });
        if (remaining.length) localStorage.setItem(key, JSON.stringify(remaining)); else localStorage.removeItem(key);
      } catch { /* keep newer local deltas for a later retry */ }
    })();
    statsFlushRef.current = task;
    try { await task; } finally { if (statsFlushRef.current === task) statsFlushRef.current = null; }
  }, []);
  const verifiedAccountId = user?.status === 1 ? user.userId : undefined;
  useEffect(() => {
    if (!verifiedAccountId) {
      if (status !== "uninitialized" && status !== "authenticating" && status !== "refreshing") {
        collectionsRef.current = [];
        const clearTimer = window.setTimeout(() => {
          setCollections([]);
          setCollectionId("");
          setDataset(current => current.startsWith("collection:") ? "ncee" : current);
        }, 0);
        return () => window.clearTimeout(clearTimer);
      }
      return;
    }
    let cancelled = false;
    const isCurrent = () => !cancelled && authSession.getSnapshot().user?.userId === verifiedAccountId;
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          await flushStats().catch(() => undefined);
          if (!isCurrent()) return;
          const data = await vocabularyDrillApi.userData();
          if (!isCurrent()) return;
          const normalized = data.collections.map(collection => ({
            ...collection,
            items: collection.items.map(item => ({
              ...item, sourceWordId: Number(item.sourceWordId), meanings: normalizeMeanings(item.meanings),
            })),
          }));
          collectionsRef.current = normalized;
          setCollections(normalized);
          setCollectionId(current => normalized.some(collection => collection.collectionId === current)
            ? current : normalized[0]?.collectionId || "");
        } catch { /* retry when the next practice sequence is loaded */ }
      })();
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [flushStats, status, verifiedAccountId]);
  const fetchWords = useCallback(async (targetDataset: string, targetMode: Mode, ids: number[]) => {
    if (!ids.length) return [];
    const useFirstLetterHint = firstLetterHintRef.current;
    if (targetDataset.startsWith("collection:")) {
      const collection = collectionsRef.current.find(item => targetDataset === `collection:${item.collectionId}`);
      if (!collection) throw new Error("collection_not_found");
      const byId = new Map(collection.items.map(item => [Number(item.sourceWordId), item]));
      return ids.flatMap(rawId => {
        const id = Number(rawId);
        const item = byId.get(id);
        if (!item) return [];
        return [{ id, english: item.word, phonetic: item.phonetic, phonetics: item.phonetics, chinese: item.meanings.map(m => m.text).join("；"), examples: item.example ? [{ en: item.example, zh: "" }] : undefined, hintIndexes: randomHintIndexes(item.word, useFirstLetterHint), duplicateCount: 1, meanings: item.meanings, sourceDataset: item.dataset }];
      });
    }
    const words = await vocabularyDrillApi.words(targetDataset, targetMode, ids) as Exercise[];
    const prepared = targetMode === "word" ? words.map(word => ({ ...word, quizDataset: targetDataset })) : words;
    return useFirstLetterHint ? prepared.map(word => ({ ...word, hintIndexes: randomHintIndexes(word.english, true) })) : prepared;
  }, []);
  const enrichWord = useCallback(async (word: Exercise) => {
    const fallback = word.meanings?.length ? word.meanings : [{ text: word.chinese, partOfSpeech: "other" as const }];
    if (!word.quizDataset) return { ...word, exerciseKind: "meanings" as const, meanings: fallback.slice(0, 4) };
    try {
      const cached = await vocabularyDrillApi.wordQuiz(word.quizDataset, word.id);
      if (cached.quiz) return { ...word, exerciseKind: cached.quiz.exerciseKind, meanings: cached.quiz.meanings.slice(0, 4), meaningHints: cached.quiz.hints.slice(0, 4) };
      const currentStatus = statusRef.current;
      const currentSelected = selectedRef.current;
      const currentProvider = providerRef.current;
      if (currentStatus !== "authenticated" || !cached.canGenerate || !currentSelected || !currentProvider) return { ...word, exerciseKind: "meanings" as const, meanings: fallback.slice(0, 4) };

      const dictionary = await dictionaryApi.lookup(word.english).catch(() => null) as { entry: Parameters<typeof dictionaryQuizSenses>[0] } | null;
      if (!dictionary) return { ...word, exerciseKind: "meanings" as const, meanings: fallback.slice(0, 4) };
      const senses = dictionaryQuizSenses(dictionary.entry);
      if (!senses.length) return { ...word, exerciseKind: "meanings" as const, meanings: fallback.slice(0, 4) };

      let exerciseKind: "meanings" | "dictionary" = "meanings"; let selectedSenseKeys: string[] = []; let completed = false;
      const client = new LlmClient({ profile: currentProvider, model: currentSelected.modelId, maxToolRounds: 2 });
      for await (const event of client.stream({
        messages: [{ role: "user", content: JSON.stringify({ word: word.english, senses }) }],
        systemPrompt: "你负责配置英语词义默写练习。若单词主要是基础功能词、语法词，或脱离上下文难以用少数中文大义项合理默写（例如 and、am、over），选择 dictionary，让学习者直接阅读词典。其他词选择 meanings，并从给定列表挑选 1 到 4 个现代、通用、彼此有实质区别的大义项；优先覆盖不同常用词性，排除罕见、古旧、方言、极专业和仅限固定短语的义项。不得改写或新增释义。必须调用 configure_word_exercise。",
        maxTokens: 512, temperature: .1, isComplete: () => completed, incompletePrompt: "立即调用 configure_word_exercise。", maxIncompleteRetries: 1,
        tools: [{ name: "configure_word_exercise", description: "选择词义默写或直接阅读词典，并配置最多四个大义项", parameters: { type: "object", properties: { kind: { type: "string", enum: ["meanings", "dictionary"] }, senseKeys: { type: "array", maxItems: Math.min(4, senses.length), uniqueItems: true, items: { type: "string", enum: senses.map(sense => sense.key) } } }, required: ["kind", "senseKeys"], additionalProperties: false }, execute: args => { const kind = args.kind === "dictionary" ? "dictionary" : "meanings"; const keys = Array.isArray(args.senseKeys) ? args.senseKeys.map(String) : []; const valid = kind === "dictionary" ? keys.length === 0 : keys.length >= 1 && keys.length <= 4; if (valid) { exerciseKind = kind; selectedSenseKeys = keys; completed = true; } return { accepted: valid }; } }],
      })) { if (event.type === "done") { const usage = event.response.usage; setTokenUsage(value => value + (usage?.totalTokens ?? (usage?.inputTokens || 0) + (usage?.outputTokens || 0))); break; } }
      if (!completed) return { ...word, exerciseKind: "meanings" as const, meanings: fallback.slice(0, 4) };
      const saved = await vocabularyDrillApi.cacheWordQuiz({ dataset: word.quizDataset, sourceWordId: word.id, word: word.english, exerciseKind, senseKeys: selectedSenseKeys, generatorModel: currentSelected.modelId });
      return { ...word, exerciseKind: saved.quiz?.exerciseKind || exerciseKind, meanings: saved.quiz?.meanings.slice(0, 4) || [], meaningHints: saved.quiz?.hints.slice(0, 4) };
    } catch { return { ...word, exerciseKind: "meanings" as const, meanings: fallback.slice(0, 4) }; }
  }, []);
  const loadMode = useCallback(async (targetDataset: string, targetMode: Mode, reset = false, forceReorder = reset) => { const sequence = ++loadSequenceRef.current; loadingRef.current = true; pendingBucketRef.current = null; refillInFlightRef.current = false; awaitingExerciseRef.current = false; setLoading(true); setExercise(null); setPosition(0); setTotal(0); setBucketRemaining(0); setError(""); setGrade(null); setPhoneticRevealed(false); setForgotten(false); setWrongFlash(false); setAnswerCorrect(false); setAnswer(""); setMeaningAnswers([]); try {
    await flushStats();
    if (sequence !== loadSequenceRef.current) return;
    const key = `${PROGRESS_PREFIX}${targetDataset}:${targetMode}`; let progress: LocalProgress | null = null;
    if (!reset) { try { const stored = JSON.parse(localStorage.getItem(key) || "null"); if (Array.isArray(stored?.order) && stored.order.length && Number.isInteger(stored.index)) progress = stored; } catch { /* ignore corrupt local progress */ } }
    let orderGeneratedAt: string | undefined;
    let ids: number[]; if (targetDataset.startsWith("collection:")) {
      if (forceReorder) await vocabularyDrillApi.reorderCollection(targetDataset.slice(11));
      const data = await vocabularyDrillApi.userData();
      if (sequence !== loadSequenceRef.current) return;
      collectionsRef.current = data.collections; setCollections(data.collections);
      const collection = data.collections.find(item => targetDataset === `collection:${item.collectionId}`);
      if (!collection) throw new Error("collection_not_found");
      ids = collection.items.map(item => Number(item.sourceWordId)); orderGeneratedAt = collection.orderGeneratedAt;
    } else { ids = await vocabularyDrillApi.wordIds(targetDataset, targetMode); }
    if (!ids.length) throw new Error("empty_dataset");
    const savedProgress = !reset && progress && (targetDataset.startsWith("collection:") ? progress.orderGeneratedAt === orderGeneratedAt : isSameCatalog(progress.order, ids)) ? progress : null;
    const currentItemIndex = savedProgress && targetDataset.startsWith("collection:") ? ids.indexOf(savedProgress.order[savedProgress.index]) : -1;
    const savedIndex = savedProgress ? Math.min(Math.max(currentItemIndex >= 0 ? currentItemIndex : savedProgress.index, 0), ids.length - 1) : 0;
    progress = savedProgress
      ? { order: targetDataset.startsWith("collection:") ? ids : isCatalogOrder(savedProgress.order, ids) ? [...ids.slice(0, savedIndex), ...shuffled(ids.slice(savedIndex))] : savedProgress.order, index: savedIndex }
      : { order: targetDataset.startsWith("collection:") ? ids : shuffled(ids), index: 0 };
    progress.orderGeneratedAt = orderGeneratedAt;
    persistProgress(targetDataset, targetMode, progress, reset);
    progressRef.current = progress; setPosition(progress.index + 1); setTotal(progress.order.length); const initialSize = targetMode === "word" ? WORD_INITIAL_BUCKET_SIZE : DEFAULT_BUCKET_SIZE; const fetched = await fetchWords(targetDataset, targetMode, progress.order.slice(progress.index, progress.index + initialSize)); if (!fetched.length) throw new Error("words_not_found"); if (sequence !== loadSequenceRef.current) return;
    if (targetMode === "word") { let shown = false; const queue = concurrentOrderedMap(fetched, WORD_WORKERS, enrichWord, ready => { if (sequence !== loadSequenceRef.current) return; bucketRef.current = ready; setBucketRemaining(ready.length); if (!shown) { shown = true; setExercise(ready[0]); setMeaningAnswers([""]); setLoading(false); loadingRef.current = false; } }); pendingBucketRef.current = queue.done; await queue.first; void queue.done.then(words => { if (sequence === loadSequenceRef.current) { bucketRef.current = words; pendingBucketRef.current = null; setBucketRemaining(words.length); } }); }
    else { bucketRef.current = fetched; setExercise(fetched[0] || null); setMeaningAnswers([""]); setBucketRemaining(fetched.length); }
  } catch { if (sequence === loadSequenceRef.current) { bucketRef.current = []; progressRef.current = null; setExercise(null); setError(copyLoadFailedRef.current); } } finally { if (sequence === loadSequenceRef.current) { loadingRef.current = false; setLoading(false); } } }, [enrichWord, fetchWords, flushStats, persistProgress]);
  const nextQuestion = useCallback(async () => {
    const progress = progressRef.current;
    if (!progress || loadingRef.current) return;
    const sequence = loadSequenceRef.current;
    if (pendingBucketRef.current) {
      loadingRef.current = true;
      setExercise(null);
      setLoading(true);
      try {
        const readyBucket = await pendingBucketRef.current;
        if (sequence !== loadSequenceRef.current) return;
        bucketRef.current = readyBucket;
        pendingBucketRef.current = null;
      } catch {
        if (sequence === loadSequenceRef.current) setError(copyLoadFailedRef.current);
        return;
      } finally {
        if (sequence === loadSequenceRef.current) {
          loadingRef.current = false;
          setLoading(false);
        }
      }
    }
    if (sequence !== loadSequenceRef.current) return;
    setGrade(null); setPhoneticRevealed(false); setForgotten(false); setWrongFlash(false); setAnswerCorrect(false); setAnswer(""); progress.index++;
    if (progress.index >= progress.order.length) { await loadMode(dataset, mode, true, false); return; }
    persistProgress(dataset, mode, progress); const remaining = bucketRef.current.slice(1); bucketRef.current = remaining; setBucketRemaining(remaining.length); setExercise(remaining[0] || null); setMeaningAnswers([""]); setPosition(progress.index + 1);
    const refillThreshold = mode === "word" ? WORD_REFILL_THRESHOLD : DEFAULT_REFILL_THRESHOLD; const refillTarget = mode === "word" ? WORD_BUCKET_SIZE : DEFAULT_BUCKET_SIZE;
    if (!remaining.length) {
      awaitingExerciseRef.current = true;
      loadingRef.current = true;
      setLoading(true);
    } else {
      awaitingExerciseRef.current = false;
    }
    if (remaining.length < refillThreshold && !refillInFlightRef.current) {
      refillInFlightRef.current = true;
      try {
        const start = progress.index + remaining.length;
        const ids = progress.order.slice(start, progress.index + refillTarget);
        const fetched = await fetchWords(dataset, mode, ids);
        if (sequence !== loadSequenceRef.current) return;
        if (mode === "word") {
          let appended = 0;
          const queue = concurrentOrderedMap(fetched, WORD_WORKERS, enrichWord, ready => {
            if (sequence !== loadSequenceRef.current) return;
            const additions = ready.slice(appended);
            appended = ready.length;
            bucketRef.current = [...bucketRef.current, ...additions];
            setBucketRemaining(bucketRef.current.length);
            if (awaitingExerciseRef.current && bucketRef.current.length) {
              awaitingExerciseRef.current = false;
              setExercise(bucketRef.current[0]);
              setMeaningAnswers([""]);
              setLoading(false);
              loadingRef.current = false;
            }
          });
          void queue.done.catch(() => {
            if (sequence === loadSequenceRef.current) setError(copyLoadFailedRef.current);
          }).finally(() => {
            if (sequence === loadSequenceRef.current) {
              refillInFlightRef.current = false;
              if (awaitingExerciseRef.current) {
                awaitingExerciseRef.current = false;
                if (bucketRef.current.length) {
                  setExercise(bucketRef.current[0]);
                  setMeaningAnswers([""]);
                }
                setLoading(false);
                loadingRef.current = false;
              }
            }
          });
        } else {
          bucketRef.current = [...bucketRef.current, ...fetched];
          setBucketRemaining(bucketRef.current.length);
          refillInFlightRef.current = false;
          if (awaitingExerciseRef.current) {
            awaitingExerciseRef.current = false;
            setExercise(bucketRef.current[0] || null);
            setLoading(false);
            loadingRef.current = false;
          }
        }
      } catch {
        if (sequence === loadSequenceRef.current) {
          refillInFlightRef.current = false;
          awaitingExerciseRef.current = false;
          setError(copyLoadFailedRef.current);
          setLoading(false);
          loadingRef.current = false;
        }
      }
    }
  }, [dataset, enrichWord, fetchWords, loadMode, mode, persistProgress]);
  const loadSelectedPractice = useEffectEvent((targetDataset: string, targetMode: Mode) => {
    void loadMode(targetDataset, targetMode);
  });
  useEffect(() => {
    if (!hashReady) return;
    // An autosave can refresh the session while the learner is answering.
    const timer = window.setTimeout(() => loadSelectedPractice(dataset, mode), 0);
    return () => window.clearTimeout(timer);
  }, [dataset, hashReady, mode]);
  useEffect(() => { if (mode === "phonetic" && exercise && autoSpeak) speak(exercise.english); }, [autoSpeak, exercise, mode, speak]);
  useEffect(() => {
    if (!exercise || loading || readyToAdvance || anyDialogOpen) return;
    const frame = window.requestAnimationFrame(() => answerInputRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [anyDialogOpen, exercise, forgotten, loading, mode, readyToAdvance, wrongFlash]);

  const previousQuestion = useCallback(async () => { const progress = progressRef.current; if (!progress || progress.index <= 0 || loadingRef.current) return; progress.index--; persistProgress(dataset, mode, progress); await loadMode(dataset, mode); }, [dataset, loadMode, mode, persistProgress]);
  const revealPronunciation = useCallback(() => {
    if (mode !== "meaning" || !exercise || loading) return;
    setPhoneticRevealed(true);
    speak(exercise.english, true);
  }, [exercise, loading, mode, speak]);

  const saveToDefault = useCallback(async (word: Exercise, practiceDataset: string) => {
    const findDefault = (items: VocabularyCollection[]) => items.find(item => item.name.toLowerCase() === "default");
    let target = findDefault(collectionsRef.current);
    if (!target) {
      target = findDefault((await vocabularyDrillApi.userData()).collections);
      if (!target) {
        try {
          target = (await vocabularyDrillApi.createCollection("default")).collection;
        } catch (error) {
          if (!(error instanceof ApiError) || error.code !== "collection_exists") throw error;
          target = findDefault((await vocabularyDrillApi.userData()).collections);
          if (!target) throw error;
        }
      }
      const collection = target;
      setCollections(current => current.some(item => item.collectionId === collection.collectionId) ? current : [...current, collection]);
    }

    const sourceDataset = word.sourceDataset || practiceDataset;
    // Custom word IDs are allocated per collection. A copy needs a new ID in the destination.
    const copyCustomWord = sourceDataset === "custom" && practiceDataset !== `collection:${target.collectionId}`;
    if (copyCustomWord && target.items.some(item => item.dataset === "custom" && normalize(item.word) === normalize(word.english))) return;

    const { saved, item } = await vocabularyDrillApi.addItem({
      collectionId: target.collectionId,
      dataset: sourceDataset,
      sourceWordId: copyCustomWord ? undefined : word.id,
      word: word.english,
      phonetic: word.phonetic,
      phonetics: word.phonetics,
      meanings: word.meanings?.length ? word.meanings : [{ text: word.chinese, partOfSpeech: "other" }],
      example: word.examples?.[0]?.en || "",
    });
    if (!saved || !item) throw new Error("Word was not saved");
    const targetId = target.collectionId;
    setCollections(current => current.map(collection => {
      if (collection.collectionId !== targetId || collection.items.some(existing => existing.dataset === item.dataset && existing.sourceWordId === item.sourceWordId)) return collection;
      return { ...collection, items: [...collection.items, item] };
    }));
  }, []);

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if (!event.ctrlKey || event.altKey || event.metaKey || event.repeat || isImeEvent(event) || anyDialogOpen) return;
      const key = event.key.toLocaleLowerCase();
      if (event.shiftKey) {
        if (key === "l" && exercise) {
          event.preventDefault();
          setDictionaryOpen(true);
        }
        return;
      }
      if (key === "m") {
        if (!exercise || status !== "authenticated" || user?.status !== 1) return;
        event.preventDefault();
        void saveToDefault(exercise, dataset).then(
          () => globalToast.success(copy.savedToDefault),
          () => globalToast.error(copy.saveToDefaultFailed),
        );
        return;
      }
      if (key !== "f" && key !== "j" && key !== "p") return;
      if (key === "p" && (mode !== "meaning" || !exercise || loading)) return;
      event.preventDefault();
      if (key === "f" && position > 1 && !loading) void previousQuestion();
      if (key === "j" && position <= total && total > 0 && !loading) void nextQuestion();
      if (key === "p") revealPronunciation();
    };
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, [anyDialogOpen, copy.savedToDefault, copy.saveToDefaultFailed, dataset, exercise, loading, mode, nextQuestion, position, previousQuestion, revealPronunciation, saveToDefault, status, total, user?.status]);
  useEffect(() => {
    const handlePracticeKeyboard = (event: KeyboardEvent) => {
      if (!exercise || loading || anyDialogOpen || event.ctrlKey || event.altKey || event.metaKey || isImeEvent(event)) return;
      const target = event.target;
      const isEditable = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || (target instanceof HTMLElement && target.isContentEditable);
      if (isEditable) return;
      if (readyToAdvance) {
        if (event.key === "Enter" && !event.repeat) {
          event.preventDefault();
          void nextQuestion();
        }
        return;
      }
      if (mode === "word") return;
      if (event.key === ";") {
        event.preventDefault();
        void forgetAnswer();
        return;
      }
      if (event.key === "Enter") {
        event.preventDefault();
        void checkAnswer();
        return;
      }
      if (event.key === "Backspace") {
        event.preventDefault();
        setAnswer(value => (mode === "meaning" ? lettersOnly(value) : value).slice(0, -1));
        answerInputRef.current?.focus();
        return;
      }
      if (mode === "meaning") {
        if (/^[a-zA-Z]$/.test(event.key)) {
          event.preventDefault();
          const maxLength = lettersOnly(exercise.english).length;
          setAnswer(value => lettersOnly(value + event.key).slice(0, maxLength));
          answerInputRef.current?.focus();
        }
      } else if (/^[a-zA-Z -]$/.test(event.key)) {
        event.preventDefault();
        setAnswer(value => wordInputOnly(value + event.key));
        answerInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", handlePracticeKeyboard);
    return () => window.removeEventListener("keydown", handlePracticeKeyboard);
  });

  function queueCollectionStat(kind: "appearances" | "correct" | "wrong") {
    if (!exercise || !dataset.startsWith("collection:") || !user?.userId) return;
    const collectionId = dataset.slice(11); const sourceDataset = exercise.sourceDataset || "custom"; const storageKey = `${STAT_DELTAS_PREFIX}${user.userId}`;
    let deltas: StatDelta[] = []; try { const parsed = JSON.parse(localStorage.getItem(storageKey) || "[]"); if (Array.isArray(parsed)) deltas = parsed; } catch { /* replace corrupt pending stats */ }
    const existing = deltas.find(item => item.collectionId === collectionId && item.dataset === sourceDataset && item.sourceWordId === exercise.id);
    if (existing) existing[kind]++; else deltas.push({ collectionId, dataset: sourceDataset, sourceWordId: exercise.id, appearances: kind === "appearances" ? 1 : 0, correct: kind === "correct" ? 1 : 0, wrong: kind === "wrong" ? 1 : 0 });
    if (kind !== "appearances") {
      const delta = deltas.find(item => item.collectionId === collectionId && item.dataset === sourceDataset && item.sourceWordId === exercise.id)!;
      delta.lastReviewedAt = new Date().toISOString();
      delta.reviews = [...(delta.reviews || []), { id: crypto.randomUUID(), reviewedAt: delta.lastReviewedAt, rating: kind === "wrong" ? "again" : phoneticRevealed ? "hard" : "good" }];
    }
    localStorage.setItem(storageKey, JSON.stringify(deltas));
    setCollections(current => current.map(collection => collection.collectionId !== collectionId ? collection : { ...collection, items: collection.items.map(item => item.dataset !== sourceDataset || Number(item.sourceWordId) !== exercise.id ? item : { ...item, appearanceCount: (item.appearanceCount || 0) + (kind === "appearances" ? 1 : 0), correctCount: (item.correctCount || 0) + (kind === "correct" ? 1 : 0), wrongCount: (item.wrongCount || 0) + (kind === "wrong" ? 1 : 0) }) }));
  }
  function recordWrong() { if (outcomeRecordedRef.current) return; outcomeRecordedRef.current = true; queueCollectionStat("wrong"); }
  function recordCorrect() { if (outcomeRecordedRef.current) return; outcomeRecordedRef.current = true; queueCollectionStat("correct"); }
  useEffect(() => {
    if (!exercise || loading || !dataset.startsWith("collection:")) return;
    const questionKey = `${loadSequenceRef.current}:${dataset}:${mode}:${position}:${exercise.sourceDataset || "custom"}:${exercise.id}`;
    if (shownQuestionRef.current === questionKey) return;
    shownQuestionRef.current = questionKey; outcomeRecordedRef.current = false; queueCollectionStat("appearances");
  });

  async function findWord() {
    const query = searchWord.trim().toLocaleLowerCase(); if (!query) return;
    const requestId = ++searchRequestRef.current;
    setSearchOpen(true); setSearchBusy(true); setSearchResults([]);
    try {
      if (dataset.startsWith("collection:")) {
        const items = collectionsRef.current.find(item => item.collectionId === dataset.slice(11))?.items || [];
        const matches = items.filter(item => item.word.toLocaleLowerCase().includes(query)).slice(0, 20);
        if (requestId !== searchRequestRef.current) return;
        setSearchResults(matches.map(item => ({ id: Number(item.sourceWordId), english: item.word, phonetic: item.phonetic, chinese: item.meanings.map(meaning => meaning.text).join("；"), meanings: item.meanings, hintIndexes: [], duplicateCount: 1 })));
      } else {
        const matches = await vocabularyDrillApi.searchWords(dataset, mode, query);
        if (requestId !== searchRequestRef.current) return;
        const words = await fetchWords(dataset, mode, matches.map(item => item.id));
        if (requestId !== searchRequestRef.current) return;
        setSearchResults(words);
      }
    } catch { if (requestId === searchRequestRef.current) setSearchResults([]); } finally { if (requestId === searchRequestRef.current) setSearchBusy(false); }
  }

  async function checkAnswer() {
    if (loadingRef.current) return;
    if (readyToAdvance) { await nextQuestion(); return; }
    if (!exercise) return;
    if (mode === "word" && exercise.exerciseKind === "dictionary") { await nextQuestion(); return; }
    const expectedMeanings = exerciseMeanings(exercise);
    const submittedMeanings = expectedMeanings.map((_meaning, index) => meaningAnswers[index]?.trim() || "");
    if (mode === "word" ? submittedMeanings.some(value => !value) : !answer.trim()) return;
    if (mode !== "word") { const isCorrect = mode === "meaning" ? lettersOnly(answer) === lettersOnly(exercise.english) : normalize(answer) === normalize(exercise.english); if (isCorrect) { recordCorrect(); if (mode === "meaning" && speakAfterCorrect) speak(exercise.english); if (pauseAfterCorrect) setAnswerCorrect(true); else await nextQuestion(); } else { recordWrong(); setWrongFlash(false); window.requestAnimationFrame(() => { setWrongFlash(true); window.setTimeout(() => setWrongFlash(false), 650); }); } return; }
    if (!selected || !provider) { setError(copy.llmNeeded); return; }
    const sequence = loadSequenceRef.current;
    loadingRef.current = true;
    setLoading(true); setError(""); setGrade(null); let result: Grade | null = null;
    try {
      const client = new LlmClient({ profile: provider, model: selected.modelId, maxToolRounds: 3 });
      for await (const event of client.stream({
        messages: [{ role: "user", content: JSON.stringify({ englishWord: exercise.english, dictionaryMeanings: expectedMeanings, learnerMeanings: submittedMeanings }) }],
        systemPrompt: "你负责批改高考英语多义项默写。dictionaryMeanings 与 learnerMeanings 按下标一一对应；必须逐项判断学习者写出的中文是否表达了对应词典义项的实质含义，允许自然的近义说法，但不能用另一个义项顶替。只有全部义项正确时 is_correct 才为 true；否则用简体中文简短指出错误的编号。必须且只能调用一次 grade_meaning。",
        maxTokens: 512, temperature: .1, isComplete: () => result !== null, incompletePrompt: "请立即调用 grade_meaning 完成批改。", maxIncompleteRetries: 2,
        tools: [{ name: "grade_meaning", description: "提交词义批改结果。", parameters: { type: "object", properties: { is_correct: { type: "boolean" }, feedback: { type: "string" } }, required: ["is_correct", "feedback"], additionalProperties: false }, execute: (args) => { result = { isCorrect: Boolean(args.is_correct), feedback: String(args.feedback || "") }; return { accepted: true }; } }],
      })) { if (event.type === "done") { const usage = event.response.usage; setTokenUsage(value => value + (usage?.totalTokens ?? (usage?.inputTokens || 0) + (usage?.outputTokens || 0))); break; } }
      if (sequence !== loadSequenceRef.current) return;
      if (!result) throw new Error("Incomplete grading workflow");
      const completed = result as Grade;
      if (completed.isCorrect) { recordCorrect(); loadingRef.current = false; setLoading(false); if (pauseAfterCorrect) setAnswerCorrect(true); else await nextQuestion(); } else { recordWrong(); setGrade(completed); setWrongFlash(false); window.requestAnimationFrame(() => { setWrongFlash(true); window.setTimeout(() => setWrongFlash(false), 650); }); }
    } catch { if (sequence === loadSequenceRef.current) setError(copy.gradeFailed); } finally { if (sequence === loadSequenceRef.current) { loadingRef.current = false; setLoading(false); } }
  }

  async function saveFavorite() {
    if (!exercise || !collectionId) return;
    const targetCollectionId = collectionId;
    const sourceDataset = exercise.sourceDataset || dataset;
    const copyCustomWord = sourceDataset === "custom" && dataset !== `collection:${targetCollectionId}`;
    const targetCollection = collectionsRef.current.find(item => item.collectionId === targetCollectionId);
    setFavoriteOpen(false);
    if (copyCustomWord && targetCollection?.items.some(item => item.dataset === "custom" && normalize(item.word) === normalize(exercise.english))) {
      globalToast.success(copy.saved);
      return;
    }
    try {
      const { saved, item } = await vocabularyDrillApi.addItem({
        collectionId: targetCollectionId,
        dataset: sourceDataset,
        sourceWordId: copyCustomWord ? undefined : exercise.id,
        word: exercise.english,
        phonetic: exercise.phonetic,
        phonetics: exercise.phonetics,
        meanings: exercise.meanings?.length ? exercise.meanings : [{ text: exercise.chinese, partOfSpeech: "other" }],
        example: exercise.examples?.[0]?.en || "",
      });
      if (!saved || !item) throw new Error("Word was not saved");
      setCollections(current => current.map(collection => {
        if (collection.collectionId !== targetCollectionId || collection.items.some(existing => existing.dataset === item.dataset && existing.sourceWordId === item.sourceWordId)) return collection;
        return { ...collection, items: [...collection.items, item] };
      }));
      globalToast.success(copy.saved);
    } catch { globalToast.error(copy.saveToDefaultFailed); }
  }

  async function forgetAnswer() {
    if (!exercise || loading || forgotten || answerCorrect || (mode === "word" && exercise.exerciseKind === "dictionary")) return;
    recordWrong(); setForgotten(true); setGrade(null);
    if (mode === "word") setMeaningAnswers(exerciseMeanings(exercise).map(meaning => meaning.text));
    else setAnswer("");
    if (mode === "meaning" && speakAfterCorrect) speak(exercise.english);
    if (status !== "authenticated" || user?.status !== 1) return;
    try {
      await saveToDefault(exercise, dataset);
      globalToast.success(copy.answerSavedToDefault);
    } catch { globalToast.error(copy.answerSaveFailed); }
  }

  async function deleteFromCollection() {
    if (!exercise || !dataset.startsWith("collection:") || deleting || transferring) return; const collection = collectionsRef.current.find(item => dataset === `collection:${item.collectionId}`); if (!collection) return; setDeleting(true);
    try {
      await flushStats();
      await vocabularyDrillApi.deleteItem(collection.collectionId, exercise.id, exercise.sourceDataset);
      const currentCollections = collectionsRef.current;
      const liveCollection = currentCollections.find(item => item.collectionId === collection.collectionId);
      const remainingItems = (liveCollection?.items || []).filter(word => Number(word.sourceWordId) !== exercise.id || (exercise.sourceDataset && word.dataset !== exercise.sourceDataset));
      const updatedCollections = currentCollections.map(item => item.collectionId === collection.collectionId ? { ...item, items: remainingItems } : item); collectionsRef.current = updatedCollections; setCollections(updatedCollections); globalToast.success(copy.removedFromCollection);
      if (!remainingItems.length) { setDataset("ncee"); return; }
      const progress = progressRef.current;
      if (progress) {
        const remainingIds = remainingItems.map(item => Number(item.sourceWordId)); const available = new Set(remainingIds); const seen = new Set<number>();
        const afterCurrent = [...progress.order.slice(progress.index + 1), ...progress.order.slice(0, progress.index)].filter(id => available.has(id) && !seen.has(id) && Boolean(seen.add(id)));
        progress.order = [...afterCurrent, ...remainingIds.filter(id => !seen.has(id) && Boolean(seen.add(id)))]; progress.index = 0;
        persistProgress(dataset, mode, progress);
      }
      await loadMode(dataset, mode);
    }
    catch { globalToast.error(copy.removeFailed); } finally { setDeleting(false); }
  }

  async function deleteSelectedCollection() {
    if (!selectedCollection || deletingCollection) return;
    setDeletingCollection(true);
    try {
      await flushStats().catch(() => undefined);
      await Promise.allSettled(modes.map(practiceMode => progressUploadsRef.current.get(`${user?.userId}:collection:${selectedCollection.collectionId}:${practiceMode}`)));
      await vocabularyDrillApi.deleteCollection(selectedCollection.collectionId);
      const nextCollections = collectionsRef.current.filter(item => item.collectionId !== selectedCollection.collectionId);
      collectionsRef.current = nextCollections;
      setCollections(nextCollections);
      setCollectionId(current => current === selectedCollection.collectionId ? (nextCollections[0]?.collectionId || "") : current);
      setDataset("ncee"); setCollectionDeleteOpen(false);
      for (const practiceMode of modes) localStorage.removeItem(`${PROGRESS_PREFIX}collection:${selectedCollection.collectionId}:${practiceMode}`);
      globalToast.success(copy.collectionDeleted);
    } catch { globalToast.error(copy.collectionDeleteFailed); }
    finally { setDeletingCollection(false); }
  }

  async function transferCollectionItem() {
    if (!exercise || !dataset.startsWith("collection:") || transferring) return;
    const sourceCollection = collections.find(item => dataset === `collection:${item.collectionId}`); if (!sourceCollection) return;
    setTransferring(true);
    try {
      await flushStats();
      const result = await vocabularyDrillApi.transferItem({ collectionId: sourceCollection.collectionId, dataset: exercise.sourceDataset || "custom", sourceWordId: exercise.id });
      const data = await vocabularyDrillApi.userData();
      const normalized = data.collections.map(collection => ({ ...collection, items: collection.items.map(item => ({ ...item, sourceWordId: Number(item.sourceWordId), meanings: normalizeMeanings(item.meanings) })) }));
      collectionsRef.current = normalized; setCollections(normalized);
      const remaining = normalized.find(item => item.collectionId === sourceCollection.collectionId)?.items || [];
      globalToast.success(result.restored ? copy.restoredToOriginal : copy.movedToTransferred);
      if (!remaining.length) setDataset(`collection:${result.destinationCollectionId}`); else await loadMode(dataset, mode);
    } catch { globalToast.error(copy.transferFailed); }
    finally { setTransferring(false); }
  }

  useEffect(() => {
    const handleDeleteShortcut = (event: KeyboardEvent) => {
      if (event.key.toLocaleLowerCase() !== "d" || !event.ctrlKey || event.altKey || event.metaKey || event.shiftKey || event.repeat || isImeEvent(event)) return;
      if (!dataset.startsWith("collection:") || !exercise || loading || deleting || transferring || anyDialogOpen) return;
      event.preventDefault();
      void deleteFromCollection();
    };
    window.addEventListener("keydown", handleDeleteShortcut);
    return () => window.removeEventListener("keydown", handleDeleteShortcut);
  });
  useEffect(() => {
    const handleTransferShortcut = (event: KeyboardEvent) => {
      if (event.key.toLocaleLowerCase() !== "i" || !event.ctrlKey || event.altKey || event.metaKey || event.shiftKey || event.repeat || isImeEvent(event)) return;
      if (!dataset.startsWith("collection:") || !exercise || loading || deleting || transferring || anyDialogOpen) return;
      event.preventDefault();
      void transferCollectionItem();
    };
    window.addEventListener("keydown", handleTransferShortcut);
    return () => window.removeEventListener("keydown", handleTransferShortcut);
  });

  async function uploadProgress() {
    const progress = progressRef.current;
    if (!progress || !user?.userId) return;
    setSyncBusy(true); setSyncError("");
    try { await queueProgressUpload(user.userId, dataset, mode, progress); setSyncOpen(false); globalToast.success(copy.cloudSaved); }
    catch { setSyncError(copy.syncFailed); } finally { setSyncBusy(false); }
  }

  async function downloadProgress() {
    const account = user?.userId;
    if (!account) return;
    setSyncBusy(true); setSyncError("");
    try {
      await progressUploadsRef.current.get(`${account}:${dataset}:${mode}`)?.catch(() => undefined);
      if (authSession.getSnapshot().user?.userId !== account) return;
      const data = await vocabularyDrillApi.userData(); const progress = data.progress.find(item => item.dataset === dataset && item.mode === mode); if (!progress) { setSyncError(copy.noCloudProgress); return; }
      localStorage.setItem(`${PROGRESS_PREFIX}${dataset}:${mode}`, JSON.stringify({ order: progress.order, index: progress.index, orderGeneratedAt: progress.orderGeneratedAt })); setSyncOpen(false); await loadMode(dataset, mode); globalToast.success(copy.cloudProgressDownloaded);
    } catch { setSyncError(copy.syncFailed); } finally { setSyncBusy(false); }
  }

  return <div className="page-below-navbar flex flex-col"><Box component="main" sx={{ flex: 1, px: { xs: 2, md: 3 }, py: 5 }}><Box sx={{ maxWidth: 780, mx: "auto" }}>
    <BackToEnglishLearner sx={{ mb: 2 }} />
    <Card variant="outlined" sx={{ borderRadius: 3, overflow: mode === "meaning" ? "visible" : "hidden" }}><CardContent><Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "minmax(0,1fr) auto" }, gap: 1.25, alignItems: "center" }}><Autocomplete size="small" options={datasets} value={datasets.find((item) => item.id === dataset) || builtInDatasets[0]} disableClearable getOptionLabel={(item) => item.name} onChange={(_event, value) => setDataset(value.id)} renderInput={(params) => <TextField {...params} label={copy.dataset} slotProps={{ ...params.slotProps, htmlInput: { ...params.slotProps.htmlInput, readOnly: true, sx: { userSelect: "none", cursor: "pointer" } } }} />} /><Stack direction="row" spacing={.5} sx={{ justifyContent: { xs: "flex-start", md: "flex-end" } }}><Tooltip title={copy.addCustomWord}><span><IconButton size="small" aria-label={copy.addCustomWord} disabled={status !== "authenticated" || user?.status !== 1} onClick={() => setCustomWordOpen(true)}><AddRoundedIcon fontSize="small" /></IconButton></span></Tooltip><Tooltip title={copy.createCollection}><span><IconButton size="small" aria-label={copy.createCollection} disabled={status !== "authenticated" || user?.status !== 1} onClick={() => { setResumeFavoriteAfterCollectionCreate(false); setCollectionDialogOpen(true); }}><CreateNewFolderRoundedIcon fontSize="small" /></IconButton></span></Tooltip>{selectedCollection && <Tooltip title={copy.deleteCurrentCollection}><IconButton size="small" color="error" aria-label={copy.deleteCurrentCollection} onClick={() => setCollectionDeleteOpen(true)}><DeleteForeverRoundedIcon fontSize="small" /></IconButton></Tooltip>}</Stack></Box></CardContent><Tabs value={mode} onChange={(_event, value: Mode) => { if (value === "phonetic") choosePhoneticTabGlyph(); setMode(value); window.location.hash = value; }} variant="fullWidth"><Tab value="phonetic" aria-label={copy.phonetic} label={<Tooltip title={copy.phonetic}><Box><ModeLabel from={phoneticTabGlyph} to="A" /></Box></Tooltip>} /><Tab value="meaning" aria-label={copy.meaning} label={<Tooltip title={copy.meaning}><Box><ModeLabel from="文" to="A" /></Box></Tooltip>} /><Tab value="word" aria-label={copy.word} label={<Tooltip title={copy.word}><Box><ModeLabel from="A" to="文" /></Box></Tooltip>} /></Tabs><CardContent><Stack spacing={2.25}>
      <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}><Box sx={{ flex: 1 }}><Typography variant="caption" color="text.secondary">{copy.progress}：{position} / {total || "…"}</Typography><LinearProgress variant={total ? "determinate" : "indeterminate"} value={total ? position / total * 100 : undefined} sx={{ mt: .5 }} /><Stack direction="row" spacing={1.5} sx={{ mt: .5 }}><Typography variant="caption" color="text.secondary">{copy.bucket}: {bucketRemaining} / {bucketCapacity} · {copy.refillThreshold}: {refillThreshold}</Typography>{mode === "word" && <Typography variant="caption" color="text.secondary">{copy.tokens}: {tokenUsage}</Typography>}</Stack></Box><Stack direction="row" spacing={.5}><Tooltip title={copy.sync}><span><IconButton size="small" aria-label={copy.sync} disabled={status !== "authenticated" || user?.status !== 1} onClick={() => { setSyncError(""); setSyncOpen(true); }}><CloudSyncRoundedIcon fontSize="small" /></IconButton></span></Tooltip><Tooltip title={copy.reset}><IconButton size="small" aria-label={copy.reset} disabled={loading} onClick={() => void loadMode(dataset, mode, true)}><RestartAltRoundedIcon fontSize="small" /></IconButton></Tooltip></Stack></Stack>
      <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}><Tooltip title={copy.previousWithShortcut} arrow><span><IconButton aria-label={copy.previous} disabled={loading || position <= 1} onClick={() => void previousQuestion()}><ChevronLeftRoundedIcon /></IconButton></span></Tooltip><TextField fullWidth size="small" label={copy.findWord} value={searchWord} onChange={event => setSearchWord(event.target.value)} onKeyDown={event => { if (isImeEvent(event)) return; if (event.key === "Enter") { event.preventDefault(); void findWord(); } }} slotProps={{ input: { endAdornment: <Tooltip title={copy.searchWithShortcut}><IconButton edge="end" onClick={() => void findWord()}><SearchRoundedIcon /></IconButton></Tooltip> } }} /><Tooltip title={copy.nextWithShortcut} arrow><span><IconButton aria-label={copy.next} disabled={loading || total === 0 || position > total} onClick={() => void nextQuestion()}><NavigateNextRoundedIcon /></IconButton></span></Tooltip></Stack>
      {mode === "word" && models.length > 0 && <Autocomplete size="small" options={models} value={selected} disableClearable getOptionLabel={(item) => item.name || item.modelId} isOptionEqualToValue={(a, b) => a.id === b.id} onChange={(_e, value) => setModelId(value.id)} renderInput={(params) => <TextField {...params} label={copy.model} slotProps={{ ...params.slotProps, htmlInput: { ...params.slotProps.htmlInput, readOnly: true, sx: { userSelect: "none", cursor: "pointer" } } }} />} />}
      {mode === "word" && exercise?.exerciseKind !== "dictionary" && (!selected || !provider) && <Alert severity="info" action={<Button component={Link} href={settingsUrl}>{copy.settings}</Button>}>{copy.llmNeeded}</Alert>}
      {error && <Alert severity="error">{error}</Alert>}
      {loading && !exercise ? <Box sx={{ display: "grid", placeItems: "center", py: 7 }}><CircularProgress /></Box> : exercise && <>
        <Box sx={{ display: "grid", placeItems: "center", textAlign: "center", pt: 5.25, pb: .5, position: "relative" }}><Stack direction="row" spacing={.5} sx={{ position: "absolute", left: 0, top: 0, alignItems: "center" }}><Tooltip title={copy.lookupWithShortcut}><IconButton size="small" color="primary" aria-label={copy.openDictionary} onClick={() => setDictionaryOpen(true)} sx={{ width: 36, height: 36, border: 1, borderColor: "divider", borderRadius: 1.5, bgcolor: "action.hover" }}><MenuBookRoundedIcon fontSize="small" /></IconButton></Tooltip>{mode === "phonetic" && <AutoSpeakButton copy={copy} active={autoSpeak} onClick={() => { const checked = !autoSpeak; setAutoSpeak(checked); localStorage.setItem(AUTO_SPEAK_KEY, String(checked)); }} />}{mode === "meaning" && <FirstLetterHintButton copy={copy} active={firstLetterHint} onClick={() => { const checked = !firstLetterHint; firstLetterHintRef.current = checked; setFirstLetterHint(checked); localStorage.setItem(FIRST_LETTER_HINT_KEY, String(checked)); bucketRef.current = bucketRef.current.map(item => ({ ...item, hintIndexes: randomHintIndexes(item.english, checked) })); setExercise(current => { if (!current) return current; const updated = bucketRef.current.find(item => item.id === current.id && item.sourceDataset === current.sourceDataset); return updated || { ...current, hintIndexes: randomHintIndexes(current.english, checked) }; }); }} />}{mode === "meaning" && <SpeakAfterCorrectButton copy={copy} active={speakAfterCorrect} onClick={() => { const checked = !speakAfterCorrect; setSpeakAfterCorrect(checked); localStorage.setItem(SPEAK_AFTER_CORRECT_KEY, String(checked)); }} />}<PauseAfterCorrectButton copy={copy} active={pauseAfterCorrect} onClick={() => { const checked = !pauseAfterCorrect; setPauseAfterCorrect(checked); localStorage.setItem(PAUSE_AFTER_CORRECT_KEY, String(checked)); }} /></Stack><Stack direction="row" sx={{ position: "absolute", right: 0, top: 0 }}>{dataset.startsWith("collection:") && <><IconButton size="small" color="primary" title={`${collections.find(item => dataset === `collection:${item.collectionId}`)?.name.toLocaleLowerCase() === "transferred" ? copy.restoreToOriginalCollection : copy.moveToTransferred} (Ctrl + I)`} disabled={transferring || deleting} onClick={() => void transferCollectionItem()}>{transferring ? <CircularProgress size={18} /> : <DriveFileMoveRoundedIcon fontSize="small" />}</IconButton><IconButton size="small" color="error" title={copy.removeFromCollectionWithShortcut} disabled={deleting || transferring} onClick={() => void deleteFromCollection()}>{deleting ? <CircularProgress size={18} /> : <DeleteOutlineRoundedIcon fontSize="small" />}</IconButton></>}<IconButton size="small" aria-label={copy.favorite} title={`${copy.favorite} · ${copy.favoriteToDefaultWithShortcut}`} disabled={status !== "authenticated" || user?.status !== 1} onClick={() => setFavoriteOpen(true)}><BookmarkAddRoundedIcon fontSize="small" /></IconButton></Stack>
          {mode === "phonetic" && <PronunciationCard exercise={exercise} listenLabel={copy.listen} onSpeak={() => speak(exercise.english, true)} />}
          {mode === "meaning" && <Stack spacing={1} sx={{ width: "100%", alignItems: "center" }}><MeaningDisplay exercise={exercise} label={copy.referenceMeanings} />{exercise.duplicateCount > 1 && <Chip size="small" variant="outlined" label={`${copy.ambiguous} (${exercise.duplicateCount})`} />}{phoneticRevealed && <PronunciationCard exercise={exercise} listenLabel={copy.listen} onSpeak={() => speak(exercise.english, true)} />}<Tooltip title={copy.showPronunciationWithShortcut}><Button size="small" variant="text" startIcon={<CampaignRoundedIcon />} onClick={revealPronunciation}>{copy.showPronunciation}</Button></Tooltip></Stack>}
          {mode === "word" && <Stack spacing={1} sx={{ alignItems: "center" }}><Typography variant="h3" color={wrongFlash ? "error" : "primary"} sx={{ fontWeight: 750, animation: wrongFlash ? "wrongPulse .22s ease-in-out 3" : "none", "@keyframes wrongPulse": { "0%,100%": { opacity: 1 }, "50%": { opacity: .2 } } }}>{exercise.english}</Typography><Stack direction="row" spacing={.5}>{[...new Set((exercise.meanings || []).map(meaning => meaning.partOfSpeech))].map(part => <Chip key={part} size="small" label={part} />)}</Stack></Stack>}
        </Box>
        {mode === "meaning" ? <Box sx={{ position: "sticky", bottom: { xs: 0, sm: 8 }, zIndex: 2, px: 1, py: .5, bgcolor: "background.paper", borderRadius: 2, boxShadow: "0 -4px 16px rgba(0,0,0,.08)" }}><Stack spacing={1}>{forgotRetypeActive && <RevealedWordBanner answerLabel={copy.answer} word={exercise.english} notice={copy.retypeNotice} />}<SpellingSlots inputRef={answerInputRef} word={exercise.english} hintIndexes={exercise.hintIndexes} value={answer} label={copy.answerWord} wrongFlash={wrongFlash} correct={answerCorrect} revealed={forgotten} onChange={setAnswer} onSubmit={() => void checkAnswer()} onForget={() => void forgetAnswer()} /></Stack></Box> : mode === "word" ? exercise.exerciseKind === "dictionary" ? <Box sx={{ width: "100%", maxHeight: "60dvh", overflowY: "auto", border: 1, borderColor: "divider", borderRadius: 2 }}><DictionaryLookup key={`inline:${exercise.english}`} initialWord={exercise.english} embedded /></Box> : <WordMeaningAnswers key={`${dataset}:${position}:${exercise.id}`} exercise={exercise} values={meaningAnswers} onChange={(index, value) => setMeaningAnswers(current => { const next = [...current]; next[index] = value; return next; })} onForget={() => void forgetAnswer()} onSubmit={() => void checkAnswer()} inputRef={answerInputRef} forgotten={forgotten} correct={answerCorrect} copy={copy} /> : <Stack spacing={1.25}>{forgotRetypeActive && <RevealedWordBanner answerLabel={copy.answer} word={exercise.english} notice={copy.retypeNotice} />}<TextField inputRef={answerInputRef} autoFocus label={copy.answerWord} placeholder={forgotRetypeActive ? exercise.english : undefined} value={answer} error={wrongFlash} slotProps={{ htmlInput: { readOnly: answerCorrect } }} onChange={(event) => { if (!answerCorrect) setAnswer(event.target.value); }} onKeyDown={(event) => { if (isImeEvent(event)) return; if (answerCorrect) { if (event.key === "Enter" && !event.repeat) { event.preventDefault(); void checkAnswer(); } return; } if (event.key === ";") { event.preventDefault(); void forgetAnswer(); } else if (event.key === "Enter") { event.preventDefault(); void checkAnswer(); } }} sx={answerCorrect ? { bgcolor: "rgba(46, 125, 50, .16)", borderRadius: 1, "& .MuiOutlinedInput-notchedOutline": { borderColor: "success.main" }, "& .MuiInputBase-input": { color: "success.main", fontWeight: 700 } } : forgotRetypeActive ? { bgcolor: "rgba(255, 193, 7, .1)", borderRadius: 1 } : undefined} /></Stack>}
        {mode === "phonetic" && (forgotten || answerCorrect) && Boolean(exercise.meanings?.length || exercise.chinese) && <MeaningDisplay exercise={exercise} label={copy.referenceMeanings} />}
        {(forgotten || answerCorrect) && Boolean(exercise.examples?.length) && <Box sx={{ p: 2, borderLeft: 3, borderColor: "primary.main", bgcolor: "action.hover", borderRadius: 1 }}><Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>{copy.dictionaryExamples}</Typography>{exercise.examples?.slice(0, 3).map((example, index) => <Box key={index} sx={{ mt: .75 }}><Typography variant="body2" sx={{ fontStyle: "italic" }}>{example.en}</Typography>{example.zh && <Typography variant="body2" color="text.secondary">{example.zh}</Typography>}</Box>)}</Box>}
        {!(mode === "word" && exercise.exerciseKind === "dictionary") && <Tooltip title={copy.forgotWithShortcut}><Box component="span" sx={{ display: "flex", width: "100%" }}><Button fullWidth size="large" variant="outlined" disabled={loading || forgotten || answerCorrect} onClick={() => void forgetAnswer()}>{copy.forgot}<Box component="kbd" sx={{ minWidth: 22, height: 22, ml: .75, px: .6, display: "inline-grid", placeItems: "center", border: "1px solid #808080", borderRadius: 1, bgcolor: "background.paper", color: "inherit", boxShadow: "0 2px 0 rgba(0,0,0,.35)", fontFamily: "monospace", fontSize: 13, lineHeight: 1 }}>;</Box></Button></Box></Tooltip>}
        {grade && !grade.isCorrect && !forgotten && !answerCorrect && <Alert severity="warning">{grade.feedback}</Alert>}
        {exercise.exerciseKind === "dictionary" && mode === "word" ? <Tooltip title={`${copy.next} (Ctrl + J)`}><Button fullWidth size="large" variant="contained" endIcon={<NavigateNextRoundedIcon />} onClick={() => void nextQuestion()}>{copy.next}</Button></Tooltip> : readyToAdvance ? <Tooltip title={`${copy.next} (Ctrl + J)`}><Button fullWidth size="large" variant="contained" color={answerCorrect ? "success" : "primary"} endIcon={<NavigateNextRoundedIcon />} onClick={() => void nextQuestion()}>{copy.next}</Button></Tooltip> : <Tooltip title={mode === "word" ? copy.check : `${copy.check} (Enter)`}><Box component="span" sx={{ display: "flex", justifyContent: "center" }}><Button size="large" variant="contained" disabled={loading || (mode === "word" ? exerciseMeanings(exercise).some((_meaning, index) => !meaningAnswers[index]?.trim()) || !selected || !provider : !answer.trim())} onClick={() => void checkAnswer()}>{loading ? copy.checking : copy.check}</Button></Box></Tooltip>}
      </>}
      <Typography component="a" href="https://github.com/Jimmy-xuzimo/gaokao-vocab" target="_blank" rel="noreferrer" variant="caption" color="text.secondary" sx={{ alignSelf: "center" }}>{copy.source}</Typography>
    </Stack></CardContent></Card>
    <VocabularyItemDialog open={customWordOpen} locale={locale} collections={collections} initialCollectionId={dataset.startsWith("collection:") ? dataset.slice(11) : collectionId} onClose={() => setCustomWordOpen(false)} onCollectionCreated={collection => { setCollections(current => [...current, collection]); setCollectionId(collection.collectionId); }} onSaved={(targetCollectionId, item) => { setCollections(current => current.map(collection => collection.collectionId === targetCollectionId ? { ...collection, items: [...collection.items, item] } : collection)); setCollectionId(targetCollectionId); globalToast.success(copy.customWordSaved); }} />
  </Box></Box><Footer />
  <Dialog open={dictionaryOpen} onClose={() => setDictionaryOpen(false)} fullWidth maxWidth="lg" slotProps={{ paper: { sx: { maxWidth: 1040, height: { xs: "92dvh", sm: "84dvh" }, borderRadius: { xs: 2, sm: 3 }, backgroundImage: "none", border: 1, borderColor: "divider", overflow: "hidden" } } }}>
    <DialogTitle sx={{ display: "flex", alignItems: "center", gap: 1.25, px: { xs: 2, sm: 3 }, py: 1.75, bgcolor: "background.paper" }}><MenuBookRoundedIcon color="primary" fontSize="small" /><Box sx={{ flex: 1, minWidth: 0, display: "flex", alignItems: "baseline", gap: 1 }}><Typography component="span" variant="subtitle1" sx={{ fontWeight: 750 }}>{copy.dictionary}</Typography>{exercise && <Typography component="span" variant="body2" color="text.secondary" noWrap>· {exercise.english}</Typography>}</Box><IconButton size="small" aria-label={copy.closeDictionary} onClick={() => setDictionaryOpen(false)}><CloseRoundedIcon fontSize="small" /></IconButton></DialogTitle>
    <DialogContent dividers sx={{ p: { xs: 2, sm: 3 }, bgcolor: "background.default" }}>{dictionaryOpen && exercise && <DictionaryLookup key={exercise.english} initialWord={exercise.english} embedded />}</DialogContent>
  </Dialog>
  <Dialog open={searchOpen} onClose={() => { searchRequestRef.current++; setSearchOpen(false); }} fullWidth maxWidth="sm"><DialogTitle>{copy.searchTitle(searchWord.trim())}</DialogTitle><DialogContent dividers>{searchBusy ? <Box sx={{ display: "grid", placeItems: "center", py: 4 }}><CircularProgress /></Box> : searchResults.length ? <Stack spacing={1.5}>{searchResults.map(item => <Box key={item.id} sx={{ py: 1, borderBottom: 1, borderColor: "divider" }}><Typography variant="h6" sx={{ fontWeight: 700 }}>{item.english}</Typography>{item.phonetic && <Typography color="primary" sx={{ fontFamily: "serif" }}>{item.phonetic}</Typography>}<Typography color="text.secondary">{item.chinese}</Typography></Box>)}</Stack> : <Typography color="text.secondary" sx={{ py: 3, textAlign: "center" }}>{copy.noMatchingWords}</Typography>}</DialogContent><DialogActions><Button onClick={() => { searchRequestRef.current++; setSearchOpen(false); }}>{copy.close}</Button></DialogActions></Dialog>
  <Dialog open={syncOpen} onClose={() => { if (!syncBusy) setSyncOpen(false); }} fullWidth maxWidth="xs">
    <DialogTitle>{copy.syncTitle}</DialogTitle>
    <DialogContent>
      <Stack spacing={2} sx={{ pt: 1 }}>
        <Box>
          <FormControlLabel
            label={copy.autoSaveProgress}
            control={<Switch checked={Boolean(user?.userId && autoSaveAccount === user.userId)} disabled={syncBusy} onChange={(_event, checked) => {
              const account = user?.userId;
              if (!account) return;
              localStorage.setItem(AUTO_SAVE_PROGRESS_PREFIX + account, String(checked));
              setAutoSaveAccount(checked ? account : null);
              autoSaveFailedRef.current = false;
            }} />}
          />
          <Typography variant="body2" color="text.secondary">{copy.autoSaveHint}</Typography>
        </Box>
        <Alert severity="info">{copy.syncHint}</Alert>
        {syncError && <Alert severity="error">{syncError}</Alert>}
        <Typography>{datasets.find(item => item.id === dataset)?.name} · {copy[mode]}</Typography>
      </Stack>
    </DialogContent>
    <DialogActions><Button disabled={syncBusy} startIcon={<CloudDownloadRoundedIcon />} onClick={() => void downloadProgress()}>{copy.downloadProgress}</Button><Button disabled={syncBusy || !exercise} variant="contained" startIcon={syncBusy ? <CircularProgress size={16} /> : <CloudUploadRoundedIcon />} onClick={() => void uploadProgress()}>{copy.uploadProgress}</Button></DialogActions>
  </Dialog>
  <Dialog open={favoriteOpen} onClose={() => setFavoriteOpen(false)} fullWidth maxWidth="xs"><DialogTitle>{copy.favorite}</DialogTitle><DialogContent><Stack spacing={2} sx={{ pt: 1 }}><Autocomplete options={[...collections, { collectionId: "__new__", name: copy.newCollection, items: [] }]} value={collections.find(item => item.collectionId === collectionId) || null} getOptionLabel={item => item.name} isOptionEqualToValue={(a, b) => a.collectionId === b.collectionId} onChange={(_e, value) => { if (value?.collectionId === "__new__") { setFavoriteOpen(false); setResumeFavoriteAfterCollectionCreate(true); setCollectionDialogOpen(true); } else setCollectionId(value?.collectionId || ""); }} renderInput={params => <TextField {...params} label={copy.chooseCollection} slotProps={{ ...params.slotProps, htmlInput: { ...params.slotProps.htmlInput, readOnly: true, sx: { userSelect: "none", cursor: "pointer" } } }} />} /></Stack></DialogContent><DialogActions><Button onClick={() => setFavoriteOpen(false)}>{copy.cancel}</Button><Button variant="contained" disabled={!collections.some(item => item.collectionId === collectionId)} onClick={() => void saveFavorite()}>{copy.favorite}</Button></DialogActions></Dialog>
  <CollectionDialog open={collectionDialogOpen} locale={locale} onClose={() => { setCollectionDialogOpen(false); setResumeFavoriteAfterCollectionCreate(false); }} onCreated={collection => { setCollections(current => [...current, collection]); setCollectionId(collection.collectionId); if (resumeFavoriteAfterCollectionCreate) setFavoriteOpen(true); }} />
  <Dialog open={collectionDeleteOpen} onClose={deletingCollection ? undefined : () => setCollectionDeleteOpen(false)} fullWidth maxWidth="xs"><DialogTitle>{copy.deleteCollection}</DialogTitle><DialogContent><Alert severity="warning">{copy.deleteCollectionConfirmation(selectedCollection?.name || "")}</Alert></DialogContent><DialogActions><Button disabled={deletingCollection} onClick={() => setCollectionDeleteOpen(false)}>{copy.cancel}</Button><Button color="error" variant="contained" disabled={deletingCollection || !selectedCollection} onClick={() => void deleteSelectedCollection()}>{deletingCollection ? <CircularProgress size={20} color="inherit" /> : copy.delete}</Button></DialogActions></Dialog></div>;
}

function SpellingSlots({ inputRef, word, hintIndexes, value, label, wrongFlash, correct, revealed, onChange, onSubmit, onForget }: { inputRef: RefObject<HTMLInputElement | null>; word: string; hintIndexes: number[]; value: string; label: string; wrongFlash: boolean; correct: boolean; revealed: boolean; onChange: (value: string) => void; onSubmit: () => void; onForget: () => void }) {
  const typedLetters = lettersOnly(value); const totalLetters = lettersOnly(word).length; const hinted = new Set(hintIndexes); const locked = correct; let letterIndex = 0;
  return <Stack spacing={1}><Typography variant="caption" color="text.secondary">{label}</Typography><Box sx={{ position: "relative", display: "flex", flexWrap: "wrap", justifyContent: "center", gap: ".08em", py: 1.5, cursor: locked ? "default" : "text", fontSize: 22 }}>
    {[...word].map((character, index) => { const isLetter = /[a-z]/i.test(character); if (!isLetter) return <Box component="span" aria-hidden key={index} sx={{ width: character === " " ? ".66em" : ".45em", overflow: "visible", whiteSpace: "pre", textAlign: "center", alignSelf: "end", color: correct ? "success.main" : character === " " ? "rgba(255,255,255,.45)" : "text.secondary", fontFamily: "monospace", fontSize: character === " " ? ".8em" : "1em", lineHeight: "36px" }}>{character === " " ? "␣" : character}</Box>; const currentLetter = letterIndex++; const isHinted = hinted.has(currentLetter); const isGuide = isHinted || revealed; const entered = typedLetters[currentLetter] || ""; const wrongLetter = isGuide && Boolean(entered) && entered !== character.toLocaleLowerCase(); const isCursor = !locked && currentLetter === typedLetters.length && typedLetters.length < totalLetters; const display = entered || (isGuide ? character : ""); return <Box key={index} sx={{ position: "relative", width: ".66em", height: 36, display: "grid", placeItems: "center", bgcolor: correct ? "rgba(46, 125, 50, .16)" : wrongLetter && revealed ? "rgba(211, 47, 47, .12)" : revealed && !entered ? "rgba(255, 193, 7, .16)" : "transparent", borderBottom: 2, borderColor: correct ? "success.main" : wrongFlash || wrongLetter ? "error.main" : revealed ? (entered ? "primary.main" : "warning.main") : isHinted ? "primary.main" : "divider", color: correct ? "success.main" : wrongFlash || wrongLetter ? "error.main" : revealed ? "text.primary" : isHinted ? "primary.main" : "text.primary", opacity: isGuide && !entered && !wrongFlash && !correct ? .45 : 1, animation: wrongFlash ? "wrongPulse .22s ease-in-out 3" : "none", "&::after": isCursor ? { content: "\"\"", position: "absolute", left: 0, right: 0, bottom: -2, height: 2, bgcolor: "primary.main", animation: "cursorBlink 1s steps(1,end) infinite" } : undefined, "@keyframes cursorBlink": { "0%,45%": { opacity: 1 }, "46%,100%": { opacity: 0 } }, "@keyframes wrongPulse": { "0%,100%": { opacity: 1 }, "50%": { opacity: .2 } }, fontFamily: "monospace", fontSize: "1em", fontWeight: 700 }}>{display}</Box>; })}
    <Box component="input" ref={inputRef} autoFocus readOnly={locked} aria-label={label} value={typedLetters} maxLength={totalLetters} onChange={(event) => { if (!locked) onChange(lettersOnly(event.currentTarget.value).slice(0, totalLetters)); }} onKeyDown={(event) => { if (isImeEvent(event)) return; if (locked) { if (event.key === "Enter" && !event.repeat) { event.preventDefault(); onSubmit(); } return; } if (event.key === ";") { event.preventDefault(); onForget(); } else if (event.key === "Enter") { event.preventDefault(); onSubmit(); } }} sx={{ position: "absolute", inset: 0, width: "100%", opacity: 0, cursor: locked ? "default" : "text" }} />
  </Box></Stack>;
}
