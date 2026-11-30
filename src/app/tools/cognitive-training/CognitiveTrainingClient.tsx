"use client";

import Link from "next/link";
import { alpha, Box, Button, Card, CardActionArea, Chip, Stack, Typography, useTheme } from "@mui/material";
import ArrowBackRoundedIcon from "@mui/icons-material/ArrowBackRounded";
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
      icon: <PinRoundedIcon sx={{ fontSize: 32 }} />,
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
            {exercises.map((exercise) => (
              <Card
                key={exercise.key}
                variant="outlined"
                sx={{
                  borderRadius: 3,
                  transition: "all .2s ease",
                  "&:hover": {
                    borderColor: "primary.main",
                    transform: "translateY(-2px)",
                    boxShadow: `0 8px 24px ${alpha(theme.palette.primary.main, 0.14)}`,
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
                  <Stack direction="row" sx={{ width: "100%", alignItems: "center", justifyContent: "space-between" }}>
                    <Box
                      sx={{
                        width: 56,
                        height: 56,
                        display: "grid",
                        placeItems: "center",
                        borderRadius: 2,
                        bgcolor: alpha(theme.palette.primary.main, 0.1),
                        color: "primary.main",
                      }}
                    >
                      {exercise.icon}
                    </Box>
                    <Chip size="small" label={exercise.badge} color="primary" variant="outlined" sx={{ fontWeight: 600 }} />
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
            ))}
          </Box>

          <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 4 }}>
            {copy.moreHint}
          </Typography>
        </Box>
      </Box>
      <Footer />
    </div>
  );
}
