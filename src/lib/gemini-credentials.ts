import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";

const PROVIDER = "GEMINI";

function encryptionKey() {
  const secret = process.env.AI_SETTINGS_ENCRYPTION_KEY?.trim() || process.env.AUTH_SECRET?.trim();
  if (!secret || secret.length < 16) {
    throw new Error("Configure AI_SETTINGS_ENCRYPTION_KEY (or AUTH_SECRET) before saving an AI provider key.");
  }
  return createHash("sha256").update(`mzuka:admin-ai-provider-settings:v1:${secret}`).digest();
}

export function canEncryptAiProviderKeys() {
  const secret = process.env.AI_SETTINGS_ENCRYPTION_KEY?.trim() || process.env.AUTH_SECRET?.trim();
  return Boolean(secret && secret.length >= 16);
}

function encryptApiKey(apiKey: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(apiKey, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), encrypted].map((part) => part.toString("base64url")).join(".");
}

function decryptApiKey(value: string) {
  const [ivText, tagText, encryptedText] = value.split(".");
  if (!ivText || !tagText || !encryptedText) throw new Error("The saved Gemini key is unreadable. Enter the key again.");
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(ivText, "base64url"));
  decipher.setAuthTag(Buffer.from(tagText, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(encryptedText, "base64url")), decipher.final()]).toString("utf8");
}

function environmentApiKey() {
  const value = process.env.GEMINI_API_KEY?.trim();
  return value && !/^replace[-_]?me$/i.test(value) ? value : null;
}

/** Database setting takes precedence, so the same credential is available to the web app and worker. */
export async function getGeminiApiKey() {
  try {
    const saved = await prisma.adminAiProviderSetting.findUnique({ where: { provider: PROVIDER }, select: { encryptedApiKey: true } });
    if (saved) return decryptApiKey(saved.encryptedApiKey);
  } catch {
    return environmentApiKey();
  }
  return environmentApiKey();
}

export async function getGeminiApiKeyStatus() {
  try {
    const saved = await prisma.adminAiProviderSetting.findUnique({ where: { provider: PROVIDER }, select: { provider: true } });
    if (saved) return { configured: true, source: "admin" as const, storageReady: true };
    if (environmentApiKey()) return { configured: true, source: "environment" as const, storageReady: true };
    return { configured: false, source: "none" as const, storageReady: true };
  } catch {
    if (environmentApiKey()) return { configured: true, source: "environment" as const, storageReady: false };
    return { configured: false, source: "none" as const, storageReady: false };
  }
}

export async function saveGeminiApiKey(apiKey: string, updatedById: string) {
  const encryptedApiKey = encryptApiKey(apiKey);
  await prisma.adminAiProviderSetting.upsert({
    where: { provider: PROVIDER },
    create: { provider: PROVIDER, encryptedApiKey, updatedById },
    update: { encryptedApiKey, updatedById, updatedAt: new Date() },
  });
}

export async function removeSavedGeminiApiKey() {
  await prisma.adminAiProviderSetting.deleteMany({ where: { provider: PROVIDER } });
}

export async function validateGeminiApiKey(apiKey: string) {
  const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=1", {
    headers: { "x-goog-api-key": apiKey },
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  });
  if (response.ok) return { success: true as const };
  if (response.status === 429) return { success: false as const, error: "Google rate-limited the key check. Wait a moment and try again." };
  if (response.status === 401 || response.status === 403 || response.status === 400) {
    return { success: false as const, error: "Google rejected this key or it lacks access to the Gemini API. Check the key and API access." };
  }
  return { success: false as const, error: `Gemini key validation failed (HTTP ${response.status}). Try again shortly.` };
}
