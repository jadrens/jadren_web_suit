import type { Metadata } from "next";
import VerifyEmailClient from "../account/components/VerifyEmailClient";
import AccountProviders from "../account/AccountProviders";

export const metadata: Metadata = {
  title: "验证邮箱",
  description: "验证 jadren 账户邮箱",
};

interface VerifyEmailPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const MAX_DATE_MS = 8.64e15;

function parseValidTimestamp(raw?: string): number | null {
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 && Math.abs(parsed) <= MAX_DATE_MS
    ? parsed
    : null;
}

export default async function VerifyEmailPage({ searchParams }: VerifyEmailPageProps) {
  const params = await searchParams;
  const first = (value?: string | string[]) => Array.isArray(value) ? value[0] : value;
  const sent = first(params.sent) === "1";

  return (
    <AccountProviders>
      <VerifyEmailClient
        initialEmail={first(params.email) ?? ""}
        initiallySent={sent}
        initialSentAt={sent ? parseValidTimestamp(first(params.sentAt)) : null}
        initialExpiresAt={sent ? parseValidTimestamp(first(params.expiresAt)) : null}
      />
    </AccountProviders>
  );
}
