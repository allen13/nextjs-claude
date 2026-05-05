# src/lib/db/

Owner: **db-engineer**.

Drizzle schema + client. The full RLS recipe and migration workflow live in
`.claude/agents/db-engineer.md` — this file is the bare-minimum context
auto-loaded for anyone editing here.

## Conventions

- `casing: "snake_case"` is set globally in `drizzle.config.ts` and on the
  `drizzle()` instance. Field names are camelCase in TS, snake_case in SQL.
  Don't override per-column.
- Every user-scoped table gets `enableRLS()` plus a `crudPolicy({ role:
  authenticatedRole, ... })` and a `crudPolicy({ role: anonymousRole,
  ... })`. See `notes` for the canonical shape.
- `userId` columns default to `sql\`(auth.user_id())\`` so RLS auto-stamps
  the inserter.

## Things to avoid

- **Don't `export { usersSync }` from schema.ts.** That table is managed by
  Neon Auth in the `neon_auth` schema; a `CREATE TABLE` for it in your
  migration will collide. If you need to query it, import from
  `drizzle-orm/neon` directly at the call site.
- Don't write to columns the RLS policy doesn't grant (e.g., trying to
  `insert({ userId: ... })` instead of letting `auth.user_id()` default
  it). PostgREST will succeed but RLS will silently filter.

## Migration gotchas

- `bun run db:migrate` can exit non-zero with no error text. If that
  happens, run `bun run db:pull` (read-only) to inspect the live schema —
  most "silent" failures are CREATE TABLE collisions.
- `bun run db:push` falsely flags `ALTER COLUMN ... SET DEFAULT
  (auth.user_id())` as a needed change even after applying. Drizzle-kit
  can't represent SQL function defaults in its diff. Ignore.

## Cross-layer pointer

> Auth context comes via `requireSession()` — see `src/lib/auth/CLAUDE.md`
> if you need to understand how the JWT gets into a Data API call.
