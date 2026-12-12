"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import QRCode from "qrcode";
import { db } from "./db";
import {
  attemptLogin, audit, checkTotp, endSession, getCurrentUser, hashPassword, markVerified, newTotpSecret,
  passwordProblem, pendingSession, registerWrongCode, requireUser, startSession, totpFor, verifyPassword,
} from "./auth";
import { encrypt, safeEqual } from "./crypto";
import { FULL_RIGHTS } from "./permissions";

export type FormState = { error?: string; ok?: boolean; qr?: string; secret?: string };

const loginSchema = z.object({ email: z.string().trim().email("Enter a valid email"), password: z.string().min(1, "Enter your password") });

export async function login(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = loginSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const result = await attemptLogin(parsed.data.email, parsed.data.password);
  if (!result.ok) return { error: result.error };

  await startSession(result.userId, !result.needsCode);
  if (result.needsCode) redirect("/login/verify");
  await audit(result.userId, "login");
  redirect("/");
}

export async function verifyCode(_prev: FormState, form: FormData): Promise<FormState> {
  const session = await pendingSession();
  if (!session) redirect("/login");
  const code = String(form.get("code") ?? "");
  if (session.user.totpSecret && checkTotp(session.user.totpSecret, code, session.user.email)) {
    await markVerified(session.id);
    await audit(session.userId, "login");
    redirect("/");
  }
  await audit(session.userId, "login_code_failed");
  const canRetry = await registerWrongCode(session.id);
  if (!canRetry) redirect("/login");
  return { error: "That code isn't right. Check the time on your phone and try again." };
}

export async function logout() {
  const user = await getCurrentUser();
  await endSession();
  if (user) await audit(user.id, "logout");
  redirect("/login");
}

// ---------- First run: create the first admin ----------

const setupSchema = z.object({
  name: z.string().trim().min(1, "Enter your name").max(100),
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  password: z.string(),
});

export async function setupFirstAdmin(_prev: FormState, form: FormData): Promise<FormState> {
  if ((await db.user.count()) > 0) redirect("/login"); // setup only works once
  // On a public server, SETUP_TOKEN stops a stranger from claiming the admin account first.
  const token = process.env.SETUP_TOKEN;
  if (token && !safeEqual(String(form.get("token") ?? ""), token)) return { error: "The setup code is wrong." };
  const parsed = setupSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const problem = passwordProblem(parsed.data.password);
  if (problem) return { error: problem };

  const passwordHash = await hashPassword(parsed.data.password);
  const user = await db.$transaction(async (tx) => {
    const top = await tx.role.create({ data: { name: "Owner" } });
    await tx.role.create({ data: { name: "Team", parentId: top.id } });
    const admin = await tx.permissionSet.create({
      data: { name: "System administrator", description: "Everything, including users and settings", objects: FULL_RIGHTS, viewAllData: true, manageUsers: true, manageSettings: true },
    });
    await tx.permissionSet.create({
      data: {
        name: "Sales user",
        description: "Work on own records and those of people below",
        objects: Object.fromEntries(["LEAD", "ACCOUNT", "CONTACT", "OPPORTUNITY"].map((k) => [k, { read: true, create: true, edit: true, delete: false }]).concat([["CAMPAIGN", { read: true, create: false, edit: false, delete: false }]])),
      },
    });
    await tx.permissionSet.create({
      data: { name: "Read only", description: "Look, don't touch", objects: Object.fromEntries(["LEAD", "ACCOUNT", "CONTACT", "OPPORTUNITY", "CAMPAIGN"].map((k) => [k, { read: true }])) },
    });
    const u = await tx.user.create({
      data: { name: parsed.data.name, email: parsed.data.email, passwordHash, roleId: top.id, permissionSets: { create: { permissionSetId: admin.id } } },
    });
    // Records created before sign-in existed belong to the first admin.
    for (const [i, name] of ["AI email", "Cold outreach", "Newsletter", "Event", "Follow-up"].entries()) {
      await tx.campaignType.upsert({ where: { name }, update: {}, create: { name, position: i } });
    }
    for (const m of ["lead", "account", "contact", "opportunity", "campaign", "marketingList"] as const) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (tx[m] as any).updateMany({ where: { ownerId: null }, data: { ownerId: u.id } });
    }
    return u;
  });
  await audit(user.id, "setup");
  await startSession(user.id, true);
  redirect("/settings/security");
}

// ---------- My security: password and two-step verification ----------

export async function changePassword(_prev: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  const current = String(form.get("current") ?? "");
  const next = String(form.get("next") ?? "");
  if (!(await verifyPassword(current, user.passwordHash))) return { error: "Your current password is wrong." };
  const problem = passwordProblem(next);
  if (problem) return { error: problem };
  await db.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(next), mustChangePassword: false } });
  await db.session.deleteMany({ where: { userId: user.id } }); // sign out everywhere else
  await startSession(user.id, true);
  await audit(user.id, "password.change");
  return { ok: true };
}

/** Step 1: make a secret and show it as a QR code. Nothing is switched on yet. */
export async function startTwoStep(): Promise<FormState> {
  const user = await requireUser();
  const secret = newTotpSecret();
  await db.user.update({ where: { id: user.id }, data: { totpSecret: encrypt(secret), totpEnabled: false } });
  const qr = await QRCode.toDataURL(totpFor(secret, user.email).toString(), { margin: 1, width: 220 });
  return { qr, secret };
}

/** Step 2: the first code from the app proves it's set up; then it's required at every sign-in. */
export async function confirmTwoStep(_prev: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  if (!user.totpSecret) return { error: "Start the setup first." };
  if (!checkTotp(user.totpSecret, String(form.get("code") ?? ""), user.email)) return { error: "That code isn't right. Try the newest one." };
  await db.user.update({ where: { id: user.id }, data: { totpEnabled: true } });
  await audit(user.id, "2fa.enable");
  return { ok: true };
}

export async function disableTwoStep(_prev: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  if (!(await verifyPassword(String(form.get("password") ?? ""), user.passwordHash))) return { error: "Password is wrong." };
  await db.user.update({ where: { id: user.id }, data: { totpEnabled: false, totpSecret: null } });
  await audit(user.id, "2fa.disable");
  return { ok: true };
}
