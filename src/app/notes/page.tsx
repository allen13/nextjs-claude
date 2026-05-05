import { Button } from "@/components/ui/button";
import { requireSession } from "@/lib/auth/require-session";
import { dataApi } from "@/lib/data-api/server";
import { createNote } from "./actions";
import { NoteRow } from "./note-row";

export const dynamic = "force-dynamic";

type NoteRecord = {
  id: string;
  title: string;
  body: string;
  is_published: boolean;
  created_at: string;
};

async function submitNote(formData: FormData) {
  "use server";
  await createNote(formData);
}

export default async function NotesPage() {
  const session = await requireSession();
  const { data: notes, error } = await dataApi
    .from("notes")
    .select("id, title, body, is_published, created_at")
    .order("created_at", { ascending: false });

  const rows = (notes ?? []) as NoteRecord[];

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6">
      <header className="mb-8">
        <h1 className="font-heading font-semibold text-3xl">Notes</h1>
        <p className="mt-2 text-muted-foreground text-sm">
          Signed in as {session.user.email}. RLS scopes every read and write to{" "}
          <code className="text-xs">user_id = auth.user_id()</code>, so the rows
          below are yours alone.
        </p>
      </header>

      <form
        action={submitNote}
        className="mb-8 space-y-3 rounded-lg border border-border/60 bg-card p-4"
      >
        <div className="space-y-1">
          <label htmlFor="title" className="font-medium text-sm">
            Title
          </label>
          <input
            id="title"
            name="title"
            required
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
        <div className="space-y-1">
          <label htmlFor="body" className="font-medium text-sm">
            Body
          </label>
          <textarea
            id="body"
            name="body"
            rows={3}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="isPublished" className="size-4" />
          Publish (visible to anonymous visitors via RLS)
        </label>
        <Button type="submit" size="sm">
          Add note
        </Button>
      </form>

      {error ? (
        <p className="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-destructive text-sm">
          {error.message}
        </p>
      ) : rows.length > 0 ? (
        <ul className="space-y-3">
          {rows.map((note) => (
            <NoteRow key={note.id} note={note} />
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground text-sm">
          No notes yet — create one above.
        </p>
      )}
    </main>
  );
}
