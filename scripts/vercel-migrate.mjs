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
function run(args) {
  const result = spawnSync("npx", ["prisma", ...args], {
    encoding: "utf8",
    env,
    shell: process.platform === "win32",
  });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.error) throw result.error;
  return result;
}

const KNOWN_RECOVERABLE = new Set([
  "20261220120000_video_editor_studio_settings",
  "20261228200500_procedural_render_tasks",
]);

let result = run(["migrate", "deploy"]);
if (result.status !== 0) {
  const output = `${result.stdout ?? ""}\n${result.stderr ?? ""}`;
  const failedMigration = output.match(/Migration name:\s*([A-Za-z0-9_]+)/)?.[1]
    ?? output.match(/The `([A-Za-z0-9_]+)` migration started/)?.[1];
  if (!failedMigration || !KNOWN_RECOVERABLE.has(failedMigration)) {
    process.exit(result.status ?? 1);
  }

  const resolved = run(["migrate", "resolve", "--rolled-back", failedMigration]);
  if (resolved.status !== 0) process.exit(resolved.status ?? 1);
  result = run(["migrate", "deploy"]);
}
process.exit(result.status ?? 1);
