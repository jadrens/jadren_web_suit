"use client";

import { Box, Typography, Card, CardActionArea, TextField, Chip, Button, IconButton, InputAdornment } from "@mui/material";
import Footer from "@components/ui/layout/Footer";
import Link from "next/link";
import { useI18n } from "@lib/i18n/app";
import { useDocumentTitle } from "@hooks/app/useDocumentTitle";
import { alpha, useTheme } from "@mui/material";
import LockIcon from "@mui/icons-material/Lock";
import DnsIcon from "@mui/icons-material/Dns";
import LanguageIcon from "@mui/icons-material/Language";
import ShieldIcon from "@mui/icons-material/Shield";
import SettingsInputAntennaRoundedIcon from "@mui/icons-material/SettingsInputAntennaRounded";
import QrCode2Icon from "@mui/icons-material/QrCode2";
import ColorLensIcon from "@mui/icons-material/ColorLens";
import LinkRoundedIcon from "@mui/icons-material/LinkRounded";
import NotificationsActiveRoundedIcon from "@mui/icons-material/NotificationsActiveRounded";
import LoginRoundedIcon from "@mui/icons-material/LoginRounded";
import SchoolRoundedIcon from "@mui/icons-material/SchoolRounded";
import PsychologyRoundedIcon from "@mui/icons-material/PsychologyRounded";
import SmartToyRoundedIcon from "@mui/icons-material/SmartToyRounded";
import FunctionsRoundedIcon from "@mui/icons-material/FunctionsRounded";
import TranslateRoundedIcon from "@mui/icons-material/TranslateRounded";
import AutoStoriesRoundedIcon from "@mui/icons-material/AutoStoriesRounded";
import PictureAsPdfIcon from "@mui/icons-material/PictureAsPdf";
import SearchIcon from "@mui/icons-material/Search";
import ClearIcon from "@mui/icons-material/Clear";
import { useEffect, useRef, useState } from "react";

type ToolCategory = "learning" | "developer" | "network" | "documents" | "account";
type CategoryFilter = "all" | ToolCategory;

interface ToolItem {
  key: string;
  title: string;
  description: string;
  href: string;
  icon: React.ReactNode;
  requiresLogin?: boolean;
  requiresLlm?: boolean;
  category: ToolCategory;
}

