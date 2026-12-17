"use client";

import { isValidElement, useEffect, useRef, useState, type ReactNode } from "react";
import { Alert, Box, Stack } from "@mui/material";

export type ToastSeverity = "warning" | "info" | "success" | "error";
interface ToastOptions { severity?: ToastSeverity; duration?: number; onClose?: () => void }
interface ToastItem { id: number; message: ReactNode; severity: ToastSeverity; duration: number; remaining: number; startedAt: number; paused: boolean; onClose?: () => void }

const MAX_TOASTS = 4;
let sequence = 0;
let items: ToastItem[] = [];
const listeners = new Set<(next: ToastItem[]) => void>();
const timers = new Map<number, ReturnType<typeof setTimeout>>();

function publish() { const snapshot = [...items]; listeners.forEach(listener => listener(snapshot)); }
function dismissToast(id: number, silent = false) {
  const item = items.find(candidate => candidate.id === id);
  if (!item) return;
  const timer = timers.get(id);
  if (timer) clearTimeout(timer);
  timers.delete(id);
  items = items.filter(candidate => candidate.id !== id);
  publish();
  if (!silent) item.onClose?.();
}
function dismiss(id: number) { dismissToast(id, false); }
function pauseToast(id: number) {
  const item = items.find(candidate => candidate.id === id);
  if (!item || item.paused) return;
  const timer = timers.get(id);
  if (timer) clearTimeout(timer);
  timers.delete(id);
  const elapsed = Date.now() - item.startedAt;
  item.remaining = Math.max(0, item.remaining - elapsed);
  item.paused = true;
  publish();
}
function resumeToast(id: number) {
  const item = items.find(candidate => candidate.id === id);
  if (!item || !item.paused) return;
  item.paused = false;
  item.startedAt = Date.now();
  timers.set(id, setTimeout(() => dismiss(id), Math.max(250, item.remaining)));
  publish();
}
function show(message: ReactNode, options: ToastOptions = {}) {
  const severity = options.severity || "info";
  const duration = options.duration ?? (severity === "error" ? 6000 : 4000);
  const item: ToastItem = { id: ++sequence, message, severity, duration, remaining: duration, startedAt: Date.now(), paused: false, onClose: options.onClose };
  while (items.length >= MAX_TOASTS) {
    dismissToast(items[0].id, false);
  }
  items = [...items, item]; publish(); timers.set(item.id, setTimeout(() => dismiss(item.id), item.duration)); return item.id;
}

export const toast = {
  show,
  dismiss,
  warning: (message: ReactNode, duration?: number) => show(message, { severity: "warning", duration }),
  info: (message: ReactNode, duration?: number) => show(message, { severity: "info", duration }),
  success: (message: ReactNode, duration?: number) => show(message, { severity: "success", duration }),
  error: (message: ReactNode, duration?: number) => show(message, { severity: "error", duration }),
};

export function ToastProvider() {
  const [notifications, setNotifications] = useState<ToastItem[]>([]);
  useEffect(() => { listeners.add(setNotifications); const timer = window.setTimeout(() => setNotifications([...items]), 0); return () => { window.clearTimeout(timer); listeners.delete(setNotifications); }; }, []);
  return <Stack aria-live="polite" spacing={1} sx={{ position: "fixed", zIndex: theme => theme.zIndex.snackbar, top: { xs: 12, sm: 20 }, right: { xs: 12, sm: 20 }, width: { xs: "calc(100vw - 24px)", sm: 380 }, maxWidth: "calc(100vw - 24px)", pointerEvents: "none" }}>
    {notifications.map(item => <Alert
      key={item.id}
      role={item.severity === "error" ? "alert" : "status"}
      severity={item.severity}
      variant="filled"
      onMouseEnter={() => pauseToast(item.id)}
      onMouseLeave={() => resumeToast(item.id)}
      onFocus={() => pauseToast(item.id)}
      onBlur={() => resumeToast(item.id)}
      onClose={() => dismiss(item.id)}
      sx={{
        position: "relative",
        overflow: "hidden",
        pointerEvents: "auto",
        boxShadow: 6,
        animation: "toastEnter .2s ease-out",
        "@keyframes toastEnter": { from: { opacity: 0, transform: "translateX(24px)" }, to: { opacity: 1, transform: "translateX(0)" } },
        "@media (prefers-reduced-motion: reduce)": { animation: "none" },
      }}
    >
      {item.message}<Box sx={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 0,
        height: 3,
        bgcolor: "rgba(255,255,255,.32)",
        transformOrigin: "left",
        animation: `toastCountdown ${item.duration}ms linear forwards`,
        animationPlayState: item.paused ? "paused" : "running",
        "@keyframes toastCountdown": { from: { transform: "scaleX(1)" }, to: { transform: "scaleX(0)" } },
        "@media (prefers-reduced-motion: reduce)": { animation: "none" },
      }} />
    </Alert>)}
  </Stack>;
}

function childToastData(children: ReactNode): { message: ReactNode; severity: ToastSeverity } {
  if (isValidElement<{ children?: ReactNode; severity?: ToastSeverity }>(children)) return { message: children.props.children, severity: children.props.severity || "info" };
  return { message: children, severity: "info" };
}

export function Snackbar({
  open,
  message,
  autoHideDuration,
  onClose,
  children,
}: {
  open: boolean;
  message?: ReactNode;
  autoHideDuration?: number | null;
  onClose?: (...args: unknown[]) => void;
  children?: ReactNode;
  anchorOrigin?: unknown;
}) {
  const activeId = useRef<number | null>(null);
  const onCloseRef = useRef(onClose);
  const lastShownRef = useRef<{ message: ReactNode; severity: ToastSeverity; duration: number } | null>(null);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const child = childToastData(children);
  const resolvedMessage = message ?? child.message;
  const resolvedSeverity = child.severity;
  const resolvedDuration = autoHideDuration ?? 4000;

  useEffect(() => {
    if (!open) {
      if (activeId.current !== null) {
        const id = activeId.current;
        activeId.current = null;
        lastShownRef.current = null;
        dismissToast(id, true);
      }
      return;
    }

    const prev = lastShownRef.current;
    const changed =
      activeId.current === null ||
      !prev ||
      prev.message !== resolvedMessage ||
      prev.severity !== resolvedSeverity ||
      prev.duration !== resolvedDuration;

    if (!changed) return;

    if (activeId.current !== null) {
      const prevId = activeId.current;
      activeId.current = null;
      dismissToast(prevId, true);
    }

    lastShownRef.current = {
      message: resolvedMessage,
      severity: resolvedSeverity,
      duration: resolvedDuration,
    };

    const id = show(resolvedMessage, {
      severity: resolvedSeverity,
      duration: resolvedDuration,
      onClose: () => {
        if (activeId.current === id) {
          activeId.current = null;
          lastShownRef.current = null;
          onCloseRef.current?.(null, "timeout");
        }
      },
    });
    activeId.current = id;
  }, [open, resolvedMessage, resolvedSeverity, resolvedDuration]);

  useEffect(() => () => {
    if (activeId.current !== null) {
      const id = activeId.current;
      activeId.current = null;
      lastShownRef.current = null;
      dismissToast(id, true);
    }
  }, []);

  return null;
}
