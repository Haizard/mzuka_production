import { spawnSync } from "node:child_process";

function clean(value) {
  if (!value) return "";
  return value.trim().replace(/^['`"]|['`"]$/g, "");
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

const env = { ...process.env, DATABASE_URL: migrationUrl() };
function run(args, stdio = "inherit") {
  return spawnSync("npx", ["prisma", ...args], {
    stdio,
    env,
    shell: process.platform === "win32",
  });
}

// Known migrations that may have a failed record from a previously-broken SQL file.
// These migrations are idempotent (IF NOT EXISTS / safe DDL), so resolving as rolled-back then reapplying is safe.
const KNOWN_RECOVERABLE = ["20261220120000_video_editor_studio_settings"];

let result = run(["migrate", "deploy"]);
if (result.error) throw result.error;
if (result.status !== 0) {
  let recovered = false;
  for (const name of KNOWN_RECOVERABLE) {
    const resolved = run(["migrate", "resolve", "--rolled-back", name]);
    if (!resolved.error && resolved.status === 0) recovered = true;
  }
  if (recovered) {
    result = run(["migrate", "deploy"]);
    if (result.error) throw result.error;
  }
}
process.exit(result.status ?? 1);
