# Social publishing studio setup

The admin Social Publisher can publish approved video editor renders, approved AI-film episode deliveries, and completed AI-film masters. The web app queues a job; the separately running `pnpm video:worker` process uploads it. Keep that worker running for scheduled posts and queued deliveries. Large video transfers do not run inside a Vercel request.

## Environment variables

Set these in the web app and worker environments:

```dotenv
TIKTOK_CLIENT_KEY=
TIKTOK_CLIENT_SECRET=
INSTAGRAM_APP_ID=
INSTAGRAM_APP_SECRET=
SOCIAL_TOKEN_ENCRYPTION_KEY=
```

Generate the encryption key with `openssl rand -base64 32`. Keep the same key in every app and worker instance. Changing it invalidates encrypted account tokens; users will have to reconnect. YouTube reuses `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.

Register these exact OAuth callback URLs on the provider apps, replacing the host with the deployed app origin:

```text
https://YOUR_HOST/api/admin/social-publishing/oauth/tiktok
https://YOUR_HOST/api/admin/social-publishing/oauth/instagram
https://YOUR_HOST/api/admin/social-publishing/oauth/youtube
```

YouTube uses Google OAuth and requests channel read/upload access. Publish as private while setting up the app. TikTok requires Content Posting API access; until the app has passed TikTok's audit, public posting may be unavailable and the account's creator settings determine allowed privacy choices. Instagram publishing requires an eligible professional account and an approved Meta app with the Instagram publishing permission. Provider review and account eligibility are external requirements; the app cannot bypass them.

## Database and storage

Apply `prisma/migrations/20261212150000_social_publishing_studio/migration.sql` to the project database (or run the normal Prisma production migration deployment for this repo) before deploying the new routes. No production database was changed while implementing this feature.

For Instagram, the final render must be stored in R2 or S3 so Meta can fetch it from a time-limited signed URL. Local storage works only for local TikTok/YouTube worker testing and is not available to Instagram's fetch service. Keep the worker's video storage configuration and credentials aligned with the web app.

Scheduled posts run when the worker is online and polls the queue. Provider upload/review can take time. Failed posts show the provider error in the queue; verify the destination account before manually repeating a post that may have completed remotely.
