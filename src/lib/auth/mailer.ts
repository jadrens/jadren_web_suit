import { createHash, randomUUID } from "node:crypto";
import {
  verificationCodeEmail,
  type VerificationEmailLocale,
  type VerificationEmailPurpose,
} from "./emails/verification-code";
import AUTH_CONFIG from "@config/app/auth";
import { reminderEmail } from "./emails/reminder";
import { blogRejectionEmail } from "./emails/blog-rejection";
import { blogApprovalEmail } from "./emails/blog-approval";
import { blogDeletionEmail } from "./emails/blog-deletion";
import { db, firstRow } from "./db";

const CODE_LIFETIME_MINUTES = 10;
const DEFAULT_MAIL_API_URL = "https://send.koi.ci";
const MAIL_API_TIMEOUT_MS = 30_000;

/** Sends one message through send-api (send.koi.ci) and returns its provider message ID. */
async function sendViaMailApi(message: {
  from: string;
  to: string[];
  subject: string;
  html: string;
  text: string;
  idempotency_key: string;
}): Promise<string> {
  const token = process.env.MAIL_API_TOKEN?.trim();
  if (!token) throw new Error("MAIL_API_TOKEN is not configured");
  const baseUrl = (process.env.MAIL_API_URL?.trim() || DEFAULT_MAIL_API_URL).replace(/\/+$/, "");

  let response: Response;
  try {
    response = await fetch(`${baseUrl}/v1/send`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(message),
      signal: AbortSignal.timeout(MAIL_API_TIMEOUT_MS),
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Mail API request failed: ${reason}`);
  }

  const result = await response.json().catch(() => null) as
    | { ok?: boolean; id?: string; error?: string }
    | null;
  if (!response.ok || !result?.ok) {
    throw new Error(`Mail API failed to send email (HTTP ${response.status}): ${result?.error ?? "no details"}`);
  }
  if (!result.id) throw new Error("Mail API returned no email ID");
  return result.id;
}

interface AuditRow {
  audit_id: string;
  content_sha256: string;
  status: "pending" | "sent" | "failed";
  provider_email_id: string | null;
}

async function sendAuditedEmail(input: {
  userId: string | null;
  reminderId: string | null;
  category: "verification" | "reminder" | "blog_rejection" | "blog_approval" | "blog_deletion";
  recipient: string;
  subject: string;
  text: string;
  html: string;
  idempotencyKey: string;
  metadata?: Record<string, unknown>;
}) {
  const senderEmail = input.category === "reminder"
    ? process.env.REMINDER_FROM_EMAIL?.trim() || AUTH_CONFIG.reminderFromEmail
    : process.env.AUTH_FROM_EMAIL?.trim() || AUTH_CONFIG.verificationFromEmail;
  const contentSha256 = createHash("sha256")
    .update(JSON.stringify({
      from: senderEmail,
      to: input.recipient,
      subject: input.subject,
      text: input.text,
      html: input.html,
    }))
    .digest("hex");

  const claimedResult = await db.query<AuditRow>(
    `INSERT INTO email_audit_log (
       audit_id, user_id, reminder_id, category, recipient_email,
       sender_email, subject, body_text, body_html, content_sha256,
       idempotency_key, metadata
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb)
     ON CONFLICT (idempotency_key) DO UPDATE
       SET status = 'pending',
           failure_message = NULL,
           updated_at = NOW()
      WHERE email_audit_log.content_sha256 = EXCLUDED.content_sha256
        AND (
          email_audit_log.status = 'failed'
          OR (email_audit_log.status = 'pending' AND email_audit_log.updated_at < NOW() - INTERVAL '2 minutes')
        )
     RETURNING audit_id, content_sha256, status, provider_email_id`,
    [
      randomUUID(), input.userId, input.reminderId, input.category,
      input.recipient, senderEmail, input.subject,
      input.text, input.html, contentSha256, input.idempotencyKey,
      JSON.stringify(input.metadata ?? {}),
    ]
  );
  let audit = firstRow(claimedResult.rows);
  if (!audit) {
    const existingResult = await db.query<AuditRow>(
      `SELECT audit_id, content_sha256, status, provider_email_id
         FROM email_audit_log
        WHERE idempotency_key = $1
        LIMIT 1`,
      [input.idempotencyKey]
    );
    audit = firstRow(existingResult.rows);
    if (!audit) throw new Error("Email audit lookup returned no row");
    if (audit.content_sha256 !== contentSha256) {
      throw new Error("Idempotency key was reused with different email content");
    }
    if (audit.status === "sent" && audit.provider_email_id) {
      return audit.provider_email_id;
    }
    throw new Error("Email delivery with this idempotency key is already in progress");
  }

  try {
    const emailId = await sendViaMailApi({
      from: senderEmail,
      to: [input.recipient],
      subject: input.subject,
      html: input.html,
      text: input.text,
      idempotency_key: input.idempotencyKey,
    });

    await db.query(
      `UPDATE email_audit_log
          SET status = 'sent', provider_email_id = $2, sent_at = NOW(),
              failure_message = NULL, updated_at = NOW()
        WHERE audit_id = $1`,
      [audit.audit_id, emailId]
    );
    return emailId;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown email error";
    await db.query(
      `UPDATE email_audit_log
          SET status = 'failed', failure_message = $2, updated_at = NOW()
        WHERE audit_id = $1 AND status = 'pending'`,
      [audit.audit_id, message.slice(0, 4000)]
    ).catch((auditError) => console.error("Could not update email audit failure", auditError));
    throw error;
  }
}

export async function sendVerificationEmail(
  userId: string | null,
  email: string,
  code: string,
  locale: VerificationEmailLocale,
  purpose: VerificationEmailPurpose = "verify"
) {
  const content = verificationCodeEmail(code, locale, CODE_LIFETIME_MINUTES, purpose);
  await sendAuditedEmail({
    userId,
    reminderId: null,
    category: "verification",
    recipient: email,
    subject: content.subject,
    html: content.html,
    text: content.text,
    idempotencyKey: `verification/${randomUUID()}`,
    metadata: { locale, purpose, expiresInMinutes: CODE_LIFETIME_MINUTES },
  });
}

export async function sendReminderEmail(input: {
  email: string;
  userId: string;
  reminderId: string;
  title: string;
  note: string;
  scheduledFor: Date;
  quotaResetsAt: Date | null;
  idempotencyKey: string;
}) {
  const content = reminderEmail(input);
  return sendAuditedEmail({
    userId: input.userId,
    reminderId: input.reminderId,
    category: "reminder",
    recipient: input.email,
    subject: content.subject,
    html: content.html,
    text: content.text,
    idempotencyKey: input.idempotencyKey,
    metadata: {
      scheduledFor: input.scheduledFor.toISOString(),
      quotaWarning: Boolean(input.quotaResetsAt),
      quotaResetsAt: input.quotaResetsAt?.toISOString() ?? null,
    },
  });
}

export async function sendBlogRejectionEmail(input: {
  email: string;
  userId: string;
  pendingId: string;
  title: string;
  locale: "en" | "zh";
  slug: string;
  reason: string;
}) {
  const content = blogRejectionEmail(input);
  return sendAuditedEmail({
    userId: input.userId,
    reminderId: null,
    category: "blog_rejection",
    recipient: input.email,
    subject: content.subject,
    html: content.html,
    text: content.text,
    idempotencyKey: `blog-rejection/${input.pendingId}`,
    metadata: {
      pendingId: input.pendingId,
      locale: input.locale,
      slug: input.slug,
      reason: input.reason,
    },
  });
}

export async function sendBlogApprovalEmail(input: {
  email: string;
  userId: string;
  pendingId: string;
  title: string;
  locale: "en" | "zh";
  slug: string;
  message: string;
}) {
  const content = blogApprovalEmail(input);
  return sendAuditedEmail({
    userId: input.userId,
    reminderId: null,
    category: "blog_approval",
    recipient: input.email,
    subject: content.subject,
    html: content.html,
    text: content.text,
    idempotencyKey: `blog-approval/${input.pendingId}`,
    metadata: {
      pendingId: input.pendingId,
      locale: input.locale,
      slug: input.slug,
      message: input.message,
    },
  });
}

export async function sendBlogDeletionEmail(input: {
  email: string;
  userId: string;
  postId: string;
  title: string;
  locale: "en" | "zh";
  slug: string;
  reason: string;
}) {
  const content = blogDeletionEmail(input);
  return sendAuditedEmail({
    userId: input.userId,
    reminderId: null,
    category: "blog_deletion",
    recipient: input.email,
    subject: content.subject,
    html: content.html,
    text: content.text,
    idempotencyKey: `blog-deletion/${input.postId}`,
    metadata: {
      postId: input.postId,
      locale: input.locale,
      slug: input.slug,
      reason: input.reason,
    },
  });
}
