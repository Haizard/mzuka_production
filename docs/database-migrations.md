# Database migrations and baseline state

Last updated: 2026-12-07

The PostgreSQL schema has been maintained through three different mechanisms, which is why
`prisma migrate deploy` could not be trusted before now:

1. `prisma/migrations/` — the Prisma migration history. It contains only
   `20260627132013_init` (core tables) and `20260627142653_phase3_production_management`
   (production pipeline tables), plus four loose `*-migration.sql` scripts written for the
   Supabase SQL editor rather than for Prisma.
2. `supabase/migrations/` — 21 Supabase CLI migrations covering RLS, finance, AI command
   center, equipment, bookings v2 and direct messages/meetings. These were applied to the
   hosted database and fetched locally, but Prisma does not track them.
3. `prisma db push` / Supabase MCP `apply_migration` — used for several later tables
   (finance, academy, HR, equipment, video editing) and for the `VideoEditJob` table.
   These left no Prisma migration at all.

## State after this change

`prisma/migrations/20261207120000_video_edit_job/migration.sql` adds the missing
`VideoEditJob` table, its three enums and the `MediaStorageProvider` enum.

The statements are deliberately idempotent (`IF NOT EXISTS`, `DO $$` guards around
`CREATE TYPE` and `ADD CONSTRAINT`). That means:

- On the current hosted database, where the table already exists from `db push`, the
  migration applies cleanly and changes nothing.
- On a database built only from `prisma/migrations`, it creates the table with the shape
  Prisma Client expects.

The migration does **not** add RLS or the `service_role` bypass policy for `VideoEditJob`.
Tables created through `db push` on this project have had RLS enabled through Supabase
migrations; if this table was created that way it still needs the same policy. Check with:

```sql
select relname, relrowsecurity from pg_class where relname = 'VideoEditJob';
```

## Baselining an existing database

`prisma migrate deploy` refuses to run on a database whose `_prisma_migrations` table does
not match the migration folder. To adopt an existing database without recreating it, mark
the already-present migrations as applied:

```bash
# 1. Confirm nothing in the schema is missing (connection string from .env)
npx prisma migrate status

# 2. Mark the existing migrations as already applied, oldest first
npx prisma migrate resolve --applied 20260627132013_init
npx prisma migrate resolve --applied 20260627142653_phase3_production_management
npx prisma migrate resolve --applied 20261207120000_video_edit_job
```

`migrate resolve --applied` only writes a row to `_prisma_migrations`; it does not execute
the migration SQL. Run it against a database whose schema already contains those objects,
and verify with `npx prisma migrate status` afterwards.

## Rules for future schema changes

- Generate migrations with `npx prisma migrate diff --from-schema-datamodel <old> --to-schema-datamodel prisma/schema.prisma --script` (offline, no shadow database needed) or `npx prisma migrate dev` when a shadow database is available.
- Do not use `prisma db push` against a shared or production database; it bypasses history.
- Apply production DDL only through the deployment's controlled database-change process.
  This repository does not automate that step.
- Keep `supabase/migrations/` for RLS and role work; keep `prisma/migrations/` for schema
  shape. Record which one owns a change in `docs/build-process.md`.
