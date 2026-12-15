import { spawnSync } from "node:child_process";

function clean(value) {
  if (!value) return "";
  return value.trim().replace(/^['"`]|['"`]$/g, "");
}

function migrationUrl() {
  const candidates = [
    process.env.DIRECT_URL,
    process.env.POSTGRES_URL_NON_POOLING,
    process.env.DATABASE_URL,
  ].map(clean).filter(Boolean);
  if (!candidates[0]) throw new Error("Set DIRECT_URL or POSTGRES_URL_NON_POOLING for Prisma migrations.");

  const url = new URL(candidates[0]);
  if (url.hostname.endsWith(".pooler.supabase.com") && url.port === "6543") {
    url.port = "5432";
  }
  return url.toString();
}

const result = spawnSync("npx", ["prisma", "migrate", "deploy"], {
  stdio: "inherit",
  env: { ...process.env, DATABASE_URL: migrationUrl() },
  shell: process.platform === "win32",
});

if (result.error) throw result.error;
process.exit(result.status ?? 1);
