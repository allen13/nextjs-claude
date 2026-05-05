# src/components/ui/

Owner: **frontend-engineer**.

shadcn/ui primitives. **Managed by shadcn-cli — don't hand-edit.**

## Adding a new primitive

```sh
bunx --bun shadcn@latest add <name>
```

That writes the component into this folder, picking up our theme tokens
from `globals.css` automatically.

## Updating an existing primitive

If you need to bump a primitive to a newer registry version, re-run
`bunx --bun shadcn@latest add <name>` — it will overwrite. Any local
customizations get lost; if you've customized one, that's a sign it
should move out of `ui/` into `src/components/`.

## Don't put project-specific components here

Use `src/components/<name>.tsx` for components specific to this app
(navbar, providers, feature rows). `ui/` is reserved for the shadcn
surface so re-installs are non-destructive.

## Editing rules

If you find yourself opening a file in `ui/`:
- Reading: fine.
- Tweaking a className inline at the call site: preferred.
- Editing the primitive itself: probably wrong — copy it to
  `src/components/` first, edit there.
