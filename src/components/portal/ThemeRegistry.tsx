"use client";

import { createTheme, ThemeProvider as MuiThemeProvider } from "@mui/material/styles";
import CssBaseline from "@mui/material/CssBaseline";
import { ReactNode } from "react";
import { useTheme } from "@theme/ThemeProvider";

const FONT_FAMILY = 'var(--font-inter), "MiSans", var(--font-nunito), system-ui, -apple-system, sans-serif';

const lightTheme = createTheme({
  palette: {
    mode: "light",
    primary: { main: "#4356d0", light: "#6778e3", dark: "#3040ad" },
    secondary: { main: "#9a6320", light: "#c28a45", dark: "#7a4c16" },
    background: { default: "#f6f8fb", paper: "#ffffff" },
    text: { primary: "#181c24", secondary: "#596273" },
    divider: "#e3e8f0",
    action: { hover: "#edf1f7", selected: "#e2e8f2" },
  },
  typography: {
    fontFamily: FONT_FAMILY,
  },
});

const darkTheme = createTheme({
  palette: {
    mode: "dark",
    primary: { main: "#9db4d4", light: "#b8c5db", dark: "#7a92b8" },
    secondary: { main: "#c9a87c", light: "#d4bc94", dark: "#b08f5f" },
    background: { default: "#1e1e1e", paper: "#2a2a2a" },
    text: { primary: "#e8e4df", secondary: "#d3d3d3" },
    divider: "#3a3a3a",
    action: { hover: "#2f2f2f", selected: "#3a3a3a" },
  },
  typography: {
    fontFamily: FONT_FAMILY,
  },
});

function ThemedApp({ children }: { children: ReactNode }) {
  const { theme } = useTheme();
  const currentTheme = theme === "dark" ? darkTheme : lightTheme;

  return (
    <MuiThemeProvider theme={currentTheme}>
      <CssBaseline />
      {children}
    </MuiThemeProvider>
  );
}

export default function ThemeRegistry({ children }: { children: ReactNode }) {
  return <ThemedApp>{children}</ThemedApp>;
}
