"use client";

import { Box, Typography, Chip, Avatar } from "@mui/material";
import EmailIcon from "@mui/icons-material/Email";
import GitHubIcon from "@mui/icons-material/GitHub";
import LinkIcon from "@mui/icons-material/Link";
import { useI18n } from "@lib/i18n/portal";
import { CONTACT_CONFIG } from "@config/app/contact";
import { GITHUB_REPO_URL } from "@lib/github";
import SITE_CONFIG from "@config/app/config";
import BouncingAvatar from "@components/ui/layout/BouncingAvatar";

export default function Footer() {
  const year = new Date().getFullYear();
  const { t } = useI18n();

  return (
    <>
      <Box
        component="footer"
        sx={{
          mt: "auto",
          py: 3,
          px: { xs: 4, sm: 3 },
          borderTop: 1,
          borderColor: "divider",
          bgcolor: "background.paper",
        }}
      >
      <Box
        sx={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 1.5,
        }}
      >
        <Avatar
          src="/avatar.webp"
          alt="jadren"
          sx={{
            width: 48,
            height: 48,
            transition: "transform 0.2s",
            "&:hover": { transform: "scale(1.2)" },
          }}
        />
        <Typography variant="body2" color="text.secondary">
          &copy; {year} {t.footer.copyright}
        </Typography>
        <Box
          sx={{
            display: "flex",
            gap: 1,
            flexWrap: "wrap",
            justifyContent: "center",
          }}
        >
          <Chip
            icon={<EmailIcon sx={{ fontSize: 14 }} />}
            label={CONTACT_CONFIG.email.url}
            component="a"
            href={`mailto:${CONTACT_CONFIG.email.url}`}
            clickable
            size="small"
            variant="outlined"
            sx={{ p: 1.5 }}
          />
          <Chip
            icon={<LinkIcon sx={{ fontSize: 14 }} />}
            label={SITE_CONFIG.icpLicense}
            component="a"
            href="https://beian.miit.gov.cn/"
            clickable
            size="small"
            variant="outlined"
            target="_blank"
            rel="noopener"
            sx={{ p: 1.5 }}
          />
          <Chip
            icon={<GitHubIcon sx={{ fontSize: 14 }} />}
            label={t.footer.github}
            component="a"
            href={GITHUB_REPO_URL}
            clickable
            size="small"
            variant="outlined"
            target="_blank"
            rel="noopener"
            sx={{ p: 1.5 }}
          />
        </Box>
      </Box>
      </Box>
      <BouncingAvatar />
    </>
  );
}
