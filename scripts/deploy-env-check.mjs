// Verifies deploy/runtime environment variable presence without printing secret values.
// Usage: node scripts/deploy-env-check.mjs [--strict]
// Exit code 0 when required groups are present; 1 when a required group is missing (or --strict and any warning is missing).

import fs from "node:fs";
import path from "node:path";

function loadEnvFile(filename) {
  const fullPath = path.resolve(process.cwd(), filename);
  if (!fs.existsSync(fullPath)) return;
  const content = fs.readFileSync(fullPath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const match = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!match) continue;
    const [, key, rawValue] = match;
    if (process.env[key] !== undefined) continue;
    let value = rawValue.trim();
    if ((value.startsWith("\"") && value.endsWith("\"")) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}

loadEnvFile(".env.local");
loadEnvFile(".env");

const PLACEHOLDER_PATTERN = /^(replace|change|todo|your[-_]|example|placeholder|sk_test_replace|pk_test_replace|whsec_replace)/i;

function stateOf(names) {
  const values = names.map((name) => ({ name, value: process.env[name]?.trim() ?? "" }));
  const set = values.filter((item) => item.value.length > 0);
  const placeholders = set.filter((item) => PLACEHOLDER_PATTERN.test(item.value));
  if (set.length === 0) {
    return {
      ok: false,
      status: "MISSING",
      names: values.map((item) => `${item.name}=missing`),
    };
  }
  if (set.length === placeholders.length) {
    return {
      ok: false,
      status: "PLACEHOLDER",
      names: values.map((item) => `${item.name}=${item.value ? "placeholder" : "missing"}`),
    };
  }
  return {
    ok: true,
    status: placeholders.length > 0 ? "SET (some placeholder)" : "SET",
    names: values.map((item) => `${item.name}=${item.value ? (PLACEHOLDER_PATTERN.test(item.value) ? "placeholder" : "set") : "missing"}`),
  };
}

// allOf: every listed variable must be set.
// anyOf: at least one alternative must be fully set (each alternative is a list of variables).
const groups = [
  {
    label: "Core web",
    required: true,
    allOf: ["DATABASE_URL", "AUTH_SECRET"],
    anyOf: [["NEXT_PUBLIC_APP_URL"], ["NEXT_PUBLIC_BASE_URL"]],
  },
  { label: "Database migrations (session pooler)", required: true, allOf: ["SESSION_POOLER_URL"] },
  { label: "AI Film video provider (FAL)", required: true, anyOf: [["FAL_KEY"], ["FAL_API_KEY"]] },
  { label: "Story planner provider", required: true, anyOf: [["GEMINI_API_KEY"], ["OPENROUTER_API_KEY"]] },
  { label: "Worker/cron control", required: true, allOf: ["CRON_SECRET"] },
  { label: "Media storage", required: true, anyOf: [["AWS_S3_BUCKET"], ["CLOUDFLARE_R2_BUCKET"]] },
  {
    label: "Storage credentials",
    required: true,
    anyOf: [["AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY"], ["CLOUDFLARE_ACCESS_KEY_ID", "CLOUDFLARE_SECRET_ACCESS_KEY"], ["CLOUDFLARE_ACCESS_KEY_ID", "CLOUDFLARE_SECRECT_ACCESS_KEY"]],
  },
  { label: "OpenRouter text/image/video configuration", required: false, allOf: ["OPENROUTER_API_KEY", "OPENROUTER_TEXT_MODEL_ID", "OPENROUTER_IMAGE_MODEL_ID", "OPENROUTER_VIDEO_MODEL_ID"] },
  { label: "OpenRouter TTS configuration", required: false, allOf: ["OPENROUTER_TTS_MODEL_ID"] },
  { label: "Whisper subtitle recognition (optional flag)", required: false, allOf: ["VIDEO_EDITOR_WHISPER_ENABLED"] },
];

let failed = false;
let missingOptional = false;
console.log("Deploy environment presence check (values are never printed)");
for (const group of groups) {
  const requiredChecks = (group.allOf ?? []).map((name) => ({ label: name, ...stateOf([name]) }));
  const alternativeChecks = (group.anyOf ?? []).map((names) => ({ label: names.join(" + "), ...stateOf(names) }));
  const allOk = requiredChecks.every((check) => check.ok);
  const anyOk = alternativeChecks.length === 0 || alternativeChecks.some((check) => check.ok);
  const groupOk = allOk && anyOk;
  if (!groupOk && group.required) failed = true;
  if (!groupOk && !group.required) missingOptional = true;
  const status = groupOk ? "OK" : group.required ? "MISSING (required)" : "optional / not set";
  console.log(`\n[${status}] ${group.label}`);
  for (const check of [...requiredChecks, ...alternativeChecks]) {
    console.log(`  ${check.label}: ${check.status} (${check.names.join(", ")})`);
  }
}

console.log("\nNo secret values were printed. Rotate any leaked OPENROUTER_API_KEY manually in the OpenRouter dashboard and update Vercel + Contabo worker envs.");
process.exit(failed || (process.argv.includes("--strict") && missingOptional) ? 1 : 0);
