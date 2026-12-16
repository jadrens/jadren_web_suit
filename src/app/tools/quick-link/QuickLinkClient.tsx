"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent, type MouseEvent } from "react";
import Link from "next/link";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Link as MuiLink,
  Menu,
  MenuItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { toast } from "@components/ui/feedback/toast";
import AddLinkRoundedIcon from "@mui/icons-material/AddLinkRounded";
import BlockRoundedIcon from "@mui/icons-material/BlockRounded";
import ContentCopyRoundedIcon from "@mui/icons-material/ContentCopyRounded";
import DeleteOutlineRoundedIcon from "@mui/icons-material/DeleteOutlineRounded";
import EditRoundedIcon from "@mui/icons-material/EditRounded";
import LoginRoundedIcon from "@mui/icons-material/LoginRounded";
import MoreVertRoundedIcon from "@mui/icons-material/MoreVertRounded";
import Footer from "@components/ui/layout/Footer";
import { ShowNavbarLoginStatus } from "@components/ui/layout/NavbarLoginStatus";
import { useDocumentTitle } from "@hooks/app/useDocumentTitle";
import { useAutoRefresh } from "@hooks/app/useAutoRefresh";
import { createRequestGate } from "@components/ui/auth/request-gate";
import { createListRequestGuard } from "@hooks/app/list-request-guard";
import { authSession } from "@lib/client-api/session";
import { useAuth } from "@lib/client-api/use-auth";
import { ApiError, quickLinksApi, type QuickLink } from "@lib/client-api";
import { useI18n } from "@lib/i18n/app";

const QUICK_LINK_BASE_URL = "https://koi.ci/s/";
const SHORT_NAME_PATTERN = /^[A-Za-z0-9]{1,64}$/;
const URGENT_WINDOW_MS = 30 * 60_000;

