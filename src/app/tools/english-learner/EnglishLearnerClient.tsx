"use client";

import Link from "next/link";
import { alpha, Box, Button, Card, CardActionArea, Stack, Typography, useTheme } from "@mui/material";
import ArrowBackRoundedIcon from "@mui/icons-material/ArrowBackRounded";
import TranslateRoundedIcon from "@mui/icons-material/TranslateRounded";
import SpellcheckRoundedIcon from "@mui/icons-material/SpellcheckRounded";
import SchoolRoundedIcon from "@mui/icons-material/SchoolRounded";
import AutoAwesomeRoundedIcon from "@mui/icons-material/AutoAwesomeRounded";
import QuizRoundedIcon from "@mui/icons-material/QuizRounded";
import MenuBookRoundedIcon from "@mui/icons-material/MenuBookRounded";
import NoteAltRoundedIcon from "@mui/icons-material/NoteAltRounded";
import Footer from "@components/ui/layout/Footer";
import { useI18n } from "@lib/i18n/app";
import { useDocumentTitle } from "@hooks/app/useDocumentTitle";

export default function EnglishLearnerClient() {
  const { t, locale } = useI18n(); const theme = useTheme(); const copy = t.tools.englishLearner;
  useDocumentTitle(copy.title);
  return <div className="page-below-navbar flex flex-col"><Box component="main" sx={{ flex: 1, px: { xs: 2, sm: 3 }, py: { xs: 4, sm: 6 } }}><Box sx={{ maxWidth: 960, mx: "auto" }}>
    <Button component={Link} href="/tools" size="small" startIcon={<ArrowBackRoundedIcon />} sx={{ mb: 2, color: "text.secondary" }}>{locale === "zh" ? "返回工具列表" : "Back to Tools"}</Button>
    <Stack direction="row" spacing={1.75} sx={{ alignItems: "center", mb: 1 }}>
      <Box sx={{ width: 48, height: 48, display: "grid", placeItems: "center", borderRadius: 2.5, bgcolor: alpha(theme.palette.primary.main, .12), color: "primary.main", flexShrink: 0 }}><TranslateRoundedIcon sx={{ fontSize: 28 }} /></Box>
      <Box><Typography variant="h4" sx={{ fontWeight: 750, lineHeight: 1.2 }}>{copy.title}</Typography><Typography variant="body1" color="text.secondary" sx={{ mt: .5 }}>{copy.description}</Typography></Box>
    </Stack>
    <Box sx={{ mt: 4, display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2, 1fr)", md: "repeat(3, 1fr)" }, gap: 3 }}>
      <Card variant="outlined" sx={{ borderRadius: 2, "&:hover": { borderColor: "primary.main", transform: "translateY(-2px)", boxShadow: `0 8px 24px ${alpha(theme.palette.primary.main, .12)}` }, transition: "all .2s" }}><CardActionArea component={Link} href="/tools/english-learner/dictionary" sx={{ p: 3, display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 2 }}>
        <Box sx={{ width: 56, height: 56, display: "grid", placeItems: "center", borderRadius: 2, bgcolor: alpha(theme.palette.primary.main, .1), color: "primary.main" }}><MenuBookRoundedIcon sx={{ fontSize: 32 }} /></Box>
        <Box><Typography variant="h6" sx={{ fontWeight: 600 }}>{t.tools.dictionary.title}</Typography><Typography variant="body2" color="text.secondary" sx={{ mt: .5 }}>{t.tools.dictionary.cardDescription}</Typography></Box>
      </CardActionArea></Card>
      <Card variant="outlined" sx={{ borderRadius: 2, "&:hover": { borderColor: "primary.main", transform: "translateY(-2px)", boxShadow: `0 8px 24px ${alpha(theme.palette.primary.main, .12)}` }, transition: "all .2s" }}><CardActionArea component={Link} href="/tools/english-learner/grammar-checker" sx={{ p: 3, display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 2 }}>
        <Box sx={{ width: 56, height: 56, display: "grid", placeItems: "center", borderRadius: 2, bgcolor: alpha(theme.palette.primary.main, .1), color: "primary.main" }}><SpellcheckRoundedIcon sx={{ fontSize: 32 }} /></Box>
        <Box><Typography variant="h6" sx={{ fontWeight: 600 }}>{copy.grammar.title}</Typography><Typography variant="body2" color="text.secondary" sx={{ mt: .5 }}>{copy.grammar.cardDescription}</Typography></Box>
      </CardActionArea></Card>
      <Card variant="outlined" sx={{ borderRadius: 2, "&:hover": { borderColor: "primary.main", transform: "translateY(-2px)", boxShadow: `0 8px 24px ${alpha(theme.palette.primary.main, .12)}` }, transition: "all .2s" }}><CardActionArea component={Link} href="/tools/english-learner/sentence-practice" sx={{ p: 3, display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 2 }}>
        <Box sx={{ width: 56, height: 56, display: "grid", placeItems: "center", borderRadius: 2, bgcolor: alpha(theme.palette.primary.main, .1), color: "primary.main" }}><SchoolRoundedIcon sx={{ fontSize: 32 }} /></Box>
        <Box><Typography variant="h6" sx={{ fontWeight: 600 }}>{copy.sentencePractice.title}</Typography><Typography variant="body2" color="text.secondary" sx={{ mt: .5 }}>{copy.sentencePractice.cardDescription}</Typography></Box>
      </CardActionArea></Card>
      <Card variant="outlined" sx={{ borderRadius: 2, "&:hover": { borderColor: "primary.main", transform: "translateY(-2px)", boxShadow: `0 8px 24px ${alpha(theme.palette.primary.main, .12)}` }, transition: "all .2s" }}><CardActionArea component={Link} href="/tools/english-learner/ai-center" sx={{ p: 3, display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 2 }}>
        <Box sx={{ width: 56, height: 56, display: "grid", placeItems: "center", borderRadius: 2, bgcolor: alpha(theme.palette.primary.main, .1), color: "primary.main" }}><AutoAwesomeRoundedIcon sx={{ fontSize: 32 }} /></Box>
        <Box><Typography variant="h6" sx={{ fontWeight: 600 }}>{copy.aiCenter.title}</Typography><Typography variant="body2" color="text.secondary" sx={{ mt: .5 }}>{copy.aiCenter.cardDescription}</Typography></Box>
      </CardActionArea></Card>
      <Card variant="outlined" sx={{ borderRadius: 2, "&:hover": { borderColor: "primary.main", transform: "translateY(-2px)", boxShadow: `0 8px 24px ${alpha(theme.palette.primary.main, .12)}` }, transition: "all .2s" }}><CardActionArea component={Link} href="/tools/english-learner/vocabulary-practice" sx={{ p: 3, display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 2 }}>
        <Box sx={{ width: 56, height: 56, display: "grid", placeItems: "center", borderRadius: 2, bgcolor: alpha(theme.palette.primary.main, .1), color: "primary.main" }}><QuizRoundedIcon sx={{ fontSize: 32 }} /></Box>
        <Box><Typography variant="h6" sx={{ fontWeight: 600 }}>{copy.vocabularyDrill.title}</Typography><Typography variant="body2" color="text.secondary" sx={{ mt: .5 }}>{copy.vocabularyDrill.cardDescription}</Typography></Box>
      </CardActionArea></Card>
      <Card variant="outlined" sx={{ borderRadius: 2, "&:hover": { borderColor: "primary.main", transform: "translateY(-2px)", boxShadow: `0 8px 24px ${alpha(theme.palette.primary.main, .12)}` }, transition: "all .2s" }}><CardActionArea component={Link} href="/tools/english-learner/knowledge-points" sx={{ p: 3, display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 2 }}>
        <Box sx={{ width: 56, height: 56, display: "grid", placeItems: "center", borderRadius: 2, bgcolor: alpha(theme.palette.primary.main, .1), color: "primary.main" }}><NoteAltRoundedIcon sx={{ fontSize: 32 }} /></Box>
        <Box>
          <Typography variant="h6" sx={{ fontWeight: 600 }}>{locale === "zh" ? "英语知识点" : "English Knowledge Points"}</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: .5 }}>{locale === "zh" ? "记录英语知识点，让 AI 整理笔记并随机出题。" : "Save English notes and have AI organize them and quiz you."}</Typography>
        </Box>
      </CardActionArea></Card>
    </Box>
  </Box></Box><Footer /></div>;
}
