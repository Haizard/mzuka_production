"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdminAccess } from "@/lib/admin-permissions";
import { canEncryptAiProviderKeys, getGeminiApiKeyStatus, removeSavedGeminiApiKey, saveGeminiApiKey, validateGeminiApiKey } from "@/lib/gemini-credentials";
import { getMinimaxApiKeyStatus, removeSavedMinimaxApiKey, saveMinimaxApiKey } from "@/lib/minimax-credentials";
import { validateMinimaxApiKey } from "@/lib/minimax-m4";

export async function getAiProviderSettingsAction() {
  await requireAdminAccess("/admin/settings");
  return {
    gemini: await getGeminiApiKeyStatus(),
    minimax: await getMinimaxApiKeyStatus(),
    encryptionReady: canEncryptAiProviderKeys(),
  };
}

export async function saveGeminiApiKeyAction(input: unknown) {
  const user = await requireAdminAccess("/admin/settings");
  const parsed = z.object({ apiKey: z.string().trim().min(20).max(500) }).safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Enter a valid Gemini API key." };
  if (!canEncryptAiProviderKeys()) return { success: false as const, error: "Configure AI_SETTINGS_ENCRYPTION_KEY or AUTH_SECRET on the app and worker before saving a key." };
  try {
    const validation = await validateGeminiApiKey(parsed.data.apiKey);
    if (!validation.success) return validation;
    await saveGeminiApiKey(parsed.data.apiKey, user.id);
    revalidatePath("/admin/settings");
    return { success: true as const };
  } catch {
    return { success: false as const, error: "Could not save the key. Verify the admin AI settings migration and database connection." };
  }
}

export async function removeGeminiApiKeyAction() {
  await requireAdminAccess("/admin/settings");
  try {
    await removeSavedGeminiApiKey();
    revalidatePath("/admin/settings");
    return { success: true as const, status: await getGeminiApiKeyStatus() };
  } catch {
    return { success: false as const, error: "Could not remove the saved Gemini key." };
  }
}

export async function saveMinimaxApiKeyAction(input: unknown) {
  const user = await requireAdminAccess("/admin/settings");
  const parsed = z.object({ apiKey: z.string().trim().min(20).max(500) }).safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Enter a valid MiniMax API key." };
  if (!canEncryptAiProviderKeys()) return { success: false as const, error: "Configure AI_SETTINGS_ENCRYPTION_KEY or AUTH_SECRET on the app and worker before saving a key." };
  try {
    const validation = await validateMinimaxApiKey(parsed.data.apiKey);
    if (!validation.success) return validation;
    await saveMinimaxApiKey(parsed.data.apiKey, user.id);
    revalidatePath("/admin/settings");
    return { success: true as const };
  } catch {
    return { success: false as const, error: "Could not save the key. Verify the admin AI settings migration and database connection." };
  }
}

export async function removeMinimaxApiKeyAction() {
  await requireAdminAccess("/admin/settings");
  try {
    await removeSavedMinimaxApiKey();
    revalidatePath("/admin/settings");
    return { success: true as const, status: await getMinimaxApiKeyStatus() };
  } catch {
    return { success: false as const, error: "Could not remove the saved MiniMax key." };
  }
}
