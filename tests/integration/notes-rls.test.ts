/**
 * End-to-end integration test mirroring the manual run we did in the browser:
 *
 *   1. Sign up Kex, mint a Data API JWT, insert one published + one private note
 *   2. Sign out, sign up Bob, mint Bob's JWT
 *   3. Verify RLS — Bob sees Kex's published note but NOT Kex's private note
 *   4. Verify RLS modify policy — Bob can't delete Kex's note
 *   5. Bob inserts his own note; Kex (after re-signing in) doesn't see it
 *
 * Opt-in via `RUN_INTEGRATION=1 bun test`. Default off so the Stop-hook test
 * sweep doesn't pollute the Neon Auth user table on every assistant turn.
 *
 * The tests assume `bun dev` is already running on TEST_BASE_URL (default
 * http://localhost:3000) and that .env.local points at a working Neon
 * project with auth + Data API enabled.
 */
import "./env";

import { beforeAll, describe, expect, test } from "bun:test";
import {
  createJar,
  dataApiAs,
  ensureServerLive,
  getJwt,
  getSession,
  signIn,
  signOut,
  signUp,
} from "./helpers";

const RUN = process.env.RUN_INTEGRATION === "1";

type NoteRow = {
  id: string;
  user_id: string;
  title: string;
  body: string;
  is_published: boolean;
};

describe.skipIf(!RUN)("auth + Data-API RLS end-to-end", () => {
  const stamp = Date.now();
  const password = "Integration-Test-Pass-2026!";
  const kex = {
    name: "Kex Integration",
    email: `kex-int-${stamp}@example.com`,
    password,
  };
  const bob = {
    name: "Bob Integration",
    email: `bob-int-${stamp}@example.com`,
    password,
  };

  const kexJar = createJar();
  const bobJar = createJar();

  let kexUserId = "";
  let bobUserId = "";
  let publishedId = "";
  let privateId = "";

  beforeAll(async () => {
    await ensureServerLive();
  });

  test("Kex signs up and gets a session cookie", async () => {
    const res = await signUp(kexJar, kex);
    expect(res.status).toBe(200);
    const session = await getSession(kexJar);
    expect(session.user?.email).toBe(kex.email);
    expect(session.user?.name).toBe(kex.name);
    kexUserId = session.user?.id ?? "";
    expect(kexUserId).not.toBe("");
  });

  test("Kex's /api/auth/token mints a Data API JWT", async () => {
    const jwt = await getJwt(kexJar);
    expect(jwt.split(".")).toHaveLength(3); // JWT shape: header.payload.signature
  });

  test("Kex inserts a published note (user_id auto-stamped via auth.user_id())", async () => {
    const jwt = await getJwt(kexJar);
    const db = dataApiAs(jwt);
    const { data, error } = await db
      .from("notes")
      .insert({
        title: `[itest ${stamp}] Kex published`,
        body: "Visible to anyone authenticated, per RLS read policy.",
        is_published: true,
      })
      .select("id, user_id, title, body, is_published")
      .single();
    expect(error).toBeNull();
    const row = data as NoteRow | null;
    expect(row).not.toBeNull();
    expect(row?.user_id).toBe(kexUserId);
    expect(row?.is_published).toBe(true);
    publishedId = row?.id ?? "";
  });

  test("Kex inserts a private note", async () => {
    const jwt = await getJwt(kexJar);
    const db = dataApiAs(jwt);
    const { data, error } = await db
      .from("notes")
      .insert({
        title: `[itest ${stamp}] Kex private`,
        body: "RLS should hide this from any user_id != Kex.",
        is_published: false,
      })
      .select("id, user_id, is_published")
      .single();
    expect(error).toBeNull();
    const row = data as NoteRow | null;
    expect(row?.user_id).toBe(kexUserId);
    expect(row?.is_published).toBe(false);
    privateId = row?.id ?? "";
  });

  test("Kex sees both his notes when filtered to this run", async () => {
    const jwt = await getJwt(kexJar);
    const db = dataApiAs(jwt);
    const { data, error } = await db
      .from("notes")
      .select("id, title")
      .like("title", `[itest ${stamp}]%`);
    expect(error).toBeNull();
    const ids = ((data ?? []) as NoteRow[]).map((n) => n.id).sort();
    expect(ids).toEqual([publishedId, privateId].sort());
  });

  test("Kex signs out", async () => {
    const res = await signOut(kexJar);
    expect(res.status).toBe(200);
    const session = await getSession(kexJar);
    expect(session.user).toBeNull();
  });

  test("Bob signs up", async () => {
    const res = await signUp(bobJar, bob);
    expect(res.status).toBe(200);
    const session = await getSession(bobJar);
    expect(session.user?.email).toBe(bob.email);
    bobUserId = session.user?.id ?? "";
    expect(bobUserId).not.toBe("");
    expect(bobUserId).not.toBe(kexUserId);
  });

  test("RLS: Bob sees Kex's published note but NOT Kex's private note", async () => {
    const jwt = await getJwt(bobJar);
    const db = dataApiAs(jwt);
    const { data, error } = await db
      .from("notes")
      .select("id, user_id, is_published, title")
      .like("title", `[itest ${stamp}]%`);
    expect(error).toBeNull();
    const visible = (data ?? []) as NoteRow[];
    const ids = visible.map((n) => n.id);
    expect(ids).toContain(publishedId);
    expect(ids).not.toContain(privateId);
    // every visible row Bob doesn't own must be published — RLS read policy
    for (const row of visible) {
      if (row.user_id !== bobUserId) {
        expect(row.is_published).toBe(true);
      }
    }
  });

  test("RLS modify policy: Bob can't delete Kex's published note", async () => {
    const jwt = await getJwt(bobJar);
    const db = dataApiAs(jwt);
    const { error } = await db.from("notes").delete().eq("id", publishedId);
    // The Data API returns success but PostgREST + RLS yields zero affected
    // rows because Bob isn't the owner. Verify the row still exists by
    // refetching as Kex.
    expect(error).toBeNull();
    const kexJwt = await reSignIn(kex.email, password);
    const stillThere = await dataApiAs(kexJwt)
      .from("notes")
      .select("id, title")
      .eq("id", publishedId)
      .maybeSingle();
    expect(stillThere.error).toBeNull();
    expect(stillThere.data).not.toBeNull();
  });

  test("Bob inserts his own note; Kex cannot see it", async () => {
    const bobJwt = await getJwt(bobJar);
    const { data: bobNote, error: insertErr } = await dataApiAs(bobJwt)
      .from("notes")
      .insert({
        title: `[itest ${stamp}] Bob private`,
        body: "Bob's own row.",
        is_published: false,
      })
      .select("id, user_id")
      .single();
    expect(insertErr).toBeNull();
    expect((bobNote as NoteRow | null)?.user_id).toBe(bobUserId);

    const kexJwt = await reSignIn(kex.email, password);
    const { data: kexView } = await dataApiAs(kexJwt)
      .from("notes")
      .select("id, title")
      .like("title", `[itest ${stamp}] Bob%`);
    expect(kexView ?? []).toEqual([]);
  });

  // --- helpers scoped to this describe ---

  async function reSignIn(email: string, pwd: string): Promise<string> {
    const jar = createJar();
    const res = await signIn(jar, email, pwd);
    if (res.status !== 200) {
      throw new Error(`re-sign-in for ${email} failed: ${res.status}`);
    }
    return getJwt(jar);
  }
});
