import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
};

/**
 * Supabase's direct host (db.<ref>.supabase.co) is IPv6 only and cannot be
 * reached from IPv4-only networks such as Vercel's build and function runtime.
 */
function isSupabaseDirectHost(value: string) {
  try {
    return /^db\.[a-z0-9]+\.supabase\.co$/i.test(new URL(value).hostname);
  } catch {
    return false;
  }
}

/**
 * Supabase's Supavisor pooler rejects the bare `postgres` user. It needs the
 * tenant-qualified name `postgres.<project-ref>`. Find the ref in any env value.
 */
export function findProjectRef(env: Record<string, string | undefined>) {
  const explicit = env.SUPABASE_PROJECT_REF;
  if (explicit && /^[a-z0-9]{15,}$/i.test(explicit)) {
    return explicit;
  }

  for (const value of Object.values(env)) {
    if (!value) continue;
    const pooler = value.match(/\/\/postgres\.([a-z0-9]{15,}):/i);
    if (pooler) return pooler[1];
    const direct = value.match(/@db\.([a-z0-9]{15,})\.supabase\.co/i);
    if (direct) return direct[1];
  }

  return undefined;
}

/** Qualify a bare `postgres` user on a Supabase pooler host with the project ref. */
export function qualifyPoolerUser(
  connectionString: string,
  env: Record<string, string | undefined> = process.env,
) {
  let url: URL;
  try {
    url = new URL(connectionString);
  } catch {
    return connectionString;
  }

  if (!/\.pooler\.supabase\.com$/i.test(url.hostname)) return connectionString;
  if (url.username !== "postgres") return connectionString;

  const ref = findProjectRef(env);
  if (!ref) return connectionString;

  url.username = `postgres.${ref}`;
  return url.toString();
}

/**
 * Vercel keeps a value exactly as it was pasted. A value copied from a .env
 * file often arrives with quotes around it, so remove them here.
 */
export function cleanEnvValue(value: string | undefined) {
  if (!value) return undefined;
  let text = value.trim();
  while (
    text.length >= 2 &&
    ((text.startsWith('"') && text.endsWith('"')) ||
      (text.startsWith("'") && text.endsWith("'")) ||
      (text.startsWith("`") && text.endsWith("`")))
  ) {
    text = text.slice(1, -1).trim();
  }
  return text || undefined;
}

export function resolveDatabaseUrl(env: Record<string, string | undefined> = process.env) {
  const poolerCandidates = [
    env.SESSION_POOLER_URL,
    env.SESSION_POOLER_CONNECTION_SKILL,
    env.POSTGRES_URL,
    env.POSTGRES_PRISMA_URL,
    env.POSTGRES_URL_NON_POOLING,
  ];
  const directCandidates = [env.DATABASE_URL, env.DIRECT_URL];

  // A reachable pooler beats an unreachable direct host.
  const orderedCandidates =
    env.DATABASE_URL && isSupabaseDirectHost(env.DATABASE_URL)
      ? [...poolerCandidates, ...directCandidates]
      : [...directCandidates, ...poolerCandidates];

  // Transaction-mode poolers (port 6543, pgbouncer=true) release the
  // connection after each query. Prefer them over session-mode poolers
  // (port 5432), which hold one client per connection and exhaust the
  // small session pool on Vercel.
  const isTransactionPooler = (value: string | undefined) => {
    if (!value) return false;
    return /[:/]6543\b/.test(value) || /pgbouncer=true/i.test(value);
  };
  const candidates = [
    ...orderedCandidates.filter(isTransactionPooler),
    ...orderedCandidates.filter((value) => !isTransactionPooler(value)),
  ];

  const connectionString = candidates.map(cleanEnvValue).find((value) => {
    if (!value) return false;
    if (/[\s"'`]/.test(value)) {
      return false;
    }
    return value.startsWith("postgresql://") || value.startsWith("postgres://");
  });

  if (!connectionString) {
    throw new Error(
      "No valid PostgreSQL connection string found. Set DATABASE_URL or a compatible Vercel/Supabase variable.",
    );
  }

  return qualifyPoolerUser(connectionString, env);
}

function createPrismaClient() {
  const connectionString = resolveDatabaseUrl();

  return new PrismaClient({
    adapter: new PrismaPg({
      connectionString,
      keepAlive: true,
      max: 5,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    }),
  });
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

// Keep one client per process in production too, so a warm Vercel function
// instance does not open a new connection on every request.
globalForPrisma.prisma = prisma;
