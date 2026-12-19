import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { REVIEW_TOKEN_PATTERN } from "@/lib/video-review";

/**
 * Gap 9 — token and passcode helpers. Server-only (Node crypto).
 * Raw review tokens are shown once and never stored; only their SHA-256 hash
 * is kept in the database.
 */

export function generateReviewToken(): string {
  return randomBytes(24).toString("base64url");
}

export function isReviewTokenFormat(token: string): boolean {
  return REVIEW_TOKEN_PATTERN.test(token);
}

export function hashReviewToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function hashReviewPasscode(passcode: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(passcode, salt, 32).toString("hex");
  return `scrypt$${salt}$${hash}`;
}

export function verifyReviewPasscode(passcode: string, stored: string): boolean {
  const [scheme, salt, hash] = stored.split("$");
  if (scheme !== "scrypt" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "hex");
  if (expected.length === 0) return false;
  const actual = scryptSync(passcode, salt, expected.length);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function accessFingerprint(passcodeHash: string): string {
  return createHash("sha256").update(passcodeHash).digest("base64url").slice(0, 16);
}

function signAccessPayload(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(`review-access:${payload}`).digest("base64url");
}

/** Cookie token that proves the reviewer entered the passcode for one link. */
export function createReviewAccessToken(input: {
  linkId: string;
  passcodeHash: string;
  expiresAtMs: number;
  secret: string;
}): string {
  const payload = Buffer.from(JSON.stringify({
    l: input.linkId,
    p: accessFingerprint(input.passcodeHash),
    e: input.expiresAtMs,
  })).toString("base64url");
  return `${payload}.${signAccessPayload(payload, input.secret)}`;
}

export function verifyReviewAccessToken(input: {
  token: string | undefined | null;
  linkId: string;
  passcodeHash: string;
  secret: string;
  now?: number;
}): boolean {
  if (!input.token) return false;
  const [payload, signature] = input.token.split(".");
  if (!payload || !signature) return false;
  const expected = Buffer.from(signAccessPayload(payload, input.secret));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return false;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { l?: string; p?: string; e?: number };
    return parsed.l === input.linkId
      && parsed.p === accessFingerprint(input.passcodeHash)
      && typeof parsed.e === "number"
      && parsed.e > (input.now ?? Date.now());
  } catch {
    return false;
  }
}

export function getReviewAccessCookieName(linkId: string): string {
  return `mg_review_${linkId}`;
}
