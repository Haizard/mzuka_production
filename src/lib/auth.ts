import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";

const sessionCookieName = "mg_session";
const sessionMaxAgeSeconds = 60 * 60 * 24 * 7;

type SessionPayload = {
  userId: string;
  expiresAt: number;
};

type SessionUser = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: "FOUNDER" | "ADMIN" | "STAFF" | "CLIENT";
  staffRole: string | null;
  approvalStatus: "PENDING" | "APPROVED" | "REJECTED" | "SUSPENDED" | "DEACTIVATED";
  isProductionManager: boolean;
  createdAt: Date;
};

async function findSessionUser(id: string) {
  const users = await prisma.$queryRaw<SessionUser[]>(Prisma.sql`
    SELECT "id", "name", "email", "phone", "role", "staffRole", "approvalStatus", "isProductionManager", "createdAt"
    FROM "User"
    WHERE "id" = ${id}
    LIMIT 1
  `);

  return users[0] ?? null;
}

function getAuthSecret() {
  const secret = process.env.AUTH_SECRET;

  if (!secret || secret.length < 16) {
    throw new Error("AUTH_SECRET must be set to a long random value.");
  }

  return secret;
}

function base64UrlEncode(value: string) {
  return Buffer.from(value).toString("base64url");
}

function base64UrlDecode(value: string) {
  return Buffer.from(value, "base64url").toString("utf8");
}

function sign(value: string) {
  return createHmac("sha256", getAuthSecret()).update(value).digest("base64url");
}

function verifySignature(value: string, signature: string) {
  const expected = sign(value);
  const expectedBuffer = Buffer.from(expected);
  const actualBuffer = Buffer.from(signature);

  if (expectedBuffer.length !== actualBuffer.length) {
    return false;
  }

  return timingSafeEqual(expectedBuffer, actualBuffer);
}

function createSessionToken(payload: SessionPayload) {
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  return `${encodedPayload}.${sign(encodedPayload)}`;
}

function readSessionToken(token?: string): SessionPayload | null {
  if (!token) {
    return null;
  }

  const [encodedPayload, signature] = token.split(".");

  if (!encodedPayload || !signature || !verifySignature(encodedPayload, signature)) {
    return null;
  }

  try {
    const payload = JSON.parse(base64UrlDecode(encodedPayload)) as SessionPayload;

    if (!payload.userId || payload.expiresAt < Date.now()) {
      return null;
    }

    return payload;
  } catch {
    return null;
  }
}

export async function createUserSession(userId: string) {
  const cookieStore = await cookies();
  const token = createSessionToken({
    userId,
    expiresAt: Date.now() + sessionMaxAgeSeconds * 1000,
  });

  cookieStore.set(sessionCookieName, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: sessionMaxAgeSeconds,
    path: "/",
  });
}

export async function clearUserSession() {
  const cookieStore = await cookies();
  cookieStore.delete(sessionCookieName);
}

export async function getCurrentUser() {
  const cookieStore = await cookies();
  const payload = readSessionToken(cookieStore.get(sessionCookieName)?.value);

  if (!payload) {
    return null;
  }

  const user = await findSessionUser(payload.userId);

  // Client registration is open. Activate legacy client accounts that were
  // left pending by the former admin-approval workflow, but do not change
  // explicitly rejected, suspended, or deactivated accounts.
  if (user?.role === "CLIENT" && user.approvalStatus === "PENDING") {
    const decidedAt = new Date();
    const changed = await prisma.$transaction(async (tx) => {
      const result = await tx.user.updateMany({
        where: { id: user.id, role: "CLIENT", approvalStatus: "PENDING" },
        data: { approvalStatus: "APPROVED" },
      });

      if (result.count > 0) {
        await tx.clientApproval.updateMany({
          where: { clientId: user.id, status: "PENDING" },
          data: {
            status: "APPROVED",
            decidedAt,
            notes: "Automatically approved under the open client registration policy.",
          },
        });
      }

      return result.count;
    });

    if (changed > 0) return { ...user, approvalStatus: "APPROVED" as const };

    // Another request or an administrator may have changed the account while
    // this request was running. Return the current database state.
    return findSessionUser(user.id);
  }

  return user;
}

export async function requireUser() {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/login");
  }

  return user;
}

export async function requireApprovedUser() {
  const user = await requireUser();

  if (user.approvalStatus !== "APPROVED") {
    redirect("/pending-approval");
  }

  return user;
}

export async function requireAdmin() {
  const user = await requireApprovedUser();

  if (user.approvalStatus === "DEACTIVATED") {
    clearUserSession();
    redirect("/login?error=account-deactivated");
  }

  if (!["FOUNDER", "ADMIN", "STAFF"].includes(user.role)) {
    redirect("/client");
  }

  return user;
}
