import "server-only";
import { hash, verify } from "@node-rs/argon2";
import { z } from "zod";

/** RFC 5321 caps an address at 254 octets. */
export const EMAIL_MAX = 254;
export const PASSWORD_MIN = 12;
/** Upper bound in characters after normalisation; checked before any hashing work. */
export const PASSWORD_MAX = 256;
/** Raw input above this many bytes is rejected without normalising or hashing it. */
const RAW_INPUT_MAX_BYTES = 4096;

// OWASP-recommended Argon2id parameters (19 MiB, 2 iterations, 1 lane).
const ARGON2ID = { algorithm: 2, memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

function tooLong(raw: string): boolean {
  return Buffer.byteLength(raw, "utf8") > RAW_INPUT_MAX_BYTES;
}

/** NFKC-normalises, trims and lower-cases an email so look-alike forms collapse to one identity. */
export function normaliseEmail(raw: string): string {
  if (tooLong(raw)) return "";
  return raw.normalize("NFKC").trim().toLowerCase();
}

export function normalisePassword(raw: string): string {
  if (tooLong(raw)) return "";
  return raw.normalize("NFKC");
}

const emailSchema = z
  .string()
  .max(RAW_INPUT_MAX_BYTES)
  .transform(normaliseEmail)
  .pipe(z.email({ message: "Enter a valid email address." }).max(EMAIL_MAX, "Email is too long."));

const passwordSchema = z
  .string()
  .max(RAW_INPUT_MAX_BYTES, "Password is too long.")
  .transform(normalisePassword)
  .pipe(
    z
      .string()
      .min(PASSWORD_MIN, `Use at least ${PASSWORD_MIN} characters.`)
      .max(PASSWORD_MAX, `Use at most ${PASSWORD_MAX} characters.`),
  );

export const setupSchema = z
  .object({
    email: emailSchema,
    password: passwordSchema,
    accountLabel: z.string().trim().min(1, "Name the account.").max(80),
    currencyCode: z
      .string()
      .regex(/^[A-Z]{3}$/, "Use a three-letter ISO currency code.")
      .default("ZAR"),
  })
  .strict();

/** Sign-in validates shape only; strength rules are not revealed to an attacker. */
export const signInSchema = z
  .object({
    email: z.string().max(RAW_INPUT_MAX_BYTES).transform(normaliseEmail),
    password: z.string().max(RAW_INPUT_MAX_BYTES).transform(normalisePassword),
  })
  .strict();

export function hashPassword(password: string): Promise<string> {
  return hash(password, ARGON2ID);
}

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  if (!password || password.length > PASSWORD_MAX) return false;
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

let dummyHash: Promise<string> | undefined;

/** Spends comparable time when the email is unknown, so timing does not reveal accounts. */
export async function burnVerifyTime(password: string): Promise<void> {
  dummyHash ??= hashPassword("timing-equaliser-not-a-real-password");
  await verifyPassword(await dummyHash, password || "x");
}
