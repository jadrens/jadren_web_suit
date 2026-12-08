"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import BackToEnglishLearner from "../BackToEnglishLearner";
import {
  Accordion, AccordionDetails, AccordionSummary, Box, Button, Card, CardContent, Dialog,
  DialogActions, DialogContent, DialogTitle, MenuItem, Stack, Tab, Tabs, TextField, Typography,
} from "@mui/material";
import AutoAwesomeRoundedIcon from "@mui/icons-material/AutoAwesomeRounded";
import ExpandMoreRoundedIcon from "@mui/icons-material/ExpandMoreRounded";
import ShuffleRoundedIcon from "@mui/icons-material/ShuffleRounded";
import Footer from "@components/ui/layout/Footer";
import { toast } from "@components/ui/feedback/toast";
import { useDocumentTitle } from "@hooks/app/useDocumentTitle";
import { useI18n } from "@lib/i18n/app";
import {
  getKnowledgePointModels, makeKnowledgePointQuestion, organizeKnowledgePoint,
  reviewKnowledgePointAnswer, type KnowledgePointModel,
} from "./knowledge-point-ai";

const STORAGE_KEY = "english-knowledge-points-v1";
const MAX_SOURCE_LENGTH = 8000;
const MAX_ANSWER_LENGTH = 2000;

interface Note {
  id: string;
  source: string;
  title?: string;
  summary?: string;
}

interface Question {
  note: Note;
  prompt: string;
  answer: string;
}

const labels = {
  en: {
    title: "English Knowledge Points", notes: "Notes", quiz: "Quiz me", model: "AI model",
    needsModel: "Set up an LLM provider and a linked model to organize notes and generate questions.",
    configure: "Open Settings", input: "Knowledge point", placeholder: "Example: Use “used to + verb” for a past habit. Use “be used to + -ing” for something familiar.",
    storage: "Notes are saved in this browser.", save: "Save note", organize: "Organize with AI and save",
    editing: "Edit note", cancel: "Cancel", savedNotes: "Saved notes", empty: "Save a note to start your collection.",
    original: "Original text", edit: "Edit", remove: "Delete", removeTitle: "Delete this note?",
    saved: "Note saved.", deleted: "Note deleted.", storageFailed: "Unable to access notes in this browser.",
    missingNote: "This note was removed in another tab.", aiFailed: "AI couldn’t complete the request. Try again or select another model.",
    busy: "Working…", start: "Ask me a random question", next: "Ask another question",
    noQuestions: "Save at least one note to generate a question.", reviewHint: "AI picks a saved note and asks one question about it.",
    answer: "Your answer", check: "Check my answer", showAnswer: "Show answer", reference: "Reference answer", feedback: "AI feedback",
  },
  zh: {
    title: "英语知识点", notes: "笔记", quiz: "随机抽问", model: "AI 模型",
    needsModel: "配置 LLM 提供商和关联模型后，即可让 AI 整理笔记和出题。",
    configure: "打开设置", input: "知识点", placeholder: "例如：used to + 动词原形表示过去的习惯，be used to + 动名词表示习惯于某事。",
    storage: "笔记保存在当前浏览器。", save: "保存笔记", organize: "AI 整理并保存",
    editing: "编辑笔记", cancel: "取消", savedNotes: "已保存的知识点", empty: "保存一条笔记，开始积累知识点。",
    original: "原文", edit: "编辑", remove: "删除", removeTitle: "删除这条笔记？",
    saved: "已保存笔记。", deleted: "已删除笔记。", storageFailed: "无法访问此浏览器中的笔记。",
    missingNote: "这条笔记已在另一个标签页删除。", aiFailed: "AI 未能完成请求，请重试或切换模型。",
    busy: "处理中…", start: "随机出一题", next: "再来一题",
    noQuestions: "保存至少一条笔记后即可出题。", reviewHint: "AI 会随机抽取一条笔记，围绕它出一道题。",
    answer: "你的答案", check: "批改答案", showAnswer: "查看答案", reference: "参考答案", feedback: "AI 点评",
  },
};

