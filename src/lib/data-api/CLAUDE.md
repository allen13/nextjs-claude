# src/lib/data-api/

Owner: **db-engineer**.

Two `NeonPostgrestClient` instances against the Neon Data API: one for
server (uses `auth.token()` from `@/lib/auth/server`), one for browser
(uses `authClient.token()` from `@/lib/auth/client`).

## The JWT source

Both clients pull the JWT via `fetchWithToken(async () => (await
auth.token()).data?.token ?? null)`.

**Use `auth.token()`, NOT `auth.getAccessToken()`.** `getAccessToken` is a
Better Auth concept for fetching OAuth provider tokens (Google, GitHub,
etc.) and returns a different shape. Neon Auth's RLS JWT comes from the
`/token` endpoint, surfaced as `auth.token()`.

## Authentication is required

Every Data API call needs a JWT. There's no anonymous fallback unless we
explicitly build one (`createAuthClient(..., { allowAnonymous: true })`,
which we don't currently do). A missing/invalid JWT yields 401 with
`{"message":"missing authentication credentials..."}`.

## Env vars

- `NEON_DATA_API_URL` — server-side
- `NEXT_PUBLIC_NEON_DATA_API_URL` — browser-side (must mirror the server
  value; module throws at load time if either is missing)

## Cross-layer pointer

> Schema and RLS policies — see `src/lib/db/CLAUDE.md`.
