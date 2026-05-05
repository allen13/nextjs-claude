# src/app/

Owner: **backend-engineer** (server bits) and **frontend-engineer** (client `.tsx`).

App Router routes. Each feature folder follows a consistent shape:

```
src/app/<feature>/
├── page.tsx       # server component, requireSession, fetch via Data API
├── actions.ts     # "use server" — mutations, requireSession at top of each
└── <row>.tsx      # "use client" — interactive bits (buttons, useTransition)
```

## Conventions

### Pages

- `export const dynamic = "force-dynamic"` on any page that calls
  `requireSession()` or `auth.getSession()`. Static rendering will fail or
  cache stale auth.
- Page reads data; passes serializable props to client components.

### Server Actions

- First line: `await requireSession()`.
- Last lines (on success): `revalidatePath("/<route>")` then return.
- A Server Action with a return value won't fit `<form action={...}>`
  directly. If the action returns `{error: string | null}` or similar,
  wrap it in a `void`-returning inline server function:

```tsx
async function submitNote(formData: FormData) {
  "use server";
  await createNote(formData);  // discard the return value
}

<form action={submitNote}>
```

### Auth pages

`src/app/auth/[pathname]/page.tsx` is a catch-all using `<AuthView
pathname={pathname} />` from `@neondatabase/auth-ui`. Don't add separate
sign-in / sign-up pages — the AuthView handles all flows.

## Cross-layer pointer

> Auth helpers (`requireSession`) live in `src/lib/auth/`. RLS schemas
> live in `src/lib/db/`. Client interaction patterns live in
> `src/components/`.
