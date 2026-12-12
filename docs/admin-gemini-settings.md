# Admin Gemini API key settings

The admin Settings page can store a Gemini API key in `AdminAiProviderSetting`. The key is encrypted with AES-256-GCM before it is written to Postgres; the browser never receives the saved value. Admin-saved credentials take precedence over `GEMINI_API_KEY`, which remains a fallback for local development and older deployments.

Before using the Settings page, apply `prisma/migrations/20261213120000_admin_ai_provider_settings/migration.sql` to the production database. The page validates new keys with Google's Gemini model-list endpoint before saving them.

Set the same `AI_SETTINGS_ENCRYPTION_KEY` on the web app and video worker. Generate one with `openssl rand -base64 32`. If it is unset, both services derive the encryption key from `AUTH_SECRET`. Keep whichever value you choose stable; changing it makes previously saved keys unreadable. If that happens, set a new key in Settings.

The encrypted database setting is shared by the AI video editor, generated-shot worker, AI film workflows, AI image studio, and creative/social campaign tools. The separate worker must be able to connect to the same database and have the same encryption secret.
