import { cookies, headers } from "next/headers";
import Link from "next/link";
import { Avatar, Box } from "@mui/material";
import Footer from "@components/portal/Footer";
import StylizedName from "@components/portal/StylizedName";
import ConfettiBackground from "@components/background/ConfettiBackground";
import { LOCALE_COOKIE, resolveRequestLocale } from "@lib/i18n/locale-preference";

export default async function Home() {
  const [cookieStore, headerList] = await Promise.all([cookies(), headers()]);
  const locale = resolveRequestLocale(cookieStore.get(LOCALE_COOKIE)?.value, headerList.get("accept-language"));

  return (
    <div>
      <ConfettiBackground />

      <div className="page-below-navbar flex flex-col">
        <main id="main-content" className="flex-1 flex items-center justify-center relative z-10 px-4">
          <Box sx={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
            <Avatar
              src="/avatar.webp"
              alt="Jadren Rayne"
              slotProps={{ img: { fetchPriority: "high" } }}
              sx={{
                width: 136,
                height: 136,
                transition: "transform 220ms cubic-bezier(0.2, 0.8, 0.2, 1), filter 220ms ease",
                willChange: "transform",
                "@media (hover: hover) and (pointer: fine)": {
                  "&:hover": { transform: "scale(1.1) rotate(-2deg)", filter: "brightness(1.05)" },
                },
                "@media (prefers-reduced-motion: reduce)": {
                  transition: "none",
                  "&:hover": { transform: "none" },
                },
                "html[data-theme='dark'] &": {
                  boxShadow: "0 0 30px 8px rgba(255,255,255,.09), 0 0 80px 30px rgba(255,190,100,.09), 0 0 160px 70px rgba(70,76,255,.09)",
                },
              }}
            />
            <StylizedName />
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Link
                href={`/blog/${locale}`}
                className="inline-flex items-center justify-center rounded-full px-6 py-2 text-sm font-semibold no-underline transition-opacity hover:opacity-90"
                style={{ backgroundColor: "var(--primary)", color: "#ffffff" }}
              >
                {locale === "zh" ? "阅读博客" : "Read Blog"}
              </Link>
              <Link
                href="/tools"
                className="inline-flex items-center justify-center rounded-full px-6 py-2 text-sm font-semibold no-underline border transition-colors hover:opacity-85"
                style={{ borderColor: "var(--primary)", color: "var(--primary)" }}
              >
                {locale === "zh" ? "打开工具箱" : "Explore Tools"}
              </Link>
            </div>
          </Box>
        </main>
      </div>
      <Footer />
    </div>
  );
}
