# tests/integration/

Owner: **backend-engineer**.

End-to-end integration tests that hit the running dev server with a cookie
jar. Helpers in `helpers.ts`, env loader in `env.ts`.

## Opt-in only

The whole suite is gated on `RUN_INTEGRATION=1`:

```ts
const RUN = process.env.RUN_INTEGRATION === "1";
describe.skipIf(!RUN)("...", () => { ... });
```

Default `bun test` (Stop hook) runs them as **skipped**, which keeps the
hook fast AND avoids polluting the Neon Auth user table on every assistant
turn. To run for real: `bun run test:integration`.

## Conventions

- Each test run creates timestamped throwaway users (`Date.now()` in the
  email). There's no cleanup; the Neon Auth user table accumulates noise
  over time. Accept it.
- Each note/resource title also gets a `[itest <stamp>]` prefix so we can
  filter rows for the current run without seeing leftovers from prior runs.
- Use the helpers (`signUp`, `signIn`, `signOut`, `getSession`, `getJwt`,
  `dataApiAs(jwt)`) — don't rebuild the cookie-jar logic per test.
- Auth flows hit `localhost:3000/api/auth/*`. Notes/data CRUD goes
  straight to the Neon Data API with the JWT (mirrors what
  `src/lib/data-api/server.ts` and `client.ts` do in production).

## Pre-flight

`beforeAll(async () => { await ensureServerLive(); });` — fails fast with
an instructive message if `bun dev` isn't running.

## Adding a test for a new resource

When the feature-router or backend-engineer adds an RLS-protected
resource, also extend the integration suite (or copy `notes-rls.test.ts`
to `<resource>-rls.test.ts`) covering at minimum:

1. User A inserts a row; `user_id` matches the session.
2. User A sees their own row.
3. User B (separate sign-up) does NOT see User A's private row.
4. User B sees User A's published row (if the schema has an `is_published`
   read-policy escape).
5. User B's `delete()` against User A's row affects 0 rows.
