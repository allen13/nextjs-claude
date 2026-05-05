# src/app/api/

Owner: **backend-engineer**.

This folder holds **only** the Neon Auth proxy:

```
src/app/api/auth/[...path]/route.ts  →  exports auth.handler() (GET, POST)
```

That handler proxies all `/api/auth/*` requests to the upstream Neon Auth
instance, signs the session-data cookie, and surfaces the standard Better
Auth endpoints (`/api/auth/sign-up/email`, `/api/auth/get-session`,
`/api/auth/token`, etc.).

## Don't add unrelated route handlers here

Server Actions are almost always a better fit for our patterns:
- Actions are co-located with the page that uses them.
- They auto-handle CSRF, can `revalidatePath`, and integrate with React's
  pending state via `useFormStatus`.
- The auth boundary is one line (`await requireSession()`) instead of
  manually checking cookies.

If you genuinely need a route handler (e.g., a webhook, a non-Next-form
external integration, or a streaming response that doesn't fit Server
Actions), put it in a new sibling folder (`src/app/api/<purpose>/`) and
document why in this CLAUDE.md.
