import "dotenv/config";
import { defineConfig } from "prisma/config";

function isSupabaseDirectHost(value: string) {
  try {
    return /^db\.[a-z0-9]+\.supabase\.co$/i.test(new URL(value).hostname);
  } catch {
    return false;
  }
}

function findProjectRef() {
  const explicit = process.env.SUPABASE_PROJECT_REF;
  if (explicit && /^[a-z0-9]{15,}$/i.test(explicit)) {
    return explicit;
  }

  for (const value of Object.values(process.env)) {
    if (!value) continue;
    const pooler = value.match(/\/\/postgres\.([a-z0-9]{15,}):/i);
    if (pooler) return pooler[1];
    const direct = value.match(/@db\.([a-z0-9]{15,})\.supabase\.co/i);
    if (direct) return direct[1];
  }

  return undefined;
}

function qualifyPoolerUser(connectionString: string) {
  let url: URL;
  try {
    url = new URL(connectionString);
  } catch {
    return connectionString;
  }

  if (!/\.pooler\.supabase\.com$/i.test(url.hostname)) return connectionString;
  if (url.username !== "postgres") return connectionString;

  const ref = findProjectRef();
  if (!ref) return connectionString;

  url.username = `postgres.${ref}`;
  return url.toString();
}

function cleanEnvValue(value: string | undefined) {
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

function resolveDatabaseUrl() {
  const poolerCandidates = [
    process.env.SESSION_POOLER_URL,
    process.env.SESSION_POOLER_CONNECTION_SKILL,
    process.env.POSTGRES_URL,
    process.env.POSTGRES_PRISMA_URL,
    process.env.POSTGRES_URL_NON_POOLING,
  ];
  const directCandidates = [process.env.DATABASE_URL, process.env.DIRECT_URL];

  const candidates =
    process.env.DATABASE_URL && isSupabaseDirectHost(process.env.DATABASE_URL)
      ? [...poolerCandidates, ...directCandidates]
      : [...directCandidates, ...poolerCandidates];

  const connectionString = candidates.map(cleanEnvValue).find((value) => {
    if (!value) return false;
    if (/[\s"'`]/.test(value)) {
      return false;
    }
    return value.startsWith("postgresql://") || value.startsWith("postgres://");
  });

  return connectionString ? qualifyPoolerUser(connectionString) : connectionString;
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: resolveDatabaseUrl(),
  },
});
