import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { TOTP, Secret } from "otpauth";
import { db } from "./db";
import { decrypt, randomToken, sha256 } from "./crypto";

export const SESSION_COOKIE = "crm_session";
const SESSION_DAYS = 14;
const MAX_FAILED = 5;
const LOCK_MINUTES = 15;
export const MIN_PASSWORD = 10;
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password-0", 10);

// ---------- Passwords ----------

export const hashPassword = (password: string) => bcrypt.hash(password, 12);
export const verifyPassword = (password: string, hash: string) => bcrypt.compare(password, hash);

export function passwordProblem(password: string): string | null {
  if (password.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters.`;
  if (!/[a-zA-Z]/.test(password) || !/\d/.test(password)) return "Use letters and at least one number.";
  return null;
}

// ---------- Two-step verification (authenticator app) ----------

export function newTotpSecret(): string {
  return new Secret({ size: 20 }).base32;
}

export function totpFor(secretBase32: string, label: string): TOTP {
  return new TOTP({ issuer: "Personal CRM", label, algorithm: "SHA1", digits: 6, period: 30, secret: Secret.fromBase32(secretBase32) });
}

export function checkTotp(encryptedSecret: string, code: string, label: string): boolean {
  const totp = totpFor(decrypt(encryptedSecret), label);
  return totp.validate({ token: code.replace(/\s/g, ""), window: 1 }) !== null;
}

// ---------- Audit ----------

export async function audit(userId: string | null, action: string, detail?: string) {
  await db.auditLog.create({ data: { userId, action, detail } });
}

// ---------- Sessions ----------

async function setCookie(token: string, expires: Date) {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires,
  });
}

export async function startSession(userId: string, verified: boolean) {
  const token = randomToken();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await db.session.create({
    data: { tokenHash: sha256(token), userId, verified, expiresAt, userAgent: (await headers()).get("user-agent")?.slice(0, 200) },
  });
  await setCookie(token, expiresAt);
}

async function currentSessionRow() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const session = await db.session.findUnique({ where: { tokenHash: sha256(token) }, include: { user: true } });
  if (!session || session.expiresAt < new Date() || !session.user.active) return null;
  return session;
}

/** Session waiting for its two-step code (used by /login/verify). */
export async function pendingSession() {
  const s = await currentSessionRow();
  return s && !s.verified ? s : null;
}

export async function markVerified(sessionId: string) {
  await db.session.update({ where: { id: sessionId }, data: { verified: true } });
}

/** Counts wrong two-step codes; after 5 the half-finished sign-in is thrown away. */
export async function registerWrongCode(sessionId: string): Promise<boolean> {
  const s = await db.session.update({ where: { id: sessionId }, data: { codeAttempts: { increment: 1 } } });
  if (s.codeAttempts >= 5) {
    await endSession();
    return false;
  }
  return true;
}

/** The signed-in user for this request, or null. Cached per request. */
export const getCurrentUser = cache(async () => {
  const s = await currentSessionRow();
  if (!s || !s.verified) return null;
  return s.user;
});

export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

export async function endSession() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (token) await db.session.deleteMany({ where: { tokenHash: sha256(token) } });
  (await cookies()).delete(SESSION_COOKIE);
}

// ---------- Login attempts ----------

export type LoginResult = { ok: true; userId: string; needsCode: boolean } | { ok: false; error: string };

export async function attemptLogin(email: string, password: string): Promise<LoginResult> {
  const generic = { ok: false as const, error: "Email or password is wrong." };
  const user = await db.user.findUnique({ where: { email: email.toLowerCase().trim() } });
  if (!user || !user.active) {
    await bcrypt.compare(password, DUMMY_HASH); // same timing whether or not the email exists
    return generic;
  }
  if (user.lockedUntil && user.lockedUntil > new Date()) {
    return { ok: false, error: `Too many attempts. Try again after ${user.lockedUntil.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}.` };
  }
  if (!(await verifyPassword(password, user.passwordHash))) {
    const failed = user.failedLogins + 1;
    await db.user.update({
      where: { id: user.id },
      data: { failedLogins: failed >= MAX_FAILED ? 0 : failed, lockedUntil: failed >= MAX_FAILED ? new Date(Date.now() + LOCK_MINUTES * 60_000) : null },
    });
    await audit(user.id, "login_failed");
    return generic;
  }
  await db.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() } });
  return { ok: true, userId: user.id, needsCode: user.totpEnabled };
}
