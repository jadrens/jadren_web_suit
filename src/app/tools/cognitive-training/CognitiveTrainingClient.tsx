"use client";

import Link from "next/link";
import { alpha, Box, Button, Card, CardActionArea, Chip, Stack, Typography, useTheme } from "@mui/material";
import ArrowBackRoundedIcon from "@mui/icons-material/ArrowBackRounded";
import GridOnRoundedIcon from "@mui/icons-material/GridOnRounded";
import GridViewRoundedIcon from "@mui/icons-material/GridViewRounded";
import LayersRoundedIcon from "@mui/icons-material/LayersRounded";
import PaletteRoundedIcon from "@mui/icons-material/PaletteRounded";
import PinRoundedIcon from "@mui/icons-material/PinRounded";
import PsychologyRoundedIcon from "@mui/icons-material/PsychologyRounded";
import Footer from "@components/ui/layout/Footer";
import { useI18n } from "@lib/i18n/app";
import { cognitiveTrainingTranslations } from "@lib/i18n/cognitive-training";
import { useDocumentTitle } from "@hooks/app/useDocumentTitle";

export default function CognitiveTrainingClient() {
  const { locale } = useI18n();
  const theme = useTheme();
  const copy = cognitiveTrainingTranslations[locale].hub;
  useDocumentTitle(copy.title);

  const exercises = [
    {
      key: "digitSpan",
      href: "/tools/cognitive-training/digit-span",
      title: copy.digitSpan.title,
      description: copy.digitSpan.cardDescription,
      badge: copy.digitSpan.badge,
      color: "primary" as const,
      icon: <PinRoundedIcon sx={{ fontSize: 32 }} />,
    },
    {
      key: "nBack",
      href: "/tools/cognitive-training/n-back",
      title: copy.nBack.title,
      description: copy.nBack.cardDescription,
      badge: copy.nBack.badge,
      color: "secondary" as const,
      icon: <LayersRoundedIcon sx={{ fontSize: 32 }} />,
    },
    {
      key: "stroop",
      href: "/tools/cognitive-training/stroop",
      title: copy.stroop.title,
      description: copy.stroop.cardDescription,
      badge: copy.stroop.badge,
      color: "warning" as const,
      icon: <PaletteRoundedIcon sx={{ fontSize: 32 }} />,
    },
    {
      key: "schulteGrid",
      href: "/tools/cognitive-training/schulte-grid",
      title: copy.schulteGrid.title,
      description: copy.schulteGrid.cardDescription,
      badge: copy.schulteGrid.badge,
      color: "success" as const,
      icon: <GridOnRoundedIcon sx={{ fontSize: 32 }} />,
    },
    {
      key: "spatialSpan",
      href: "/tools/cognitive-training/spatial-span",
      title: copy.spatialSpan.title,
      description: copy.spatialSpan.cardDescription,
      badge: copy.spatialSpan.badge,
      color: "info" as const,
      icon: <GridViewRoundedIcon sx={{ fontSize: 32 }} />,
    },
  ];

  return (
    <div className="page-below-navbar flex flex-col">
      <Box component="main" sx={{ flex: 1, px: { xs: 2, sm: 3 }, py: { xs: 4, sm: 6 } }}>
        <Box sx={{ maxWidth: 960, mx: "auto" }}>
          <Button
            component={Link}
            href="/tools"
            size="small"
            startIcon={<ArrowBackRoundedIcon />}
            sx={{ mb: 2, color: "text.secondary" }}
          >
            {copy.backToTools}
          </Button>

          <Stack direction="row" spacing={1.75} sx={{ alignItems: "center", mb: 1 }}>
            <Box
              sx={{
                width: 48,
                height: 48,
                display: "grid",
                placeItems: "center",
                borderRadius: 2.5,
                bgcolor: alpha(theme.palette.primary.main, 0.12),
                color: "primary.main",
                flexShrink: 0,
              }}
            >
              <PsychologyRoundedIcon sx={{ fontSize: 28 }} />
            </Box>
            <Box>
              <Typography variant="h4" sx={{ fontWeight: 750, lineHeight: 1.2 }}>
                {copy.title}
              </Typography>
              <Typography variant="body1" color="text.secondary" sx={{ mt: 0.5 }}>
                {copy.subtitle}
              </Typography>
            </Box>
          </Stack>

          <Box
            aria-label={copy.sectionLabel}
            sx={{
              mt: 4,
              display: "grid",
              gridTemplateColumns: { xs: "1fr", sm: "repeat(2, 1fr)", md: "repeat(3, 1fr)" },
              gap: 2.5,
            }}
          >
            {exercises.map((exercise) => {
              const accent = theme.palette[exercise.color].main;
              return (
                <Card
                  key={exercise.key}
                  variant="outlined"
                  sx={{
                    borderRadius: 3,
                    transition: "all .2s ease",
                    "&:hover": {
                      borderColor: accent,
                      transform: "translateY(-2px)",
                      boxShadow: `0 8px 24px ${alpha(accent, 0.16)}`,
                    },
                  }}
                >
                  <CardActionArea
                    component={Link}
                    href={exercise.href}
                    sx={{
                      p: 3,
                      height: "100%",
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "flex-start",
                      gap: 2,
                    }}
                  >
                    <Stack direction="row" sx={{ width: "100%", alignItems: "center", justifyContent: "space-between", gap: 1 }}>
                      <Box
                        sx={{
                          width: 56,
                          height: 56,
                          display: "grid",
                          placeItems: "center",
                          borderRadius: 2,
                          bgcolor: alpha(accent, 0.12),
                          color: accent,
                          flexShrink: 0,
                        }}
                      >
                        {exercise.icon}
                      </Box>
                      <Chip size="small" label={exercise.badge} color={exercise.color} variant="outlined" sx={{ fontWeight: 600 }} />
                    </Stack>
                    <Box>
                      <Typography variant="h6" sx={{ fontWeight: 650 }}>
                        {exercise.title}
                      </Typography>
                      <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75, lineHeight: 1.6 }}>
                        {exercise.description}
                      </Typography>
                    </Box>
                  </CardActionArea>
                </Card>
              );
            })}
          </Box>
        </Box>
      </Box>
      <Footer />
    </div>
  );
}
