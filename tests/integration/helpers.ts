/**
 * Integration-test helpers: cookie jar over fetch, plus thin wrappers around
 * the Neon Auth proxy and the Neon Data API. Mirrors what the browser does in
 * the real app — sign-up/sign-out hit `/api/auth/*` on the dev server, and
 * notes CRUD goes straight to the Data API with the JWT minted by `/token`.
 */
import {
  fetchWithToken,
  NeonPostgrestClient,
} from "@neondatabase/postgrest-js";

export const BASE_URL = process.env.TEST_BASE_URL ?? "http://localhost:3000";

export const DATA_API_URL =
  process.env.NEON_DATA_API_URL ??
  process.env.NEXT_PUBLIC_NEON_DATA_API_URL ??
  "";

export type CookieJar = Map<string, string>;

export function createJar(): CookieJar {
  return new Map();
}

function captureSetCookie(jar: CookieJar, response: Response): void {
  const setCookies = response.headers.getSetCookie?.() ?? [];
  for (const raw of setCookies) {
    const [pair] = raw.split(";");
    const eq = pair.indexOf("=");
    if (eq <= 0) continue;
    const name = pair.slice(0, eq).trim();
    const value = pair.slice(eq + 1).trim();
    if (value === "" || value === '""') {
      jar.delete(name);
    } else {
      jar.set(name, value);
    }
  }
}

function jarHeader(jar: CookieJar): string {
  return Array.from(jar.entries())
    .map(([k, v]) => `${k}=${v}`)
    .join("; ");
}

export async function jarFetch(
  jar: CookieJar,
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  const headers = new Headers(init.headers);
  const cookie = jarHeader(jar);
  if (cookie) headers.set("cookie", cookie);
  const url = path.startsWith("http") ? path : `${BASE_URL}${path}`;
  const res = await fetch(url, { ...init, headers, redirect: "manual" });
  captureSetCookie(jar, res);
  return res;
}

export type SignUpInput = {
  name: string;
  email: string;
  password: string;
};

export async function signUp(
  jar: CookieJar,
  input: SignUpInput,
): Promise<Response> {
  return jarFetch(jar, "/api/auth/sign-up/email", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
}

export async function signIn(
  jar: CookieJar,
  email: string,
  password: string,
): Promise<Response> {
  return jarFetch(jar, "/api/auth/sign-in/email", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
}

export async function signOut(jar: CookieJar): Promise<Response> {
  return jarFetch(jar, "/api/auth/sign-out", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}",
  });
}

export type SessionShape = {
  user: { id: string; email: string; name: string } | null;
  session: { id: string; expiresAt: string } | null;
};

export async function getSession(jar: CookieJar): Promise<SessionShape> {
  const res = await jarFetch(jar, "/api/auth/get-session");
  if (!res.ok) throw new Error(`get-session failed: ${res.status}`);
  const body = (await res.json()) as SessionShape | null;
  return body ?? { user: null, session: null };
}

export async function getJwt(jar: CookieJar): Promise<string> {
  const res = await jarFetch(jar, "/api/auth/token");
  if (!res.ok) throw new Error(`token endpoint failed: ${res.status}`);
  const body = (await res.json()) as { token?: string };
  if (!body.token) throw new Error("no token in /api/auth/token response");
  return body.token;
}

export function dataApiAs(jwt: string): NeonPostgrestClient {
  if (!DATA_API_URL) {
    throw new Error(
      "NEON_DATA_API_URL is not set; can't build a Data API client",
    );
  }
  return new NeonPostgrestClient({
    dataApiUrl: DATA_API_URL,
    options: {
      global: { fetch: fetchWithToken(async () => jwt) },
    },
  });
}

export async function ensureServerLive(): Promise<void> {
  const res = await fetch(`${BASE_URL}/api/auth/get-session`).catch(
    (err: unknown) => {
      throw new Error(
        `Dev server not reachable at ${BASE_URL} — start it with \`bun dev\` first.\n${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    },
  );
  if (!res.ok && res.status !== 200) {
    throw new Error(
      `Dev server at ${BASE_URL} returned ${res.status} on /api/auth/get-session — check NEON_AUTH_BASE_URL in .env.local.`,
    );
  }
}
