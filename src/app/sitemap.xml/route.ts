import { NextResponse } from "next/server";
import { documentation } from "@lib/publishing/docs";
import SITE_CONFIG from "@config/app/config";
import { getAllPostMetas, Locale } from "@lib/publishing/posts";

export const dynamic = "force-dynamic";

const STATIC_PATHS = [
  "/",
  "/about",
  "/docs",
  "/tools",
  "/tools/base64",
  "/tools/cognitive-training",
  "/tools/cognitive-training/digit-span",
  "/tools/cognitive-training/n-back",
  "/tools/cognitive-training/schulte-grid",
  "/tools/cognitive-training/spatial-span",
  "/tools/cognitive-training/stroop",
  "/tools/colour-picker",
  "/tools/dns",
  "/tools/dns-leak",
  "/tools/english-learner",
  "/tools/english-learner/dictionary",
  "/tools/english-learner/ai-center",
  "/tools/english-learner/grammar-checker",
  "/tools/english-learner/sentence-practice",
  "/tools/english-learner/vocabulary-practice",
  "/tools/english-learner/knowledge-points",
  "/tools/hanzi",
  "/tools/ip",
  "/tools/latex",
  "/tools/pdf-imposition",
  "/tools/qrcode",
  "/tools/quick-link",
  "/tools/reminder",
  "/tools/stun-detect",
];

interface SitemapEntry {
  path: string;
  lastmod?: string;
}

function escapeXml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[character] || character);
}

export async function GET() {
  const locales: Locale[] = ["en", "zh"];
  const posts = await Promise.all(locales.map((locale) => getAllPostMetas(locale)));
  const sitemapEntries: SitemapEntry[] = [
    ...documentation.map(({ slug }) => ({ path: `/docs/${slug}` })),
    ...STATIC_PATHS.map((path) => ({ path })),
    ...locales.flatMap((locale, index) => [
      { path: `/blog/${locale}` },
      ...posts[index].map((post) => ({ path: `/blog/${locale}/${post.slug}`, lastmod: post.date })),
    ]),
  ]
  const entries = sitemapEntries.map(({ path, lastmod }) => {
      const lastmodXml = lastmod ? `<lastmod>${escapeXml(lastmod)}</lastmod>` : "";
      return `  <url><loc>${escapeXml(new URL(path, SITE_CONFIG.baseUrl).toString())}</loc>${lastmodXml}</url>`;
    })
    .join("\n");

  return new NextResponse(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</urlset>\n`, { headers: { "Content-Type": "application/xml; charset=utf-8" } });
}
