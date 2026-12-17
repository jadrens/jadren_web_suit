"use client";

import { useState, useEffect } from "react";
import { useHydrated } from "@hooks/app/useHydrated";
import { Box, Breadcrumbs, Button, Chip, Tooltip, Typography } from "@mui/material";
import { alpha, useTheme } from "@mui/material/styles";
import Link from "next/link";
import VisibilityIcon from "@mui/icons-material/Visibility";
import EventIcon from "@mui/icons-material/Event";
import TextFieldsIcon from "@mui/icons-material/TextFields";
import ScheduleIcon from "@mui/icons-material/Schedule";
import LocalOfferIcon from "@mui/icons-material/LocalOffer";
import EditIcon from "@mui/icons-material/Edit";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import TableOfContents from "@components/content/toc/TableOfContents";
import TableOfContentsDrawer from "@components/content/toc/TableOfContentsDrawer";
import FloatingTOCButton from "@components/content/toc/FloatingTOCButton";
import PostsSidebar from "@components/content/sidebar/PostsSidebar";
import ReadingProgressBar from "@components/content/reading/ReadingProgressBar";
import BackToTopButton from "@components/content/reading/BackToTopButton";
import { ReadingProgressProvider } from "@components/content/reading/ReadingProgressContext";
import { useScrollProgress } from "@hooks/reading/useScrollProgress";
import { useBrowserConfig, BrowserConfigKeys } from "@hooks/reading/useBrowserConfig";
import { useI18n } from "@lib/i18n/content";
import { Locale } from "@lib/publishing/posts";
import { PostMeta } from "@lib/publishing/search-index";
import { SITE_CONFIG } from "@config/publishing/config";

interface PostClientProps {
  post: {
    slug: string;
    date: string;
    word_count: number;
    tags: string[];
    title: string;
  };
  views: number;
  slug: string;
  incrementView: (slug: string) => Promise<void>;
  locale: Locale;
  allPosts: PostMeta[];
  title: React.ReactNode;
  md_content: React.ReactNode;
  prev: PostMeta | null;
  next: PostMeta | null;
}

