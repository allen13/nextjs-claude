# src/lib/auth/

Owner: **backend-engineer**.

Server-side `createNeonAuth` instance, browser `createAuthClient`, and the
`requireSession()` helper. The full middleware-bug context lives in
`.claude/agents/backend-engineer.md` — this file is the bare-minimum
context auto-loaded for anyone editing here.

## The middleware POST bug (`@neondatabase/auth@0.3.0-beta`)

`processAuthMiddleware` forwards `request.method` when calling
`/get-session` upstream. Neon Auth's `/get-session` is GET-only, so any
POST to a route in the middleware matcher 404s the session check and
redirects to `loginUrl`. This breaks Server Actions and form submissions.

**Workaround:** the `auth.middleware()` matcher in `src/middleware.ts` is
restricted to GET-only protected routes (currently `/account/:path*`). For
any route that accepts POST (Server Actions, form posts), call
`requireSession()` from `require-session.ts` at the top of the page AND
inside every action.

```ts
// page.tsx
const session = await requireSession();

// actions.ts
export async function createThing(fd: FormData) {
  await requireSession();
  // ...
}
```

`requireSession()` returns the session data (with user) and `redirect()`s
to `/auth/sign-in` if absent. Page must be `force-dynamic`.

## Env vars

- `NEON_AUTH_BASE_URL` — base URL for the Neon Auth instance. **Must
  include the `/<db>/auth` path suffix** (e.g.,
  `https://ep-xxx.neonauth.<region>.aws.neon.tech/neondb/auth`). The
  package literally does `${baseUrl}/get-session` — bare hostname returns
  404. The path suffix is undocumented; derive it from the Neon Console
  Data API URL by replacing `apirest` with `neonauth` and appending
  `/<db>/auth`.
- `NEON_AUTH_COOKIE_SECRET` — must be ≥32 chars (`openssl rand -base64 32`).

## API surface

- Server: `auth.getSession()`, `auth.signIn.email()`, `auth.signOut()`,
  `auth.token()` (for Data API JWT), `auth.handler()` (for the API route),
  `auth.middleware({ loginUrl })` (with the POST limitation above).
- Browser: `authClient.signIn.email()`, `authClient.token()`, etc.
  (Picks up `/api/auth` automatically — `createAuthClient()` takes no args.)

## Cross-layer pointer

> Schema/RLS policies that consume `auth.user_id()` — see
> `src/lib/db/CLAUDE.md`. Data API client wiring — see
> `src/lib/data-api/CLAUDE.md`.
