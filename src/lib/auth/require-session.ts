import "server-only";

import { redirect } from "next/navigation";
import { auth } from "@/lib/auth/server";

/**
 * Server-side auth gate for routes that can't use the Neon Auth middleware.
 *
 * The Neon Auth middleware in @neondatabase/auth@0.3.0-beta forwards the
 * incoming request method when calling /get-session upstream, and Neon Auth
 * only accepts GET there — so any POST (Server Action, form submission) to a
 * protected route 404s the session check and redirects to loginUrl. Until
 * that lands upstream, call `requireSession()` from server components and
 * Server Actions instead of relying on the middleware matcher.
 */
export async function requireSession(loginUrl = "/auth/sign-in") {
  const { data } = await auth.getSession();
  if (!data?.user) {
    redirect(loginUrl);
  }
  return data;
}