function getRelativeTime(dateStr: string, t: ReturnType<typeof useI18n>["t"]): string {
  const now = new Date();
  const date = new Date(dateStr);
  const diff = Math.abs(now.getTime() - date.getTime());
  const seconds = Math.floor(diff / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  const months = Math.floor(days / 30);
  const years = Math.floor(months / 12);

  const ta = t?.blog?.timeAgo;
  const s = (n: number, sing: string, pl: string) =>
    n === 1 ? `${n} ${sing}` : `${n} ${pl}`;

  if (years > 0) {
    const y = years;
    const m = months % 12;
    const d = days % 30;
    if (m > 0 && d > 0) return `${s(y, ta.year, ta.years)} ${s(m, ta.month, ta.months)} ${s(d, ta.day, ta.days)}`;
    if (m > 0) return `${s(y, ta.year, ta.years)} ${s(m, ta.month, ta.months)}`;
    return `${s(y, ta.year, ta.years)}`;
  }
  if (months > 0) {
    const m = months;
    const d = days % 30;
    const h = hours % 24;
    if (d > 0 && h > 0) return `${s(m, ta.month, ta.months)} ${s(d, ta.day, ta.days)} ${s(h, ta.hour, ta.hours)}`;
    if (d > 0) return `${s(m, ta.month, ta.months)} ${s(d, ta.day, ta.days)}`;
    return `${s(m, ta.month, ta.months)}`;
  }
  if (days > 0) {
    const d = days;
    const h = hours % 24;
    const min = minutes % 60;
    if (h > 0 && min > 0) return `${s(d, ta.day, ta.days)} ${s(h, ta.hour, ta.hours)} ${s(min, ta.minute, ta.minutes)}`;
    if (h > 0) return `${s(d, ta.day, ta.days)} ${s(h, ta.hour, ta.hours)}`;
    return `${s(d, ta.day, ta.days)}`;
  }
  if (hours > 0) {
    const h = hours;
    const min = minutes % 60;
    if (min > 0) return `${s(h, ta.hour, ta.hours)} ${s(min, ta.minute, ta.minutes)}`;
    return `${s(h, ta.hour, ta.hours)}`;
  }
  if (minutes > 0) {
    return `${s(minutes, ta.minute, ta.minutes)}`;
  }
  return `${s(seconds, ta.second, ta.seconds)}`;
}

function PostContent({ post, views, slug, incrementView, locale, allPosts, title, md_content, prev, next }: PostClientProps) {
  const { t } = useI18n();
  const theme = useTheme();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useBrowserConfig(BrowserConfigKeys.sidebarOpen, true);
  const mounted = useHydrated();
  // `views` is the count before this visit, which the effect below records.
  const localViews = views + 1;

  useScrollProgress();

  useEffect(() => {
    incrementView(slug);
  }, [slug, incrementView]);

  return (
    <>
      <TableOfContentsDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} />
      <FloatingTOCButton onClick={() => setDrawerOpen(true)} />
      <ReadingProgressBar />
      <BackToTopButton />

      <Box sx={{ display: { xs: "block", lg: "grid" }, gridTemplateColumns: { lg: "minmax(0, 1fr) 250px", xl: sidebarOpen ? "250px minmax(0, 1fr) 250px" : "minmax(0, 1fr) 250px" }, alignItems: "start", gap: { lg: 3, xl: 4 }, pr: { lg: 3 } }}>
        {/* Posts sidebar — open state in left grid column */}
        {sidebarOpen && (
          <PostsSidebar
            open
            onToggle={() => setSidebarOpen(false)}
            posts={allPosts}
            currentSlug={slug}
            locale={locale}
          />
        )}
        <Box id="main-content" component="main" sx={{ width: '100%', minWidth: 0, maxWidth: 960, mx: "auto", px: { xs: 3, sm: 4 }, py: { xs: 4, sm: 6 }, overflowWrap: "anywhere" }}>
          <Breadcrumbs sx={{ mb: 2 }}>
            <Link
              href={`/blog/${locale}`}
              className="text-sm text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300 no-underline transition-colors duration-200"
            >
                            {t.blog.backToPosts}
            </Link>
            {title}
            
          </Breadcrumbs>
          <article>
            <Box sx={{ mb: 4 }}>
              <Typography
                variant="h3"
                component="h1"
                gutterBottom
                sx={{
                  fontWeight: "bold",
                  fontSize: { xs: "2rem", sm: "3rem" },
                  color: "primary.main",
                  animation: mounted ? 'slideUp 0.4s ease-out' : 'none',
                  animationFillMode: 'both',
                  '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
                }}
              >
                {post.title}
              </Typography>
              <Box sx={{ mb: 2 }}>
                <Box
                  sx={{
                    display: "flex",
                    gap: 1.5,
                    alignItems: "center",
                    mb: 1.5,
                    flexWrap: "wrap",
                  }}
                >
                  <Tooltip title={getRelativeTime(post.date, t) + ` ${t.blog.timeAgo.ago}`} arrow>
                    <Chip
                      icon={<EventIcon />}
                      label={post.date.split('T')[0]}
                      size="small"
                      variant="outlined"
                    />
                  </Tooltip>
                  <Chip
                    icon={<VisibilityIcon />}
                    label={`${localViews} ${t.blog.views}`}
                    size="small"
                    variant="outlined"
                  />
                  <Chip
                    icon={<TextFieldsIcon />}
                    label={`${post.word_count} ${t.blog.characters}`}
                    size="small"
                    variant="outlined"
                  />
                  <Chip
                    icon={<ScheduleIcon />}
                    label={locale === "zh" ? `约 ${Math.max(1, Math.ceil(post.word_count / 300))} 分钟阅读` : `${Math.max(1, Math.ceil(post.word_count / 300))} min read`}
                    size="small"
                    variant="outlined"
                  />
                </Box>
                <Box
                  sx={{
                    display: "flex",
                    gap: 1,
                    flexWrap: "wrap",
                  }}
                >
                  {post.tags.map((tag) => (
                    <Chip
                      key={tag}
                      component={Link}
                      href={`/blog/${locale}?tag=${encodeURIComponent(tag)}`}
                      clickable
                      icon={<LocalOfferIcon />}
                      label={tag}
                      size="small"
                      variant="outlined"
                      sx={{
                        borderColor: 'secondary.main',
                        color: theme.palette.secondary.main,
                        transition: 'background-color 0.2s ease, color 0.2s ease',
                        '&:hover': { bgcolor: 'secondary.main', color: theme.palette.secondary.contrastText },
                      }}
                    />
                  ))}
                </Box>
              </Box>
            </Box>
            <Box>
              {md_content}
            </Box>
            {(prev || next) && (
              <Box
                sx={{
                  mt: 6,
                  mb: 2,
                  display: 'grid',
                  gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' },
                  gap: 2,
                }}
              >
                <Box sx={{ minWidth: 0 }}>
                  {prev && (
                    <Box
                      component={Link}
                      href={`/blog/${locale}/${prev.slug}`}
                      aria-label={`${t.blog.prevPost}: ${prev.title}`}
                      sx={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 0.5,
                        p: 2,
                        height: '100%',
                        borderRadius: 2.5,
                        border: 1,
                        borderColor: 'divider',
                        color: 'text.primary',
                        transition: 'border-color 0.2s ease, background-color 0.2s ease',
                        '&:hover': { borderColor: 'primary.main', bgcolor: alpha(theme.palette.primary.main, 0.06), color: 'text.primary' },
                      }}
                    >
                      <Typography variant="caption" color="text.secondary" sx={{ display: 'flex', alignItems: 'center', gap: 0.5, fontWeight: 600 }}>
                        <ArrowBackIcon sx={{ fontSize: 14 }} />
                        {t.blog.prevPost}
                      </Typography>
                      <Typography variant="body2" sx={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>
                        {prev.title}
                      </Typography>
                    </Box>
                  )}
                </Box>
                <Box sx={{ minWidth: 0 }}>
                  {next && (
                    <Box
                      component={Link}
                      href={`/blog/${locale}/${next.slug}`}
                      aria-label={`${t.blog.nextPost}: ${next.title}`}
                      sx={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'flex-end',
                        textAlign: 'right',
                        gap: 0.5,
                        p: 2,
                        height: '100%',
                        borderRadius: 2.5,
                        border: 1,
                        borderColor: 'divider',
                        color: 'text.primary',
                        transition: 'border-color 0.2s ease, background-color 0.2s ease',
                        '&:hover': { borderColor: 'primary.main', bgcolor: alpha(theme.palette.primary.main, 0.06), color: 'text.primary' },
                      }}
                    >
                      <Typography variant="caption" color="text.secondary" sx={{ display: 'flex', alignItems: 'center', gap: 0.5, fontWeight: 600 }}>
                        {t.blog.nextPost}
                        <ArrowForwardIcon sx={{ fontSize: 14 }} />
                      </Typography>
                      <Typography variant="body2" sx={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>
                        {next.title}
                      </Typography>
                    </Box>
                  )}
                </Box>
              </Box>
            )}
            <Box sx={{ mt: 4, pt: 2, borderTop: 1, borderColor: 'divider' }}>
              {SITE_CONFIG.articleEditEnabled && (
                <Button
                  component={Link}
                  href={`/editor?locale=${locale}&slug=${encodeURIComponent(post.slug)}`}
                  startIcon={<EditIcon />}
                  endIcon={<ArrowForwardIcon />}
                  variant="outlined"
                  size="small"
                  sx={{ borderRadius: 99, textTransform: 'none', fontWeight: 600 }}
                >
                  {t.blog.editPage}
                </Button>
              )}
            </Box>
          </article>
        </Box>
        <TableOfContents />
      </Box>

      {/* Posts sidebar toggle — closed state, outside grid */}
      {!sidebarOpen && (
        <PostsSidebar
          open={false}
          onToggle={() => setSidebarOpen(true)}
          posts={allPosts}
          currentSlug={slug}
          locale={locale}
        />
      )}

      <style>{`
        @keyframes slideUp {
          from { opacity: 0; transform: translateY(20px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes fadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
      `}</style>
    </>
  );
}

export default function PostClient({ post, views, slug, incrementView, locale, allPosts, title, md_content, prev, next }: PostClientProps) {
  return (
    <ReadingProgressProvider>
      <PostContent post={post} views={views} slug={slug} incrementView={incrementView} locale={locale} allPosts={allPosts} title={title} md_content={md_content} prev={prev} next={next} />
    </ReadingProgressProvider>
  );
}
