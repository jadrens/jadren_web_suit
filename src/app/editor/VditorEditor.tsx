"use client";

import { useEffect, useImperativeHandle, useRef, type Ref } from "react";
import "vditor/dist/index.css";
import { Box } from "@mui/material";
import { useTheme } from "@theme/ThemeProvider";

export interface VditorEditorHandle {
  getValue: () => string;
}

interface VditorEditorProps {
  ref?: Ref<VditorEditorHandle>;
  value: string;
  disabled?: boolean;
  locale: "en" | "zh";
  onChange: (value: string) => void;
}

const VDITOR_CDN = "/vditor";

export default function VditorEditor({
  ref,
  value,
  disabled = false,
  locale,
  onChange,
}: VditorEditorProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<import("vditor").default | null>(null);
  const valueRef = useRef(value);
  const disabledRef = useRef(disabled);
  const onChangeRef = useRef(onChange);
  const { theme } = useTheme();
  const themeRef = useRef(theme);

  useImperativeHandle(
    ref,
    () => ({
      getValue: () => {
        const editor = editorRef.current;
        if (!editor) return valueRef.current;
        try {
          const latest = editor.getValue();
          valueRef.current = latest;
          return latest;
        } catch {
          return valueRef.current;
        }
      },
    }),
    []
  );

  useEffect(() => {
    disabledRef.current = disabled;
    if (disabled) editorRef.current?.disabled();
    else editorRef.current?.enable();
  }, [disabled]);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    valueRef.current = value;
    const editor = editorRef.current;
    if (editor && editor.getValue() !== value) {
      editor.setValue(value, true);
    }
  }, [value]);

  useEffect(() => {
    themeRef.current = theme;
    editorRef.current?.setTheme(
      theme === "dark" ? "dark" : "classic",
      theme === "dark" ? "dark" : "light"
    );
  }, [theme]);

  useEffect(() => {
    let cancelled = false;
    let ready = false;
    let instance: import("vditor").default | null = null;

    const flushEditorValue = (editor: import("vditor").default) => {
      try {
        const latest = editor.getValue();
        if (latest !== valueRef.current) {
          valueRef.current = latest;
          onChangeRef.current(latest);
        }
      } catch {
        // Editor DOM may already be detached.
      }
    };

    const destroyTarget = (target: import("vditor").default) => {
      if (instance === target) instance = null;
      if (editorRef.current === target) editorRef.current = null;
      try {
        target.destroy();
      } catch {
        // Ignore teardown errors if Vditor was cancelled mid-initialization.
      }
    };

    void import("vditor").then(({ default: Vditor }) => {
      if (cancelled || !containerRef.current) return;
      const currentTheme = themeRef.current;
      const editor = new Vditor(containerRef.current, {
        value: valueRef.current,
        // Self-hosted copy made by scripts/sync-vditor.ts, instead of unpkg.
        cdn: VDITOR_CDN,
        mode: "wysiwyg",
        height: "100%",
        minHeight: 480,
        lang: locale === "zh" ? "zh_CN" : "en_US",
        theme: currentTheme === "dark" ? "dark" : "classic",
        cache: { enable: false },
        counter: { enable: true, type: "markdown" },
        resize: { enable: false },
        toolbarConfig: { pin: true },
        toolbar: [
          "headings",
          "bold",
          "italic",
          "strike",
          "|",
          "list",
          "ordered-list",
          "check",
          "quote",
          "code",
          "inline-code",
          "link",
          "table",
          "|",
          "undo",
          "redo",
          "|",
          "edit-mode",
          "fullscreen",
        ],
        preview: {
          mode: "editor",
          delay: 300,
          theme: { current: currentTheme === "dark" ? "dark" : "light" },
        },
        input: (markdown) => {
          valueRef.current = markdown;
          onChangeRef.current(markdown);
        },
        blur: () => {
          if (ready) flushEditorValue(editor);
        },
        after: () => {
          if (cancelled) {
            destroyTarget(editor);
            return;
          }
          ready = true;
          editorRef.current = editor;
          if (editor.getValue() !== valueRef.current) {
            editor.setValue(valueRef.current, true);
          }
          if (disabledRef.current) editor.disabled();
          else editor.enable();
          const latestTheme = themeRef.current;
          editor.setTheme(
            latestTheme === "dark" ? "dark" : "classic",
            latestTheme === "dark" ? "dark" : "light"
          );
        },
      });
      instance = editor;
      if (cancelled) destroyTarget(editor);
    });

    return () => {
      cancelled = true;
      if (instance && ready) {
        flushEditorValue(instance);
      }
      if (instance) {
        destroyTarget(instance);
      }
    };
  }, [locale]);

  return (
    <Box
      ref={containerRef}
      sx={{
        height: { xs: 560, lg: "clamp(560px, calc(100dvh - 310px), 800px)" },
        minWidth: 0,
        "& .vditor": { height: "100% !important", borderColor: "divider" },
        "& .vditor-toolbar": { borderColor: "divider" },
        "html[data-theme='dark'] & .vditor-wysiwyg pre > code, html[data-theme='dark'] & .vditor-ir pre > code": {
          backgroundColor: "#161b22 !important",
          backgroundImage: "none !important",
          color: "#d4d4d4 !important",
          border: "1px solid #30363d",
        },
        "html[data-theme='dark'] & .vditor-wysiwyg__block, html[data-theme='dark'] & .vditor-ir__node--expand": {
          backgroundColor: "transparent !important",
        },
        "html[data-theme='dark'] & .hljs": {
          backgroundColor: "#161b22 !important",
          color: "#d4d4d4 !important",
        },
        "html[data-theme='dark'] & .hljs-keyword, html[data-theme='dark'] & .hljs-selector-tag, html[data-theme='dark'] & .hljs-literal": {
          color: "#569cd6 !important",
        },
        "html[data-theme='dark'] & .hljs-string, html[data-theme='dark'] & .hljs-attr, html[data-theme='dark'] & .hljs-template-variable": {
          color: "#ce9178 !important",
        },
        "html[data-theme='dark'] & .hljs-number, html[data-theme='dark'] & .hljs-symbol, html[data-theme='dark'] & .hljs-bullet": {
          color: "#b5cea8 !important",
        },
        "html[data-theme='dark'] & .hljs-comment, html[data-theme='dark'] & .hljs-quote": {
          color: "#6a9955 !important",
        },
        "html[data-theme='dark'] & .hljs-title, html[data-theme='dark'] & .hljs-section, html[data-theme='dark'] & .hljs-function": {
          color: "#dcdcaa !important",
        },
        "html[data-theme='dark'] & .hljs-variable, html[data-theme='dark'] & .hljs-property, html[data-theme='dark'] & .hljs-params": {
          color: "#9cdcfe !important",
        },
        "html[data-theme='dark'] & .hljs-built_in, html[data-theme='dark'] & .hljs-type, html[data-theme='dark'] & .hljs-class": {
          color: "#4ec9b0 !important",
        },
      }}
    />
  );
}
