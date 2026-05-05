# src/components/

Owner: **frontend-engineer**.

Project-specific React components. shadcn primitives live in `ui/`
(separate ownership rules — see `ui/CLAUDE.md`).

## Conventions

- `"use client"` at the top of any file using hooks/state/effects/event
  handlers.
- Project providers live in `providers/`. The full app is already wrapped
  in `NeonAuthProvider` from `src/app/layout.tsx` — don't re-wrap.
- Feature row components (e.g., `notes/note-row.tsx`) live next to their
  page in `src/app/<feature>/`, NOT in `src/components/`. This folder is
  for cross-feature components (navbar, providers, layout pieces).

## Server-action wiring

For non-form interactions (delete buttons, toggles), import the action
from the page's `actions.ts` and call inside `useTransition`:

```tsx
"use client";
import { useTransition } from "react";
import { deleteNote } from "@/app/notes/actions";

export function DeleteButton({ id }: { id: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      disabled={pending}
      onClick={() => startTransition(async () => { await deleteNote(id); })}
    >
      Delete
    </Button>
  );
}
```

For form submissions, use `<form action={serverAction}>` directly — the
page handles the wrap to `Promise<void>` if the action returns a value.

## Auth UI

Use `SignedIn` / `SignedOut` from `@neondatabase/auth-ui` for conditional
rendering. `<UserButton />` shows the avatar + sign-out menu (already
wired in the navbar).

## Cross-layer pointer

> Server-side data fetching and Server Actions live in `src/app/`. Auth
> helpers in `src/lib/auth/`.
