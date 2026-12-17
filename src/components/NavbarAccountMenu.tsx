"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Avatar, Box, Button, Divider, IconButton, Menu, MenuItem, Typography } from "@mui/material";
import AccountCircleRoundedIcon from "@mui/icons-material/AccountCircleRounded";
import KeyboardArrowDownRoundedIcon from "@mui/icons-material/KeyboardArrowDownRounded";
import LogoutRoundedIcon from "@mui/icons-material/LogoutRounded";
import SettingsRoundedIcon from "@mui/icons-material/SettingsRounded";
import ManageAccountsRoundedIcon from "@mui/icons-material/ManageAccountsRounded";
import StorageRoundedIcon from "@mui/icons-material/StorageRounded";
import LoginRoundedIcon from "@mui/icons-material/LoginRounded";
import PersonAddRoundedIcon from "@mui/icons-material/PersonAddRounded";
import { useAuth } from "@lib/client-api/use-auth";

// CSS stand-in for the former framer-motion spring; the overshoot curve approximates stiffness 420 / damping 22.
const menuEnterSx = {
  "@keyframes navbarMenuEnter": {
    from: { opacity: 0, transform: "translateY(-12px) scale(0.92)" },
    to: { opacity: 1, transform: "none" },
  },
  animation: "navbarMenuEnter 0.35s cubic-bezier(0.34, 1.4, 0.64, 1)",
  "@media (prefers-reduced-motion: reduce)": { animation: "none" },
} as const;

interface Props { homeHref: string; settingsHref: string; accountHref: string; userDataHref: string; homeLabel: string; settingsLabel: string; accountLabel: string; userDataLabel: string; loginLabel: string; registerLabel: string; logoutLabel?: string }

export default function NavbarAccountMenu(props: Props) {
  const { status, isAuthenticated, user, logout } = useAuth();
  const pathname = usePathname();
  const loginHref = `/login?next=${encodeURIComponent(pathname.startsWith("/login") || pathname.startsWith("/register") ? "/user-status" : pathname)}`;
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const open = Boolean(anchorEl);
  const close = () => setAnchorEl(null);
  const handleLogout = () => { close(); void logout(); };
  const trigger = { id: "account-menu-trigger", onClick: (event: React.MouseEvent<HTMLElement>) => setAnchorEl(event.currentTarget), "aria-label": props.accountLabel, "aria-haspopup": "menu" as const, "aria-expanded": open, "aria-controls": open ? "account-menu" : undefined };

  return <>
    {isAuthenticated && user ? <Button {...trigger} size="small" variant="outlined" endIcon={<KeyboardArrowDownRoundedIcon sx={{ fontSize: 18 }} />} title={user.nickname} sx={{ maxWidth: 168, minWidth: 40, height: 36, px: 1.25, textTransform: "none", "& .MuiButton-endIcon": { ml: 0.25 } }}><Box component="span" sx={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{user.nickname}</Box></Button> : <IconButton {...trigger} sx={{ width: 40, height: 40 }}><AccountCircleRoundedIcon /></IconButton>}
    <Menu id="account-menu" anchorEl={anchorEl} open={open} onClose={close} disableScrollLock anchorOrigin={{ vertical: "bottom", horizontal: "left" }} transformOrigin={{ vertical: "top", horizontal: "left" }} slotProps={{ list: { "aria-labelledby": "account-menu-trigger", sx: menuEnterSx }, paper: { sx: { mt: 0.75, minWidth: 185, borderRadius: 2.5, overflow: "hidden" } } }}>
        <MenuItem component={Link} href={props.homeHref} onClick={close} sx={{ gap: 1.5, py: 1.25 }}><Avatar src="/avatar.webp" alt="jadren" sx={{ width: 28, height: 28 }} /><Typography variant="body2" sx={{ fontWeight: 600 }}>{props.homeLabel}</Typography></MenuItem>
        <MenuItem component={Link} href={props.settingsHref} onClick={close} sx={{ gap: 1.5, py: 1.25 }}><SettingsRoundedIcon color="primary" sx={{ fontSize: 25, mx: 0.2 }} /><Typography variant="body2" sx={{ fontWeight: 600 }}>{props.settingsLabel}</Typography></MenuItem>
        {status === "anonymous" && <Divider />}
        {status === "anonymous" && <MenuItem component={Link} href={loginHref} onClick={close} sx={{ gap: 1.5, py: 1.25 }}><LoginRoundedIcon color="primary" sx={{ fontSize: 25, mx: 0.2 }} /><Typography variant="body2" sx={{ fontWeight: 600 }}>{props.loginLabel}</Typography></MenuItem>}
        {status === "anonymous" && <MenuItem component={Link} href="/register" onClick={close} sx={{ gap: 1.5, py: 1.25 }}><PersonAddRoundedIcon color="primary" sx={{ fontSize: 25, mx: 0.2 }} /><Typography variant="body2" sx={{ fontWeight: 600 }}>{props.registerLabel}</Typography></MenuItem>}
        {isAuthenticated && user && <MenuItem component={Link} href={props.userDataHref} onClick={close} sx={{ gap: 1.5, py: 1.25 }}><StorageRoundedIcon color="primary" sx={{ fontSize: 25, mx: 0.2 }} /><Typography variant="body2" sx={{ fontWeight: 600 }}>{props.userDataLabel}</Typography></MenuItem>}
        {isAuthenticated && user && <MenuItem component={Link} href={props.accountHref} onClick={close} sx={{ gap: 1.5, py: 1.25 }}><ManageAccountsRoundedIcon color="primary" sx={{ fontSize: 25, mx: 0.2 }} /><Box sx={{ minWidth: 0 }}><Typography variant="body2" sx={{ fontWeight: 600 }}>{props.accountLabel}</Typography><Typography variant="caption" color="text.secondary" sx={{ display: "block", maxWidth: 130, overflow: "hidden", textOverflow: "ellipsis" }}>{user.nickname}</Typography></Box></MenuItem>}
        {isAuthenticated && user && <Divider />}
        {isAuthenticated && user && <MenuItem onClick={handleLogout} sx={{ gap: 1.5, py: 1.25, color: "error.main" }}><LogoutRoundedIcon sx={{ fontSize: 22, mx: 0.35 }} /><Typography variant="body2" sx={{ fontWeight: 600 }}>{props.logoutLabel ?? "Sign out"}</Typography></MenuItem>}
    </Menu>
  </>;
}
