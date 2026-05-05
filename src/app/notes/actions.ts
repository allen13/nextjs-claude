"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth/require-session";
import { dataApi } from "@/lib/data-api/server";

export async function createNote(formData: FormData) {
  await requireSession();

  const title = String(formData.get("title") ?? "").trim();
  const body = String(formData.get("body") ?? "").trim();
  const isPublished = formData.get("isPublished") === "on";

  if (!title) return { error: "Title is required" };

  const { error } = await dataApi
    .from("notes")
    .insert({ title, body, is_published: isPublished });

  if (error) return { error: error.message };

  revalidatePath("/notes");
  return { error: null };
}

export async function deleteNote(id: string) {
  await requireSession();
  const { error } = await dataApi.from("notes").delete().eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/notes");
  return { error: null };
}

export async function togglePublished(id: string, isPublished: boolean) {
  await requireSession();
  const { error } = await dataApi
    .from("notes")
    .update({ is_published: isPublished })
    .eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/notes");
  return { error: null };
}
