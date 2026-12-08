"use client";

import Link from "next/link";
import { Button, type SxProps, type Theme } from "@mui/material";
import ArrowBackRoundedIcon from "@mui/icons-material/ArrowBackRounded";
import { useI18n } from "@lib/i18n/app";

export default function BackToEnglishLearner({ sx }: { sx?: SxProps<Theme> }) {
  const { locale } = useI18n();
  return (
    <Button component={Link} href="/tools/english-learner" size="small" startIcon={<ArrowBackRoundedIcon />} sx={[{ color: "text.secondary" }, ...(Array.isArray(sx) ? sx : [sx])]}>
      {locale === "zh" ? "返回英语学习" : "Back to English Learners"}
    </Button>
  );
}
