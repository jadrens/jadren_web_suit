"use client";

import { useState, useEffect, useCallback, useRef } from "react";

const STORAGE_PREFIX = "drablog";

/**
 * Persistent browser config backed by localStorage.
 * Survives page reloads and navigation. Falls back to defaultValue
 * during SSR and when localStorage is unavailable.
 */
export function useBrowserConfig<T>(
  key: string,
  defaultValue: T,
): [T, (value: T | ((prev: T) => T)) => void] {
  const storageKey = `${STORAGE_PREFIX}:${key}`;
  const [value, setValue] = useState<T>(defaultValue);
  const dirtyRef = useRef(false);

  // Read persisted value after mount so SSR and initial hydration always agree.
  useEffect(() => {
    dirtyRef.current = false;
    const timer = setTimeout(() => {
      if (dirtyRef.current) return;
      try {
        const stored = localStorage.getItem(storageKey);
        if (stored !== null) {
          setValue(JSON.parse(stored) as T);
        }
      } catch {
        // corrupted value — fall through
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [storageKey]);

  const setPersistedValue = useCallback(
    (next: T | ((prev: T) => T)) => {
      dirtyRef.current = true;
      setValue((prev) => {
        const resolved = typeof next === "function" ? (next as (prev: T) => T)(prev) : next;
        try {
          localStorage.setItem(storageKey, JSON.stringify(resolved));
        } catch {
          // quota exceeded or private browsing — silently ignore
        }
        return resolved;
      });
    },
    [storageKey],
  );

  return [value, setPersistedValue];
}

/**
 * Read a single config value (no reactivity).
 */
export function readBrowserConfig<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}:${key}`);
    return raw !== null ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

/**
 * All known config keys — single source of truth.
 */
export const BrowserConfigKeys = {
  sidebarOpen: "sidebar.open",
} as const;
