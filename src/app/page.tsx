import { cookies, headers } from "next/headers";
import Link from "next/link";
import { Avatar, Box, Button, Stack } from "@mui/material";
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
            <Stack direction="row" spacing={1.5}>
              <Button
                component={Link}
                href={`/blog/${locale}`}
                variant="contained"
                size="medium"
                sx={{ borderRadius: 99, px: 3, textTransform: "none", fontWeight: 600 }}
              >
                {locale === "zh" ? "阅读博客" : "Read Blog"}
              </Button>
              <Button
                component={Link}
                href="/tools"
                variant="outlined"
                size="medium"
                sx={{ borderRadius: 99, px: 3, textTransform: "none", fontWeight: 600 }}
              >
                {locale === "zh" ? "打开工具箱" : "Explore Tools"}
              </Button>
            </Stack>
          </Box>
        </main>
      </div>
      <Footer />
    </div>
  );
}
