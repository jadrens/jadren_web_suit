import bcrypt from "bcryptjs";
import { randomInt } from "node:crypto";
import { db, firstRow, type QueryClient } from "./db";
import { sendVerificationEmail } from "./mailer";
import type { VerificationEmailLocale } from "./emails/verification-code";
import { sharedLimiter } from "@lib/rate-limit/sqlite-window";

/** register: prove an e-mail before its account exists; verify: legacy unverified accounts; reset: password reset. */
export type EmailCodePurpose = "register" | "verify" | "reset";

export const CODE_LIFETIME_MINUTES = 10;
/** Guesses allowed per code, counting correct ones; the code is then discarded. */
export const MAX_CODE_ATTEMPTS = 5;

export type EmailCodeErrorCode =
  | "invalid_verification_code"
  | "verification_code_expired"
  | "verification_attempts_exceeded";

export class EmailCodeError extends Error {
  constructor(readonly code: EmailCodeErrorCode) {
    super(code);
  }
}

// The window matches the code lifetime, so once a code's attempts are spent it
// stays unusable until it would have expired anyway.
const attemptLimiter = () =>
  sharedLimiter("email_code_attempts", [
    { windowMs: CODE_LIFETIME_MINUTES * 60_000, limit: MAX_CODE_ATTEMPTS },
  ]);

const attemptKey = (email: string, purpose: EmailCodePurpose) => `${purpose}:${email}`;

export function resetEmailCodeAttempts(email: string, purpose: EmailCodePurpose) {
  attemptLimiter().reset(attemptKey(email, purpose));
}

/** Creates (or replaces) the pending code for `email` and mails it. */
export async function issueEmailCode(input: {
  email: string;
  purpose: EmailCodePurpose;
  locale: VerificationEmailLocale;
  userId: string | null;
}) {
  const code = randomInt(100_000, 1_000_000).toString();
  const codeBcrypt = await bcrypt.hash(code, 10);
  const sentAt = new Date();
  const expiresAt = new Date(sentAt.getTime() + CODE_LIFETIME_MINUTES * 60_000);
  const previous = firstRow(
    (await db.query<{ code_bcrypt: string; expire_at: Date }>(
      "SELECT code_bcrypt, expire_at FROM email_code WHERE email = $1 AND purpose = $2",
      [input.email, input.purpose]
    )).rows
  );
  await db.query(
    `INSERT INTO email_code (email, purpose, code_bcrypt, expire_at)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (email, purpose) DO UPDATE
       SET code_bcrypt = EXCLUDED.code_bcrypt,
           expire_at = EXCLUDED.expire_at`,
    [input.email, input.purpose, codeBcrypt, expiresAt]
  );
  try {
    await sendVerificationEmail(input.userId, input.email, code, input.locale, input.purpose);
  } catch (error) {
    // Restore any still-valid previous code if mail delivery failed.
    if (previous && previous.expire_at.getTime() > Date.now()) {
      await db.query(
        `UPDATE email_code
            SET code_bcrypt = $3, expire_at = $4
          WHERE email = $1 AND purpose = $2 AND code_bcrypt = $5`,
        [input.email, input.purpose, previous.code_bcrypt, previous.expire_at, codeBcrypt]
      ).catch(() => undefined);
    } else {
      await db.query(
        "DELETE FROM email_code WHERE email = $1 AND purpose = $2 AND code_bcrypt = $3",
        [input.email, input.purpose, codeBcrypt]
      ).catch(() => undefined);
    }
    throw error;
  }
  // A fresh code gets a fresh set of attempts only after delivery succeeds.
  resetEmailCodeAttempts(input.email, input.purpose);
  return { sentAt, expiresAt };
}

/**
 * Checks `code` and deletes it when it matches. Run it inside the transaction
 * that acts on the code, so a failure later in that transaction keeps the
 * code. Every check counts as an attempt before the code is even read, which
 * also bounds parallel guessing. Callers should call `resetEmailCodeAttempts`
 * after the enclosing transaction commits.
 */
export async function consumeEmailCode(
  client: QueryClient,
  email: string,
  purpose: EmailCodePurpose,
  code: string
) {
  if (!attemptLimiter().consume(attemptKey(email, purpose))) {
    // The limiter keeps this code unusable until its lifetime has elapsed.
    // Deleting here could instead remove a concurrently issued replacement.
    throw new EmailCodeError("verification_attempts_exceeded");
  }

  const result = await client.query<{ code_bcrypt: string; expire_at: Date }>(
    `SELECT code_bcrypt, expire_at
       FROM email_code
      WHERE email = $1 AND purpose = $2
      FOR UPDATE`,
    [email, purpose]
  );
  const row = firstRow(result.rows);
  if (!row) throw new EmailCodeError("invalid_verification_code");
  if (row.expire_at.getTime() <= Date.now()) throw new EmailCodeError("verification_code_expired");
  if (!(await bcrypt.compare(code, row.code_bcrypt))) throw new EmailCodeError("invalid_verification_code");

  await client.query("DELETE FROM email_code WHERE email = $1 AND purpose = $2", [email, purpose]);
}