export default function ToolsClient() {
  const { t } = useI18n();
  const theme = useTheme();
  useDocumentTitle(t.tools.title);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<CategoryFilter>("all");
  const searchInputRef = useRef<HTMLInputElement>(null);
  const urlSyncedRef = useRef(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const initialQuery = params.get("q") ?? "";
    const initialCategory = params.get("category") as CategoryFilter | null;
    const validCategories: CategoryFilter[] = ["all", "learning", "developer", "network", "documents", "account"];
    // eslint-disable-next-line react-hooks/set-state-in-effect -- hydrate filter state from URL query once on mount.
    if (initialQuery) setQuery(initialQuery);
    if (initialCategory && validCategories.includes(initialCategory)) setCategory(initialCategory);
    urlSyncedRef.current = true;
  }, []);

  useEffect(() => {
    if (!urlSyncedRef.current) return;
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    if (category !== "all") params.set("category", category);
    const nextSearch = params.toString();
    const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ""}${window.location.hash}`;
    window.history.replaceState(window.history.state, "", nextUrl);
  }, [query, category]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      event.preventDefault();
      searchInputRef.current?.focus();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const tools: ToolItem[] = [
    {
      key: "englishLearner",
      title: t.tools.englishLearner.title,
      description: t.tools.englishLearner.cardDescription,
      href: "/tools/english-learner",
      icon: <SchoolRoundedIcon sx={{ fontSize: 32 }} />,
      requiresLlm: true,
      category: "learning",
    },
    {
      key: "cognitiveTraining",
      title: t.tools.cognitiveTraining.title,
      description: t.tools.cognitiveTraining.cardDescription,
      href: "/tools/cognitive-training",
      icon: <PsychologyRoundedIcon sx={{ fontSize: 32 }} />,
      category: "learning",
    },
    {
      key: "dictionary",
      title: t.tools.dictionary.title,
      description: t.tools.dictionary.cardDescription,
      href: "/tools/english-learner/dictionary",
      icon: <TranslateRoundedIcon sx={{ fontSize: 32 }} />,
      category: "learning",
    },
    {
      key: "reminder",
      title: t.tools.reminder.title,
      description: t.tools.reminder.cardDescription,
      href: "/tools/reminder",
      icon: <NotificationsActiveRoundedIcon sx={{ fontSize: 32 }} />,
      requiresLogin: true,
      category: "account",
    },
    {
      key: "quickLink",
      title: t.tools.quickLink.title,
      description: t.tools.quickLink.cardDescription,
      href: "/tools/quick-link",
      icon: <LinkRoundedIcon sx={{ fontSize: 32 }} />,
      requiresLogin: true,
      category: "account",
    },
    {
      key: "latex",
      title: t.tools.latex.title,
      description: t.tools.latex.description,
      href: "/tools/latex",
      icon: <FunctionsRoundedIcon sx={{ fontSize: 32 }} />,
      category: "developer",
    },
    {
      key: "hanzi",
      title: t.tools.hanzi.title,
      description: t.tools.hanzi.cardDescription,
      href: "/tools/hanzi",
      icon: <AutoStoriesRoundedIcon sx={{ fontSize: 32 }} />,
      category: "learning",
    },
    {
      key: "pdfImposition",
      title: t.tools.pdfImposition.title,
      description: t.tools.pdfImposition.cardDescription,
      href: "/tools/pdf-imposition",
      icon: <PictureAsPdfIcon sx={{ fontSize: 32 }} />,
      category: "documents",
    },
    {
      key: "colourPicker",
      title: t.tools.colourPicker.title,
      description: t.tools.colourPicker.description,
      href: "/tools/colour-picker",
      icon: <ColorLensIcon sx={{ fontSize: 32 }} />,
      category: "developer",
    },
    {
      key: "base64",
      title: t.tools.base64.title,
      description: t.tools.base64.description,
      href: "/tools/base64",
      icon: <LockIcon sx={{ fontSize: 32 }} />,
      category: "developer",
    },
    {
      key: "dns",
      title: t.tools.dns.title,
      description: t.tools.dns.description,
      href: "/tools/dns",
      icon: <DnsIcon sx={{ fontSize: 32 }} />,
      category: "network",
    },
    {
      key: "ip",
      title: t.tools.ip.title,
      description: t.tools.ip.description,
      href: "/tools/ip",
      icon: <LanguageIcon sx={{ fontSize: 32 }} />,
      category: "network",
    },
    {
      key: "qrcode",
      title: t.tools.qrcode.title,
      description: t.tools.qrcode.description,
      href: "/tools/qrcode",
      icon: <QrCode2Icon sx={{ fontSize: 32 }} />,
      category: "developer",
    },
    {
      key: "dnsLeak",
      title: t.tools.dnsLeak.title,
      description: t.tools.dnsLeak.description,
      href: "/tools/dns-leak",
      icon: <ShieldIcon sx={{ fontSize: 32 }} />,
      category: "network",
    },
    {
      key: "stunDetect",
      title: t.tools.stunDetect.title,
      description: t.tools.stunDetect.description,
      href: "/tools/stun-detect",
      icon: <SettingsInputAntennaRoundedIcon sx={{ fontSize: 32 }} />,
      category: "network",
    },
  ];

  const categories: { id: CategoryFilter; label: string }[] = [
    { id: "all", label: t.tools.categories.all },
    { id: "learning", label: t.tools.categories.learning },
    { id: "developer", label: t.tools.categories.developer },
    { id: "network", label: t.tools.categories.network },
    { id: "documents", label: t.tools.categories.documents },
    { id: "account", label: t.tools.categories.account },
  ];
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const visibleTools = tools.filter((tool) => {
    const matchesCategory = category === "all" || tool.category === category;
    const searchable = `${tool.title} ${tool.description} ${tool.key}`.toLocaleLowerCase();
    return matchesCategory && (!normalizedQuery || searchable.includes(normalizedQuery));
  });
  const hasFilters = category !== "all" || query.length > 0;

  return (
    <div className="page-below-navbar flex flex-col">
      <Box
        id="main-content"
        component="main"
        sx={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          px: 3,
          py: 8,
        }}
      >
        <Box sx={{ width: "100%", maxWidth: 1120 }}>
          <Typography
            variant="h4"
            sx={{
              fontWeight: 700,
              textAlign: "center",
              mb: 1,
              fontFamily: "var(--font-inter)",
            }}
          >
            {t.tools.title}
          </Typography>
          <Typography
            variant="body1"
            sx={{
              textAlign: "center",
              color: "text.secondary",
              mb: 4,
            }}
          >
            {t.tools.description}
          </Typography>

          <Box sx={{ mb: 3 }}>
            <TextField
              fullWidth
              inputRef={searchInputRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t.tools.searchPlaceholder}
              slotProps={{
                htmlInput: { "aria-label": t.tools.searchTools },
                input: {
                  startAdornment: <InputAdornment position="start"><SearchIcon aria-hidden="true" /></InputAdornment>,
                  endAdornment: query ? (
                    <InputAdornment position="end">
                      <IconButton onClick={() => setQuery("")} aria-label={t.tools.clearFilters} size="small" edge="end">
                        <ClearIcon fontSize="small" />
                      </IconButton>
                    </InputAdornment>
                  ) : null,
                },
              }}
              sx={{ "& .MuiOutlinedInput-root": { borderRadius: 2 } }}
            />
          </Box>
          <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", mb: 2 }} role="group" aria-label={t.tools.allTools}>
            {categories.map((item) => (
              <Chip
                key={item.id}
                label={item.label}
                clickable
                color={category === item.id ? "primary" : "default"}
                variant={category === item.id ? "filled" : "outlined"}
                onClick={() => setCategory(item.id)}
                aria-pressed={category === item.id}
              />
            ))}
          </Box>
          <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", mb: 2, minHeight: 28 }}>
            <Typography variant="body2" color="text.secondary" aria-live="polite">
              {t.tools.resultCount(visibleTools.length)}
            </Typography>
            {hasFilters && (
              <Button size="small" onClick={() => { setQuery(""); setCategory("all"); }}>
                {t.tools.clearFilters}
              </Button>
            )}
          </Box>

          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: {
                xs: "1fr",
                sm: "repeat(2, 1fr)",
                md: "repeat(3, 1fr)",
              },
              gap: { xs: 1.5, sm: 2 },
            }}
          >
            {visibleTools.map((tool) => (
              <Card
                key={tool.key}
                elevation={0}
                sx={{
                  border: 1,
                  borderColor: "divider",
                  borderRadius: 3,
                  transition: "border-color 0.2s ease, transform 0.2s ease, box-shadow 0.2s ease",
                  "&:hover": {
                    borderColor: "primary.main",
                    transform: "translateY(-2px)",
                    boxShadow: `0 8px 24px ${alpha(theme.palette.primary.main, 0.12)}`,
                  },
                  "@media (prefers-reduced-motion: reduce)": {
                    transition: "border-color 0.2s ease",
                    "&:hover": { transform: "none" },
                  },
                }}
              >
                <CardActionArea
                  component={Link}
                  href={tool.href}
                  sx={{ p: { xs: 2, sm: 2.5 }, display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 2, height: "100%", textAlign: "left" }}
                >
                  <Box
                    sx={{
                      width: 56,
                      height: 56,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      borderRadius: 2,
                      bgcolor: alpha(theme.palette.primary.main, 0.1),
                      color: "primary.main",
                    }}
                  >
                    {tool.icon}
                  </Box>
                  <Box>
                    <Typography variant="h6" sx={{ fontWeight: 600, mb: 0.5 }}>
                      {tool.title}
                    </Typography>
                    {tool.requiresLogin && (
                      <Box sx={{ display: "flex", alignItems: "center", gap: 0.5, mb: 0.75, color: "primary.main" }}>
                        <LoginRoundedIcon sx={{ fontSize: 16 }} />
                        <Typography variant="caption" sx={{ fontWeight: 700 }}>
                          {t.tools.requiresLogin}
                        </Typography>
                      </Box>
                    )}
                    {tool.requiresLlm && (
                      <Box sx={{ display: "flex", alignItems: "center", gap: 0.5, mb: 0.75, color: "secondary.main" }}>
                        <SmartToyRoundedIcon sx={{ fontSize: 16 }} />
                        <Typography variant="caption" sx={{ fontWeight: 700 }}>
                          {t.tools.requiresLlm}
                        </Typography>
                      </Box>
                    )}
                    <Typography variant="body2" color="text.secondary">
                      {tool.description}
                    </Typography>
                  </Box>
                </CardActionArea>
              </Card>
            ))}
          </Box>
          {visibleTools.length === 0 && (
            <Box sx={{ textAlign: "center", py: 7, px: 2 }}>
              <Typography color="text.secondary">{t.tools.noToolsFound}</Typography>
              <Button sx={{ mt: 1 }} onClick={() => { setQuery(""); setCategory("all"); }}>
                {t.tools.clearFilters}
              </Button>
            </Box>
          )}
        </Box>
      </Box>
      <Footer />
    </div>
  );
}
