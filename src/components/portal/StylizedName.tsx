"use client";

import { Box, Typography } from "@mui/material";
import { useI18n } from "@lib/i18n/portal";

const PART1_COLORS = [
  "#6bb6eb",
  "#f19595",
  "#9eb5a3",
  "#c49e9e",
  "#b5a3c4",
  "#a3b59e",
];
const PART2_COLORS = [
  "#ec9a5a",
  "#e88b8b",
  "#d9a45b",
  "#9b8378",
  "#e694ad",
];

function CalicoPawIcon() {
  return (
    <Box
      component="svg"
      viewBox="0 0 28 28"
      aria-hidden="true"
      sx={{
        width: { xs: 22, sm: 26, md: 28 },
        height: { xs: 22, sm: 26, md: 28 },
        display: "inline-block",
        verticalAlign: "-0.12em",
        ml: 0.75,
        flexShrink: 0,
        transition: "transform 220ms cubic-bezier(0.2, 0.8, 0.2, 1)",
        "@media (hover: hover) and (pointer: fine)": {
          "&:hover": { transform: "rotate(14deg) scale(1.14)" },
        },
        "@media (prefers-reduced-motion: reduce)": {
          transition: "none",
          "&:hover": { transform: "none" },
        },
      }}
    >
      {/* Cute calico toe beans */}
      <ellipse cx="7.2" cy="10.6" rx="2.6" ry="3.3" transform="rotate(-18 7.2 10.6)" fill="#ec9a5a" />
      <ellipse cx="14" cy="7.8" rx="2.7" ry="3.4" fill="#9b8378" />
      <ellipse cx="20.8" cy="10.6" rx="2.6" ry="3.3" transform="rotate(18 20.8 10.6)" fill="#e8b878" />
      {/* Main paw pad */}
      <path
        d="M14 12.8c-3.8 0-6.6 2.8-6.6 5.9 0 2.1 1.7 3.5 3.7 3.5 1.1 0 2-.4 2.9-.4s1.8.4 2.9.4c2 0 3.7-1.4 3.7-3.5 0-3.1-2.8-5.9-6.6-5.9z"
        fill="#f0a390"
      />
    </Box>
  );
}

export default function StylizedName() {
  const { t } = useI18n();

  const renderText = (text: string, colors: string[], keyPrefix: string) => {
    return Array.from(text).map((char, i) => {
      const color = colors[i % colors.length];
      if (char === " ") {
        return (
          <span key={`${keyPrefix}-${i}`} style={{ whiteSpace: "pre" }}>
            {" "}
          </span>
        );
      }
      return (
        <Box
          component="span"
          key={`${keyPrefix}-${i}`}
          sx={{
            display: "inline-block",
            color,
            fontFamily:
              "var(--font-nunito), 'Product Sans', 'MiSans', 'Inter', system-ui, sans-serif",
            fontWeight: 700,
            fontSize: "inherit",
            transition: "transform 180ms cubic-bezier(0.2, 0.8, 0.2, 1)",
            "@media (hover: hover) and (pointer: fine)": {
              "&:hover": { transform: "translateY(-4px)" },
            },
            "@media (prefers-reduced-motion: reduce)": {
              transition: "none",
              "&:hover": { transform: "none" },
            },
          }}
        >
          {char}
        </Box>
      );
    });
  };

  return (
    <Box
      sx={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        textAlign: "center",
        gap: 1.75,
      }}
    >
      <Box
        component="h1"
        sx={{
          m: 0,
          display: "inline-flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "center",
          fontSize: { xs: "1.8rem", sm: "2.25rem", md: "2.6rem" },
          lineHeight: 1.25,
          letterSpacing: "0.02em",
        }}
      >
        <span>
          {renderText(t.stylizedName.part1, PART1_COLORS, "p1")}
          {renderText(t.stylizedName.part2, PART2_COLORS, "p2")}
        </span>
        <CalicoPawIcon />
      </Box>

      <Typography
        component="p"
        sx={{
          m: 0,
          display: "inline-flex",
          alignItems: "center",
          gap: 1,
          px: 2.25,
          py: 0.65,
          borderRadius: "999px",
          fontSize: { xs: "0.92rem", sm: "1rem" },
          fontWeight: 500,
          letterSpacing: "0.03em",
          color: "text.secondary",
          fontFamily:
            "var(--font-nunito), 'MiSans', var(--font-inter), system-ui, sans-serif",
          bgcolor: "rgba(236, 154, 90, 0.09)",
          border: "1px solid rgba(236, 154, 90, 0.22)",
          backdropFilter: "blur(6px)",
          "html[data-theme='dark'] &": {
            bgcolor: "rgba(236, 154, 90, 0.12)",
            borderColor: "rgba(236, 154, 90, 0.26)",
          },
        }}
      >
        <Box component="span" aria-hidden="true" sx={{ color: "#ec9a5a", fontSize: "0.85em" }}>
          ✦
        </Box>
        <span>{t.stylizedName.subtitle}</span>
        <Box component="span" aria-hidden="true" sx={{ color: "#f0a390", fontSize: "0.85em" }}>
          ✦
        </Box>
      </Typography>
    </Box>
  );
}
