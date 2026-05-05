import { auth } from "@/lib/auth/server";

export default auth.middleware({ loginUrl: "/auth/sign-in" });

// NOTE: routes that handle Server Action / form POSTs cannot live in this
// matcher — the @neondatabase/auth@0.3.0-beta middleware forwards the
// original request method when fetching the upstream session, and Neon
// Auth's /get-session endpoint is GET-only, so POSTs always 404 and get
// redirected to loginUrl. Protect such routes at the page/action level
// instead via `requireSession()` in @/lib/auth/require-session.
export const config = {
  matcher: ["/account/:path*"],
};