function formatDate(value: string, locale: "en" | "zh") {
  return new Intl.DateTimeFormat(locale === "zh" ? "zh-CN" : "en-US", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function validTargetUrl(value: string) {
  try {
    const url = new URL(value.trim());
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function toDateTimeLocal(value: string) {
  const date = new Date(value);
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return localDate.toISOString().slice(0, 16);
}

interface EditDraft {
  link: QuickLink;
  targetUrl: string;
  note: string;
  expiresAt: string;
}

export default function QuickLinkClient() {
  const auth = useAuth();
  return <AccountView key={auth.user?.userId ?? "anonymous"} auth={auth} />;
}

function AccountView({ auth }: { auth: ReturnType<typeof useAuth> }) {
  const { t, locale } = useI18n();
  const copy = t.tools.quickLink;
  const { status, isAuthenticated, user } = auth;
  const accountId = user?.userId;
  const mounted = useRef(false);
  const initialized = useRef(false);
  const mutationGate = useRef(createRequestGate());
  const [mutationPending, setMutationPending] = useState(false);
  const beginMutation = useCallback(() => {
    const release = mutationGate.current.acquire();
    if (!release) return null;
    setMutationPending(true);
    return () => { release(); if (mounted.current) setMutationPending(false); };
  }, []);
  const listGuard = useRef(createListRequestGuard(accountId, () => authSession.getSnapshot().user?.userId));
  const isCurrent = useCallback(() => mounted.current && !!accountId && authSession.getSnapshot().user?.userId === accountId, [accountId]);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useDocumentTitle(copy.title);

  const [links, setLinks] = useState<QuickLink[]>([]);
  const [shortName, setShortName] = useState("");
  const [targetUrl, setTargetUrl] = useState("");
  const [note, setNote] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const [selectedLink, setSelectedLink] = useState<QuickLink | null>(null);
  const [editDraft, setEditDraft] = useState<EditDraft | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [refreshedAt, setRefreshedAt] = useState(0);

  const loadLinks = useCallback(async (showLoading = true) => {
    const request = listGuard.current.begin();
    const foregroundRequest = showLoading ? listGuard.current.beginForeground() : null;
    if (showLoading) setLoading(true);
    // Background refreshes run every 30 s; only clear a previous load failure,
    // never the error of an action the user has not seen yet.
    setError((current) => (current === copy.loadFailed ? null : current));
    try {
      const response = await quickLinksApi.list();
      if (!isCurrent() || !listGuard.current.isCurrent(request)) return;
      setLinks(response.links);
      setRefreshedAt(Date.now());
    } catch {
      if (isCurrent() && listGuard.current.isCurrent(request)) setError(copy.loadFailed);
    } finally {
      if (foregroundRequest !== null && isCurrent() && listGuard.current.isLatestForeground(foregroundRequest)) setLoading(false);
    }
  }, [copy.loadFailed, isCurrent]);

  const initialLoad = useRef(loadLinks);
  useEffect(() => { initialLoad.current = loadLinks; }, [loadLinks]);
  useEffect(() => {
    if (!(isAuthenticated) || initialized.current) return;
    const timer = window.setTimeout(() => {
      initialized.current = true;
      void initialLoad.current();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [isAuthenticated]);

  useAutoRefresh(
    () => loadLinks(false),
    isAuthenticated
  );

  function replaceLink(updated: QuickLink) {
    setLinks((current) =>
      current.map((linkItem) =>
        linkItem.shortName === updated.shortName ? updated : linkItem
      )
    );
  }

  function closeCreateDialog() {
    if (creating) return;
    setCreateOpen(false);
    setCreateError(null);
  }

  async function createLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalizedName = shortName.trim();
    setCreateError(null);

    if (!SHORT_NAME_PATTERN.test(normalizedName)) {
      setCreateError(copy.invalidShortName);
      return;
    }
    if (!validTargetUrl(targetUrl)) {
      setCreateError(copy.invalidTargetUrl);
      return;
    }
    if (note.length > 255) {
      setCreateError(copy.invalidNote);
      return;
    }

    const expiration = new Date(expiresAt);
    if (
      !expiresAt ||
      !Number.isFinite(expiration.getTime()) ||
      expiration.getTime() <= Date.now()
    ) {
      setCreateError(copy.invalidExpiration);
      return;
    }

    const release = beginMutation();
    if (!release) return;
    setCreating(true);
    try {
      const response = await quickLinksApi.create({
        shortName: normalizedName,
        targetUrl: targetUrl.trim(),
        note: note.trim() || null,
        expiresAt: expiration.toISOString(),
      });
      if (!isCurrent()) return;
      listGuard.current.invalidate();
      setLinks((current) => [response.link, ...current.filter((item) => item.shortName !== response.link.shortName)]);
      setRefreshedAt(Date.now());
      setShortName("");
      setTargetUrl("");
      setNote("");
      setExpiresAt("");
      setCreateError(null);
      setCreateOpen(false);
    } catch (requestError) {
      if (isCurrent()) setCreateError(
        requestError instanceof ApiError && requestError.code === "quick_link_exists"
          ? copy.nameExists
          : requestError instanceof ApiError && requestError.code === "invalid_short_name"
            ? copy.invalidShortName
            : requestError instanceof ApiError && requestError.code === "invalid_target_url"
              ? copy.invalidTargetUrl
              : copy.createFailed
      );
    } finally {
      if (isCurrent()) setCreating(false);
      release();
    }
  }

  async function copyLink(shortNameToCopy: string) {
    try {
      await navigator.clipboard.writeText(`${QUICK_LINK_BASE_URL}${shortNameToCopy}`);
      if (isCurrent()) toast.success(copy.copied);
    } catch {
      if (isCurrent()) toast.error(copy.copyFailed);
    }
  }

  function openMenu(event: MouseEvent<HTMLElement>, linkItem: QuickLink) {
    setMenuAnchor(event.currentTarget);
    setSelectedLink(linkItem);
  }

  function closeMenu() {
    setMenuAnchor(null);
  }

  function openEditor() {
    if (!selectedLink) return;
    setEditDraft({
      link: selectedLink,
      targetUrl: selectedLink.targetUrl,
      note: selectedLink.note ?? "",
      expiresAt: toDateTimeLocal(selectedLink.expiresAt),
    });
    setEditError(null);
    closeMenu();
  }

  async function saveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editDraft) return;
    setEditError(null);

    if (!validTargetUrl(editDraft.targetUrl)) {
      setEditError(copy.invalidTargetUrl);
      return;
    }
    if (editDraft.note.length > 255) {
      setEditError(copy.invalidNote);
      return;
    }

    let nextExpiration: string | undefined;
    const originalExpiration = toDateTimeLocal(editDraft.link.expiresAt);
    if (editDraft.expiresAt !== originalExpiration) {
      const parsed = new Date(editDraft.expiresAt);
      if (
        !Number.isFinite(parsed.getTime()) ||
        parsed.getTime() <= new Date(editDraft.link.expiresAt).getTime() ||
        parsed.getTime() <= Date.now()
      ) {
        setEditError(copy.extensionInvalid);
        return;
      }
      nextExpiration = parsed.toISOString();
    }

    const release = beginMutation();
    if (!release) return;
    setSaving(true);
    try {
      const response = await quickLinksApi.update(editDraft.link.shortName, {
        targetUrl: editDraft.targetUrl.trim(),
        note: editDraft.note.trim() || null,
        ...(nextExpiration ? { expiresAt: nextExpiration } : {}),
      });
      if (!isCurrent()) return;
      listGuard.current.invalidate();
      replaceLink(response.link);
      setRefreshedAt(Date.now());
      setEditDraft(null);
      toast.success(copy.updated);
    } catch (requestError) {
      if (isCurrent()) setEditError(
        requestError instanceof ApiError && requestError.code === "invalid_target_url"
          ? copy.invalidTargetUrl
          : requestError instanceof ApiError && requestError.code === "expiration_not_extended"
            ? copy.extensionInvalid
            : copy.updateFailed
      );
    } finally {
      if (isCurrent()) setSaving(false);
      release();
    }
  }

  async function disableSelected() {
    const linkItem = selectedLink;
    closeMenu();
    if (!linkItem || !window.confirm(copy.disableConfirm)) return;
    const release = beginMutation();
    if (!release) return;
    setError(null);
    try {
      const response = await quickLinksApi.update(linkItem.shortName, {
        disable: true,
      });
      if (!isCurrent()) return;
      listGuard.current.invalidate();
      replaceLink(response.link);
      setRefreshedAt(Math.max(Date.now(), new Date(response.link.expiresAt).getTime()));
      toast.success(copy.disabled);
    } catch {
      if (isCurrent()) setError(copy.updateFailed);
    } finally { release(); }
  }

  async function deleteSelected() {
    const linkItem = selectedLink;
    closeMenu();
    if (!linkItem || !window.confirm(copy.deleteConfirm)) return;
    const release = beginMutation();
    if (!release) return;
    setError(null);
    try {
      await quickLinksApi.delete(linkItem.shortName);
      if (!isCurrent()) return;
      listGuard.current.invalidate();
      setLinks((current) =>
        current.filter((item) => item.shortName !== linkItem.shortName)
      );
      toast.success(copy.deleted);
    } catch {
      if (isCurrent()) setError(copy.deleteFailed);
    } finally { release(); }
  }

  const authIsLoading = status === "uninitialized" || status === "refreshing";

  return (
    <div className="page-below-navbar flex flex-col">
      <ShowNavbarLoginStatus />
      <Box
        component="main"
        sx={{ flex: 1, width: "100%", maxWidth: 920, mx: "auto", px: 2, py: 6 }}
      >
        {authIsLoading ? (
          <Stack spacing={2} sx={{ py: 8, alignItems: "center" }}>
            <CircularProgress />
            <Typography color="text.secondary">{copy.loading}</Typography>
          </Stack>
        ) : !isAuthenticated ? (
          <Card elevation={0} sx={{ maxWidth: 560, mx: "auto", border: 1, borderColor: "divider", borderRadius: 2.5 }}>
            <CardContent sx={{ p: { xs: 3, sm: 4 }, textAlign: "center" }}>
              <LoginRoundedIcon color="primary" sx={{ fontSize: 40, mb: 1.5 }} />
              <Typography variant="h6" sx={{ fontWeight: 700, mb: 1 }}>
                {copy.loginTitle}
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 2.5 }}>
                {copy.loginDescription}
              </Typography>
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ justifyContent: "center" }}>
                <Button
                  component={Link}
                  href="/login?next=%2Ftools%2Fquick-link"
                  variant="contained"
                >
                  {copy.login}
                </Button>
                <Button component={Link} href="/register" variant="outlined">{copy.register}</Button>
              </Stack>
            </CardContent>
          </Card>
        ) : (
          <Stack spacing={2.5}>
            {error ? <Alert severity="error" onClose={() => setError(null)}>{error}</Alert> : null}
            <Button disabled={mutationPending} startIcon={<AddLinkRoundedIcon />} variant="contained" onClick={() => { setCreateError(null); setCreateOpen(true); }} sx={{ alignSelf: "flex-start" }}>{copy.createTitle}</Button>

            <Box>
              <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 1 }}>{copy.listTitle}</Typography>
              {loading ? (
                <Stack direction="row" spacing={1.5} sx={{ py: 3, alignItems: "center" }}>
                  <CircularProgress size={20} />
                  <Typography variant="body2" color="text.secondary">{copy.loading}</Typography>
                </Stack>
              ) : links.length === 0 ? (
                <Alert severity="info">{copy.empty}</Alert>
              ) : (
                <TableContainer component={Card} elevation={0} sx={{ border: 1, borderColor: "divider", borderRadius: 2.5 }}>
                  <Table size="small" sx={{ minWidth: 760, tableLayout: "fixed" }}>
                    <TableHead>
                      <TableRow>
                        <TableCell sx={{ width: 190 }}>{copy.shortName}</TableCell>
                        <TableCell>{copy.targetUrl} / {copy.note}</TableCell>
                        <TableCell align="right" sx={{ width: 72 }}>{copy.visits}</TableCell>
                        <TableCell sx={{ width: 160 }}>{copy.expiresAt}</TableCell>
                        <TableCell align="right" sx={{ width: 92 }}>{copy.actions}</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {links.map((quickLink) => {
                        const url = `${QUICK_LINK_BASE_URL}${quickLink.shortName}`;
                        const remainingMs = new Date(quickLink.expiresAt).getTime() - refreshedAt;
                        const expired = remainingMs <= 0;
                        const expiringSoon = !expired && remainingMs < URGENT_WINDOW_MS;
                        return (
                          <TableRow key={quickLink.shortName} hover>
                            <TableCell>
                              <MuiLink href={url} target="_blank" rel="noopener noreferrer" sx={{ display: "block", overflow: "hidden", fontWeight: 700, textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                {quickLink.shortName}
                              </MuiLink>
                              <Typography variant="caption" color="text.secondary">{formatDate(quickLink.createdAt, locale)}</Typography>
                            </TableCell>
                            <TableCell sx={{ minWidth: 0 }}>
                              <MuiLink href={quickLink.targetUrl} target="_blank" rel="noopener noreferrer" color="text.primary" sx={{ display: "block", overflow: "hidden", fontSize: "0.8125rem", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                {quickLink.targetUrl}
                              </MuiLink>
                              <Typography variant="caption" color="text.secondary" title={quickLink.note ?? undefined} sx={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                {quickLink.note || copy.noNote}
                              </Typography>
                            </TableCell>
                            <TableCell align="right" sx={{ fontWeight: 700 }}>{quickLink.clickCount}</TableCell>
                            <TableCell>
                              <Typography variant="caption" color={expiringSoon ? "error.main" : undefined} sx={{ display: "block", fontWeight: expiringSoon ? 700 : undefined }}>{formatDate(quickLink.expiresAt, locale)}</Typography>
                              <Chip size="small" label={expired ? copy.expired : expiringSoon ? copy.expiringSoon : copy.active} color={expiringSoon ? "error" : expired ? "default" : "success"} sx={{ height: 20, mt: 0.25 }} />
                            </TableCell>
                            <TableCell align="right">
                              <Tooltip title={copy.copy}>
                                <IconButton size="small" onClick={() => void copyLink(quickLink.shortName)} aria-label={copy.copy}>
                                  <ContentCopyRoundedIcon fontSize="small" />
                                </IconButton>
                              </Tooltip>
                              <IconButton disabled={mutationPending} size="small" onClick={(event) => openMenu(event, quickLink)} aria-label={copy.actions}>
                                <MoreVertRoundedIcon fontSize="small" />
                              </IconButton>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </TableContainer>
              )}
            </Box>
          </Stack>
        )}
      </Box>

      <Dialog open={createOpen} onClose={closeCreateDialog} fullWidth maxWidth="sm">
        <Box component="form" onSubmit={createLink} noValidate>
          <DialogTitle>{copy.createTitle}</DialogTitle>
          <DialogContent sx={{ pointerEvents: mutationPending ? "none" : undefined }}>
            <fieldset disabled={mutationPending} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
            <Stack spacing={2} sx={{ pt: 1 }}>
              {createError ? <Alert severity="error" onClose={() => setCreateError(null)}>{createError}</Alert> : null}
              <TextField
                label={copy.shortName}
                value={shortName}
                onChange={(event) => setShortName(event.target.value.replace(/[^A-Za-z0-9]/g, "").slice(0, 64))}
                helperText={copy.shortNameHint}
                required
                autoFocus
                fullWidth
                slotProps={{ htmlInput: { maxLength: 64, pattern: "[A-Za-z0-9]{1,64}" } }}
              />
              <TextField
                label={copy.targetUrl}
                placeholder={copy.targetPlaceholder}
                value={targetUrl}
                onChange={(event) => setTargetUrl(event.target.value)}
                required
                fullWidth
              />
              <TextField
                label={copy.note}
                value={note}
                onChange={(event) => setNote(event.target.value.slice(0, 255))}
                helperText={copy.noteHint}
                slotProps={{ htmlInput: { maxLength: 255 } }}
                multiline
                minRows={2}
                fullWidth
              />
              <TextField
                label={copy.expiration}
                type="datetime-local"
                value={expiresAt}
                onChange={(event) => setExpiresAt(event.target.value)}
                required
                fullWidth
                slotProps={{ inputLabel: { shrink: true } }}
              />
            </Stack>
          </fieldset></DialogContent>
          <DialogActions>
            <Button onClick={closeCreateDialog} disabled={creating}>{copy.cancel}</Button>
            <Button type="submit" variant="contained" disabled={creating}>{creating ? copy.creating : copy.create}</Button>
          </DialogActions>
        </Box>
      </Dialog>

      <Menu anchorEl={menuAnchor} open={Boolean(menuAnchor)} onClose={closeMenu}>
        <MenuItem onClick={openEditor}><EditRoundedIcon fontSize="small" sx={{ mr: 1 }} />{selectedLink && new Date(selectedLink.expiresAt).getTime() <= refreshedAt ? copy.reactivate : copy.edit}</MenuItem>
        <MenuItem onClick={() => void disableSelected()}><BlockRoundedIcon fontSize="small" sx={{ mr: 1 }} />{copy.disable}</MenuItem>
        <MenuItem onClick={() => void deleteSelected()} sx={{ color: "error.main" }}><DeleteOutlineRoundedIcon fontSize="small" sx={{ mr: 1 }} />{copy.delete}</MenuItem>
      </Menu>

      <Dialog open={Boolean(editDraft)} onClose={() => !saving && setEditDraft(null)} fullWidth maxWidth="sm">
        <Box component="form" onSubmit={saveEdit}>
          <DialogTitle>{editDraft && new Date(editDraft.link.expiresAt).getTime() <= refreshedAt ? copy.reactivateTitle : copy.editTitle}</DialogTitle>
          <DialogContent sx={{ pointerEvents: mutationPending ? "none" : undefined }}>
            <fieldset disabled={mutationPending} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
            <Stack spacing={2} sx={{ pt: 1 }}>
              {editError ? <Alert severity="error">{editError}</Alert> : null}
              <TextField
                label={copy.targetUrl}
                value={editDraft?.targetUrl ?? ""}
                onChange={(event) =>
                  setEditDraft((current) =>
                    current ? { ...current, targetUrl: event.target.value } : current
                  )
                }
                required
                fullWidth
              />
              <TextField
                label={copy.note}
                value={editDraft?.note ?? ""}
                onChange={(event) =>
                  setEditDraft((current) =>
                    current
                      ? { ...current, note: event.target.value.slice(0, 255) }
                      : current
                  )
                }
                helperText={copy.noteHint}
                slotProps={{ htmlInput: { maxLength: 255 } }}
                fullWidth
              />
              <TextField
                label={editDraft && new Date(editDraft.link.expiresAt).getTime() <= refreshedAt ? copy.newExpiration : copy.extendExpiration}
                type="datetime-local"
                value={editDraft?.expiresAt ?? ""}
                onChange={(event) =>
                  setEditDraft((current) =>
                    current ? { ...current, expiresAt: event.target.value } : current
                  )
                }
                helperText={editDraft && new Date(editDraft.link.expiresAt).getTime() <= refreshedAt ? copy.reactivateHint : copy.extendHint}
                slotProps={{ inputLabel: { shrink: true } }}
                fullWidth
              />
            </Stack>
          </fieldset></DialogContent>
          <DialogActions>
            <Button onClick={() => setEditDraft(null)} disabled={saving}>{copy.cancel}</Button>
            <Button type="submit" variant="contained" disabled={saving}>{saving ? copy.saving : copy.save}</Button>
          </DialogActions>
        </Box>
      </Dialog>

      <Footer />
    </div>
  );
}
