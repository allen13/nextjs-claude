"use client";

import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { deleteNote, togglePublished } from "./actions";

type Note = {
  id: string;
  title: string;
  body: string;
  is_published: boolean;
  created_at: string;
};

export function NoteRow({ note }: { note: Note }) {
  const [pending, startTransition] = useTransition();

  return (
    <li className="rounded-lg border border-border/60 bg-card p-4">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h3 className="truncate font-medium">{note.title}</h3>
          {note.body ? (
            <p className="mt-1 whitespace-pre-wrap text-muted-foreground text-sm">
              {note.body}
            </p>
          ) : null}
          <p className="mt-2 text-muted-foreground text-xs">
            {new Date(note.created_at).toLocaleString()} ·{" "}
            {note.is_published ? "Published" : "Private"}
          </p>
        </div>
        <div className="flex shrink-0 flex-col gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                await togglePublished(note.id, !note.is_published);
              })
            }
          >
            {note.is_published ? "Unpublish" : "Publish"}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                await deleteNote(note.id);
              })
            }
          >
            Delete
          </Button>
        </div>
      </div>
    </li>
  );
}
