# D1 migrations (pagerpete)

Forward-only SQL under this directory. Wrangler applies them in lexical order via `migrations_dir` in `wrangler.jsonc`.

## Rules

1. **Never edit a migration that has already been applied** in production or shared environments. Add a new `NNNN_description.sql` instead.
2. **New migrations must not use `IF NOT EXISTS`** on tables or indexes (baseline `0001` / `0002` used `IF NOT EXISTS` historically; do not extend that pattern).
3. **Migrate before deploy**: run `npx wrangler d1 migrations apply pagerpete --remote` (owner machine only) after CI is green and before `wrangler deploy`.
4. Local dev: `make migrate-local` then `make seed` (optional `--scenario=ok|degraded|burn|stale`).

## Checksums

Existing migration file bodies are checksum-guarded in `test-scripts/migrations-discipline.test.mjs` (`test/fixtures/migration-checksums.json`). Update the JSON only when intentionally replacing an unapplied migration.

## Test schema parity

Vitest/miniflare bootstraps D1 from `INIT_MIGRATION_QUERIES` in `test/fixtures/schema.ts`, which is built from migration files `0001` through `0007`.
