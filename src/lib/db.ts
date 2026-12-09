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
  const candidates =
    env.DATABASE_URL && isSupabaseDirectHost(env.DATABASE_URL)
      ? [...poolerCandidates, ...directCandidates]
      : [...directCandidates, ...poolerCandidates];

  const connectionString = candidates.find((value) => {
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

  return connectionString;
}

function createPrismaClient() {
  const connectionString = resolveDatabaseUrl();

  return new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
  });
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