function readNotes(): Note[] {
  const notes: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
  if (!Array.isArray(notes) || !notes.every((note: unknown) => note && typeof note === "object"
    && "id" in note && typeof note.id === "string"
    && "source" in note && typeof note.source === "string"
    && (!("title" in note) || typeof note.title === "string")
    && (!("summary" in note) || typeof note.summary === "string"))) {
    throw new Error("Invalid knowledge point data");
  }
  return notes as Note[];
}

function noteTitle(note: Note) {
  return note.title || (note.source.length > 75 ? `${note.source.slice(0, 75)}…` : note.source);
}

export default function KnowledgePointsClient() {
  const { locale } = useI18n();
  const copy = labels[locale];
  useDocumentTitle(copy.title);
  const [tab, setTab] = useState<"notes" | "quiz">("notes");
  const [notes, setNotes] = useState<Note[]>([]);
  const [ready, setReady] = useState(false);
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState<Note | null>(null);
  const [deleting, setDeleting] = useState<Note | null>(null);
  const [models, setModels] = useState<KnowledgePointModel[]>([]);
  const [modelId, setModelId] = useState("");
  const [working, setWorking] = useState(false);
  const [question, setQuestion] = useState<Question | null>(null);
  const [response, setResponse] = useState("");
  const [feedback, setFeedback] = useState("");
  const [revealed, setRevealed] = useState(false);
  const operationRef = useRef<AbortController | null>(null);
  const editorRef = useRef<HTMLInputElement>(null);
  const model = models.find(item => item.id === modelId);

  useEffect(() => {
    function loadNotes() {
      try {
        setNotes(readNotes());
      } catch {
        toast.error(copy.storageFailed);
      } finally {
        setReady(true);
      }
    }
    function loadModels() {
      const available = getKnowledgePointModels();
      setModels(available);
      setModelId(current => available.some(item => item.id === current) ? current : available[0]?.id ?? "");
    }
    function onStorage(event: StorageEvent) {
      if (event.key === STORAGE_KEY || event.key === null) loadNotes();
      loadModels();
    }
    const timer = window.setTimeout(() => { loadNotes(); loadModels(); }, 0);
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", loadModels);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", loadModels);
    };
  }, [copy.storageFailed]);

  useEffect(() => () => {
    operationRef.current?.abort();
    operationRef.current = null;
  }, []);

  function writeNotes(update: (current: Note[]) => Note[]) {
    try {
      const updated = update(readNotes());
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      setNotes(updated);
      return true;
    } catch {
      toast.error(copy.storageFailed);
      return false;
    }
  }

  function saveNote(source: string, details?: { title: string; summary: string }) {
    const next = { id: editing?.id ?? crypto.randomUUID(), source, ...details };
    let removed = false;
    const saved = writeNotes(current => {
      if (!editing) return [next, ...current];
      removed = !current.some(item => item.id === editing.id);
      return current.map(item => item.id === editing.id ? next : item);
    });
    if (!saved) return;
    if (removed) {
      setEditing(null);
      toast.info(copy.missingNote);
      return;
    }
    setDraft("");
    setEditing(null);
    toast.success(copy.saved);
  }

  async function runAi<T>(request: (model: KnowledgePointModel, signal: AbortSignal) => Promise<T>, accept: (result: T) => void) {
    if (operationRef.current) return;
    if (!model) {
      toast.info(copy.needsModel);
      return;
    }
    const controller = new AbortController();
    operationRef.current = controller;
    setWorking(true);
    const timeout = window.setTimeout(() => controller.abort(), 45000);
    try {
      const result = await request(model, controller.signal);
      if (operationRef.current === controller && !controller.signal.aborted) accept(result);
    } catch {
      if (operationRef.current === controller) toast.error(copy.aiFailed);
    } finally {
      window.clearTimeout(timeout);
      if (operationRef.current === controller) {
        operationRef.current = null;
        setWorking(false);
      }
    }
  }

  function save(organize: boolean) {
    const source = draft.trim();
    if (!source || !ready || operationRef.current) return;
    if (organize) {
      void runAi(
        (selected, signal) => organizeKnowledgePoint(selected, source, locale, signal),
        details => saveNote(source, details),
      );
      return;
    }
    const previousDetails = editing?.source === source && editing.title && editing.summary
      ? { title: editing.title, summary: editing.summary }
      : undefined;
    saveNote(source, previousDetails);
  }

  function ask() {
    if (!notes.length) return;
    const pool = notes.length > 1 ? notes.filter(note => note.id !== question?.note.id) : notes;
    const note = pool[Math.floor(Math.random() * pool.length)];
    void runAi((selected, signal) => makeKnowledgePointQuestion(selected, note.source, locale, signal), result => {
      setQuestion({ note, ...result });
      setResponse("");
      setFeedback("");
      setRevealed(false);
    });
  }

  function check() {
    if (!question || !response.trim()) return;
    const input = { source: question.note.source, prompt: question.prompt, referenceAnswer: question.answer, answer: response.trim() };
    void runAi((selected, signal) => reviewKnowledgePointAnswer(selected, input, locale, signal), result => {
      setFeedback(result.feedback);
      setRevealed(true);
    });
  }

  function removeNote() {
    if (!deleting || working) return;
    if (writeNotes(current => current.filter(item => item.id !== deleting.id))) {
      if (editing?.id === deleting.id) setEditing(null);
      if (question?.note.id === deleting.id) setQuestion(null);
      setDeleting(null);
      toast.success(copy.deleted);
    }
  }

  return <div className="page-below-navbar flex flex-col">
    <Box component="main" sx={{ flex: 1, px: { xs: 2, sm: 3 }, py: { xs: 3, sm: 5 } }}>
      <Stack spacing={3} sx={{ maxWidth: 860, mx: "auto" }}>
        <BackToEnglishLearner sx={{ alignSelf: "flex-start", mb: -1.5 }} />
        <Stack direction={{ xs: "column", sm: "row" }} spacing={2} sx={{ alignItems: { sm: "center" }, justifyContent: "space-between" }}>
          <Typography component="h1" variant="h4" sx={{ fontWeight: 750 }}>{copy.title}</Typography>
          {models.length > 0 && <TextField select size="small" label={copy.model} value={modelId} disabled={working}
            onChange={event => setModelId(event.target.value)} sx={{ minWidth: 190 }}>
            {models.map(item => <MenuItem key={item.id} value={item.id}>{item.label}</MenuItem>)}
          </TextField>}
        </Stack>

        {ready && !models.length && <Stack direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ alignItems: { sm: "center" } }}>
          <Typography variant="body2" color="text.secondary">{copy.needsModel}</Typography>
          <Button component={Link} href="/settings" size="small" sx={{ alignSelf: "flex-start", whiteSpace: "nowrap" }}>{copy.configure}</Button>
        </Stack>}

        <Tabs value={tab} onChange={(_event, value: "notes" | "quiz") => setTab(value)} aria-label={copy.title}>
          <Tab value="notes" label={copy.notes} id="knowledge-notes-tab" aria-controls="knowledge-notes-panel" />
          <Tab value="quiz" label={copy.quiz} id="knowledge-quiz-tab" aria-controls="knowledge-quiz-panel" />
        </Tabs>

        <Stack role="tabpanel" id="knowledge-notes-panel" aria-labelledby="knowledge-notes-tab" spacing={3}
          sx={{ display: tab === "notes" ? "flex" : "none" }}>
          <Card variant="outlined">
            <CardContent>
              <Stack spacing={2} component="form" onSubmit={event => { event.preventDefault(); save(false); }}>
                <TextField inputRef={editorRef} multiline fullWidth minRows={5} maxRows={16}
                  label={editing ? copy.editing : copy.input} placeholder={copy.placeholder}
                  helperText={copy.storage} value={draft} onChange={event => setDraft(event.target.value)}
                  disabled={working} slotProps={{ htmlInput: { maxLength: MAX_SOURCE_LENGTH } }}
                />
                <Stack direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ justifyContent: "flex-end" }}>
                  {editing && <Button disabled={working} onClick={() => { setEditing(null); setDraft(""); }}>{copy.cancel}</Button>}
                  <Button type="submit" variant="outlined" disabled={!ready || !draft.trim() || working}>{copy.save}</Button>
                  <Button variant="contained" startIcon={<AutoAwesomeRoundedIcon />} loading={working}
                    disabled={!ready || !draft.trim() || !model} onClick={() => save(true)}>{copy.organize}</Button>
                </Stack>
              </Stack>
            </CardContent>
          </Card>

          <Box component="section" aria-labelledby="saved-knowledge-points">
            <Typography component="h2" variant="h6" id="saved-knowledge-points" sx={{ mb: 1 }}>{copy.savedNotes}</Typography>
            {ready && !notes.length && <Typography color="text.secondary">{copy.empty}</Typography>}
            {notes.map(note => <Accordion key={note.id} disableGutters variant="outlined">
              <AccordionSummary expandIcon={<ExpandMoreRoundedIcon />}
                id={`note-${note.id}-header`} aria-controls={`note-${note.id}-content`}>
                <Typography sx={{ overflowWrap: "anywhere" }}>{noteTitle(note)}</Typography>
              </AccordionSummary>
              <AccordionDetails>
                <Stack spacing={1.5}>
                  {note.summary && <>
                    <Typography sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{note.summary}</Typography>
                    <Typography variant="subtitle2" color="text.secondary">{copy.original}</Typography>
                  </>}
                  <Typography sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{note.source}</Typography>
                  <Stack direction="row" spacing={1} sx={{ justifyContent: "flex-end" }}>
                    <Button size="small" disabled={working} onClick={() => {
                      setEditing(note);
                      setDraft(note.source);
                      editorRef.current?.focus();
                    }}>{copy.edit}</Button>
                    <Button size="small" color="error" disabled={working} onClick={() => setDeleting(note)}>{copy.remove}</Button>
                  </Stack>
                </Stack>
              </AccordionDetails>
            </Accordion>)}
          </Box>
        </Stack>

        <Box role="tabpanel" id="knowledge-quiz-panel" aria-labelledby="knowledge-quiz-tab" hidden={tab !== "quiz"}>
          <Card variant="outlined">
            <CardContent>
              <Stack spacing={2} aria-busy={working}>
                {question
                  ? <Typography component="h2" variant="h6" sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{question.prompt}</Typography>
                  : <Typography color="text.secondary">{notes.length ? copy.reviewHint : copy.noQuestions}</Typography>
                }
                {question && <>
                  <TextField label={copy.answer} multiline minRows={3} maxRows={10} fullWidth
                    value={response} onChange={event => setResponse(event.target.value)} disabled={working}
                    slotProps={{ htmlInput: { maxLength: MAX_ANSWER_LENGTH, readOnly: revealed } }}
                  />
                  {revealed && <Stack spacing={1}>
                    {feedback && <>
                      <Typography variant="subtitle2">{copy.feedback}</Typography>
                      <Typography sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{feedback}</Typography>
                    </>}
                    <Typography variant="subtitle2">{copy.reference}</Typography>
                    <Typography sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{question.answer}</Typography>
                    <Accordion disableGutters variant="outlined">
                      <AccordionSummary expandIcon={<ExpandMoreRoundedIcon />}>{copy.original}</AccordionSummary>
                      <AccordionDetails><Typography sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{question.note.source}</Typography></AccordionDetails>
                    </Accordion>
                  </Stack>}
                </>}
                <Stack direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ justifyContent: "flex-end" }}>
                  {question && !revealed && <>
                    <Button disabled={working} onClick={() => setRevealed(true)}>{copy.showAnswer}</Button>
                    <Button variant="outlined" disabled={working || !response.trim() || !model} onClick={check}>{copy.check}</Button>
                  </>}
                  <Button variant="contained" startIcon={<ShuffleRoundedIcon />} disabled={working || !notes.length || !model}
                    onClick={ask}>{working ? copy.busy : question ? copy.next : copy.start}</Button>
                </Stack>
              </Stack>
            </CardContent>
          </Card>
        </Box>
      </Stack>
    </Box>

    <Dialog open={Boolean(deleting)} onClose={() => setDeleting(null)} aria-labelledby="delete-knowledge-point-title">
      <DialogTitle id="delete-knowledge-point-title">{copy.removeTitle}</DialogTitle>
      <DialogContent>{deleting && noteTitle(deleting)}</DialogContent>
      <DialogActions>
        <Button onClick={() => setDeleting(null)}>{copy.cancel}</Button>
        <Button color="error" onClick={removeNote}>{copy.remove}</Button>
      </DialogActions>
    </Dialog>
    <Footer />
  </div>;
}
