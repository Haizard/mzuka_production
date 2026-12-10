import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma, resolveDatabaseUrl } from "@/lib/db";

const STAFF_ROLES = ["FOUNDER", "ADMIN", "STAFF"];

const KNOWN_VARIABLES = [
  "DATABASE_URL",
  "DIRECT_URL",
  "SESSION_POOLER_URL",
  "SESSION_POOLER_CONNECTION_SKILL",
  "POSTGRES_URL",
  "POSTGRES_PRISMA_URL",
  "POSTGRES_URL_NON_POOLING",
  "SUPABASE_PROJECT_REF",
];

/**
 * Shows which database the deployment tries to reach, and whether the login
 * works. It never returns a password. Only approved staff accounts may read
 * it, because it shows host, user and error text.
 */
export async function GET() {
  const user = await getCurrentUser();

  if (!user || !STAFF_ROLES.includes(user.role) || user.approvalStatus !== "APPROVED") {
    return NextResponse.json({ ok: false, error: "Not allowed." }, { status: 403 });
  }

  const present = KNOWN_VARIABLES.filter((name) => Boolean(process.env[name]));

  let connectionString: string;
  try {
    connectionString = resolveDatabaseUrl();
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        stage: "config",
        error: error instanceof Error ? error.message : "Unknown error",
        presentVariables: present,
        hint: "Set DATABASE_URL to the Supabase pooler URL with the postgres.<project-ref> user.",
      },
      { status: 500 },
    );
  }

  const url = new URL(connectionString);
  const trouble: string[] = [];
  if (url.hostname.startsWith("db.") && url.hostname.endsWith(".supabase.co")) {
    trouble.push("This is the Supabase direct host. It is IPv6 only and Vercel cannot reach it.");
  }
  if (url.hostname.endsWith(".pooler.supabase.com") && url.username === "postgres") {
    trouble.push("The pooler user must be postgres.<project-ref>, not postgres.");
  }
  if (!url.password) {
    trouble.push("The URL has no password.");
  }

  try {
    const rows = await prisma.$queryRaw<Array<{ users: bigint }>>`SELECT count(*)::bigint AS users FROM "User"`;
    return NextResponse.json({
      ok: true,
      stage: "query",
      host: url.hostname,
      port: url.port,
      user: url.username,
      database: url.pathname.replace("/", "") || "postgres",
      passwordLength: url.password.length,
      users: Number(rows[0]?.users ?? 0),
      presentVariables: present,
      trouble,
    });
  } catch (error) {
    const message = (error instanceof Error ? error.message : String(error)).replace(
      url.password ? encodeURIComponent(url.password) : "",
      "***",
    );
    const code = (error as { code?: string }).code;
    return NextResponse.json(
      {
        ok: false,
        stage: "connect",
        code: code ?? null,
        error: message,
        host: url.hostname,
        port: url.port,
        user: url.username,
        passwordLength: url.password.length,
        presentVariables: present,
        trouble,
      },
      { status: 500 },
    );
  }
}
