"use client";

import { useState, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  AppBar,
  Toolbar,
  Typography,
  Button,
  Box,
  IconButton,
  Avatar,
  Drawer,
  List,
  ListItem,
  ListItemButton,
  ListItemText,
  useTheme,
} from "@mui/material";
import MenuIcon from "@mui/icons-material/Menu";
import CloseIcon from "@mui/icons-material/Close";
import HomeIcon from "@mui/icons-material/Home";
import BuildIcon from "@mui/icons-material/Build";
import ArticleIcon from "@mui/icons-material/Article";
import PersonIcon from "@mui/icons-material/Person";
import ThemeToggle from "../navigation/ThemeToggle";
import LocaleSwitcher from "../navigation/LocaleSwitcher";
import { useI18n } from "@lib/i18n/app";
import { alpha } from "@mui/material";
import React from "react";
import NavbarAccountMenu from "@components/NavbarAccountMenu";
import { useSiteUrl } from "@lib/site-url";
import { useResponsiveNav } from "@hooks/useResponsiveNav";
import { useAuth } from "@lib/client-api/use-auth";

export default function Navbar() {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const navContentRef = useRef<HTMLDivElement>(null);
  const accountRef = useRef<HTMLDivElement>(null);
  const pathname = usePathname();

  const theme = useTheme();
  const { t, locale } = useI18n();
  const { isAuthenticated, user } = useAuth();
  const settingsUrl = useSiteUrl("main", "/settings");
  const collapsed = useResponsiveNav(toolbarRef, navContentRef, accountRef);

  const navItems = [
    { key: "home", href: "/" },
    { key: "tools", href: "/tools" },
    { key: "blog", href: `/blog/${locale}` },
    { key: "about", href: "/about" },
  ] as const;
  const isCurrent = (key: typeof navItems[number]["key"], href: string) =>
    key === "blog" ? pathname === "/blog" || pathname.startsWith("/blog/") :
      href === "/" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <>
      <AppBar
        position="sticky"
        color="default"
        elevation={0}
        sx={{
          top: 0,
          zIndex: (currentTheme) => currentTheme.zIndex.appBar,
          borderBottom: 1,
          borderColor: "divider",
          backdropFilter: "blur(8px)",
          WebkitBackdropFilter: "blur(8px)",
          backgroundColor: alpha(theme.palette.background.default, 0.82),
        }}
      >
        <Toolbar ref={toolbarRef} sx={{ px: { xs: 2, sm: 4 }, display: "flex", flexDirection: "row", alignItems: "center", gap: 1 }}>
          <Box ref={accountRef} sx={{ flexShrink: 0 }}>
            <NavbarAccountMenu homeHref="/" settingsHref={settingsUrl} accountHref="/user-status" userDataHref="/user-data" homeLabel={t.nav.home} settingsLabel={t.nav.settings} accountLabel={t.nav.account} userDataLabel={t.nav.userData} loginLabel={t.auth.statusPage.login} registerLabel={t.nav.register} logoutLabel={t.auth.statusPage.logout} />
          </Box>

          {/* Mobile layout */}
          {collapsed && (
            <Box sx={{ display: "flex", alignItems: "center", justifyContent: "flex-end", flexGrow: 1, gap: 1 }}>
              <LocaleSwitcher />
              <ThemeToggle />
              <IconButton
                onClick={() => setDrawerOpen(true)}
                aria-label={t.nav.menu}
                aria-expanded={drawerOpen}
                aria-controls={drawerOpen ? "mobile-navigation" : undefined}
              >
                <MenuIcon />
              </IconButton>
            </Box>
          )}
            {/* Keep an intrinsic-width row mounted so resizing and locale changes
                can expand the navigation again after it has collapsed. */}
            <Box ref={navContentRef} component="nav" aria-label={t.nav.menu} aria-hidden={collapsed || undefined} inert={collapsed} sx={{ display: "flex", gap: 1, alignItems: "center", ml: "auto", flexShrink: 0, width: "max-content", whiteSpace: "nowrap", ...(collapsed && { position: "absolute", right: 0, visibility: "hidden", pointerEvents: "none" }) }}>
              {navItems.map((item) => (
                <Button
                  key={item.href}
                  component={Link}
                  href={item.href}
                  size="small"
                  aria-current={isCurrent(item.key, item.href) ? "page" : undefined}
                  variant={isCurrent(item.key, item.href) ? "outlined" : "text"}
                  sx={{
                    transition: "background-color 150ms ease, color 150ms ease, border-color 150ms ease",
                    // Override the global gold `a:hover` and MUI's faint 4% tint so hover reads clearly.
                    "&:hover, &:focus-visible": {
                      color: theme.palette.mode === "dark" ? "primary.light" : "primary.dark",
                      bgcolor: alpha(theme.palette.primary.main, theme.palette.mode === "dark" ? 0.2 : 0.16),
                      borderColor: "primary.main",
                    },
                  }}
                >
                  {t.nav[item.key as keyof typeof t.nav]}
                </Button>
              ))}

              <LocaleSwitcher />
              <ThemeToggle />
            </Box>
        </Toolbar>
      </AppBar>

      {/* Mobile Drawer */}
      <Drawer
        id="mobile-navigation"
        anchor="right"
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        sx={{
          "& .MuiDrawer-paper": {
            width: "100%",
            maxWidth: 320,
            borderRadius: "16px 0 0 16px",
            bgcolor: "background.default",
          },
          "& .MuiBackdrop-root": {
            backgroundColor: "rgba(0,0,0,0.5)",
            backdropFilter: "blur(4px)",
          },
        }}
      >
        <Box
          sx={{
            display: "flex",
            flexDirection: "column",
            height: "100%",
            pt: 2,
          }}
        >
          {/* Drawer header */}
          <Box
            sx={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              px: 3,
              pb: 2,
              borderBottom: 1,
              borderColor: "divider",
            }}
          >
            <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, minWidth: 0 }}>
              <Avatar
                src="/avatar.webp"
                alt={isAuthenticated && user ? user.nickname : "jadren"}
                sx={{ width: 44, height: 44 }}
              />
              <Box sx={{ minWidth: 0 }}>
                <Typography variant="subtitle1" noWrap sx={{ fontWeight: 600, lineHeight: 1.2 }}>
                  {isAuthenticated && user ? user.nickname : "jadren"}
                </Typography>
                {isAuthenticated && user?.email && (
                  <Typography variant="caption" color="text.secondary" noWrap sx={{ display: "block" }}>
                    {user.email}
                  </Typography>
                )}
              </Box>
            </Box>
            <IconButton onClick={() => setDrawerOpen(false)} aria-label={locale === "zh" ? "关闭菜单" : "Close menu"} size="small">
              <CloseIcon />
            </IconButton>
          </Box>

          {/* Navigation items */}
          <List aria-label={t.nav.menu} sx={{ px: 2, flex: 1 }}>
            {navItems.map((item, index) => {
              const icons = [<HomeIcon key="home" />, <BuildIcon key="tools" />, <ArticleIcon key="blog" />, <PersonIcon key="about" />];
              return (
                <ListItem key={item.href} disablePadding sx={{ mb: 0.5 }}>
                  <ListItemButton
                    component={Link}
                    href={item.href}
                    onClick={() => setDrawerOpen(false)}
                    selected={isCurrent(item.key, item.href)}
                    aria-current={isCurrent(item.key, item.href) ? "page" : undefined}
                    sx={{
                      borderRadius: 2,
                      py: 1.5,
                      "&:hover": {
                        bgcolor: alpha(theme.palette.primary.main, 0.08),
                      },
                    }}
                  >
                    <Box
                      sx={{
                        display: "flex",
                        alignItems: "center",
                        gap: 2,
                        width: "100%",
                      }}
                    >
                      <Box
                        sx={{
                          width: 40,
                          height: 40,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          borderRadius: 1.5,
                          bgcolor: alpha(theme.palette.primary.main, 0.08),
                          color: "primary.main",
                        }}
                      >
                        {React.cloneElement(icons[index], { sx: { fontSize: 20 } })}
                      </Box>
                      <ListItemText
                        primary={t.nav[item.key as keyof typeof t.nav]}
                        sx={{ fontWeight: 500 }}
                      />
                    </Box>
                  </ListItemButton>
                </ListItem>
              );
            })}
          </List>
        </Box>
      </Drawer>
    </>
  );
}
