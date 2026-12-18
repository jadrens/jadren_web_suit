"use client";

import { Box } from "@mui/material";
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
      </Box>
    </Box>
  );
}
