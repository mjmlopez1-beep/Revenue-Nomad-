/**
 * Client agreements from Google Drive, the server's half (types.ts says what is kept and why).
 *
 *   startDrive    the member's tap: straight to the picker when Merlin has a key, else Google's page for drive.file alone
 *   finishDrive   back from Google: the key is sealed and kept, then the picker
 *   pickPage      what the picker's own page needs: a key that opens only the files picked for Merlin, for an hour at most
 *   picked        the files they picked, by name
 *   readDrive     one of them: fetched, read as an upload is, dropped. A draft waits in Money
 *   later         "Not now": Merlin never asks by itself again
 *   disconnect    the key, the list and the unchecked drafts go. Clients they kept stay
 *
 * Every read is the signed-in member's own. Nothing here is reachable from lib/mcp. Logs hold short codes only.
 */
import { createHash, randomBytes, timingSafeEqual } from "crypto";
import { aside } from "../apart/files";
import { roomFor } from "../apart/room";
import { Handoffs } from "../db/claims";
import { exchangeCode, GoogleError, isGone, refreshAccess, revoke } from "../google/api";
import { googleConfigured } from "../google/config";
import { seal, unseal } from "../google/crypto";
import type { GoogleLink } from "../google/types";
import { freshDrafts } from "../moneySow/draft";
import { dropDraftsIn, waitingIds } from "../moneySow/store";
import { READ_MAX_BYTES } from "../proposals/reader";
import { functionOf } from "../tableFields";
import { ActionError, loadSeed, loadState, memberByToken, tableInternals as T, type Member, type State } from "../table";
import { canRead, driveBytes, driveMeta, driveUrl, EXPORTS, GID, PICK_KINDS, pickerKey, projectNumber } from "./google";
import { foundOf, type FoundClient } from "./found";
import type { SignedPay } from "./signed";
import { reader, type ReadAnswer } from "./reader";
import { DRIVE_FILES_MAX, DRIVE_FROM, DRIVE_PICK_MAX, driveIn, driveOf, driveOn, dropDriveKey, SCOPE_DRIVE_FILE, tallyIn, type DriveBook, type DriveFile, type DriveFrom, type WithDrive } from "./types";
import { DRIVE_NO } from "./words";

export { driveOn } from "./types";

const TTL_MS = 10 * 60_000;
export const DRIVE_STATE_COOKIE = "rn_drive_state";
export const PICK_PATH = "/api/integrations/google/drive/page";

const iso = (ms: number) => new Date(ms).toISOString();
const hashOf = (v: string) => createHash("sha256").update(`rn-drive:${v}`).digest("hex");
const same = (a: string, b: string) => {
  const [x, y] = [Buffer.from(a), Buffer.from(b)];
  return x.length === y.length && timingSafeEqual(x, y);
};
interface Trip {
  memberId: string;
  back: string;
  from: DriveFrom;
}
/** Google's page under way, and the picker's. Each is one browser's and one member's. */
const states = new Handoffs<Trip>("drive-state", TTL_MS);
const picks = new Handoffs<Trip>("drive-pick", 60 * 60_000);

/** The page they tapped on, on Merlin and nowhere else. */
export const cleanBack = (v: unknown): string => {
  const b = String(v ?? "");
  return /^\/(?![/\\])[^\s\\]{0,600}$/.test(b) && !/^\/api\//.test(b) ? b.split("#")[0] : "/";
};
const cleanFrom = (v: unknown): DriveFrom => DRIVE_FROM.find((x) => x === v) ?? "settings";

async function who(token: string | null): Promise<{ s: State; m: Member } | null> {
  if (!token) return null;
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const m = memberByToken(seed, token, s);
  return m ? { s, m } : null;
}
const keyOk = (b: DriveBook | undefined): b is DriveBook & { key: GoogleLink } => !!b?.key && b.key.status !== "reconnect";
/** Everything a pick needs is set: the client, the picker's key, and someone to read what is picked. */
export const driveReady = async (): Promise<boolean> => driveOn() && googleConfigured() && !!pickerKey() && !!projectNumber() && (await reader()).on();

/* ---------- the key ---------- */

const access = new Map<string, { access: string; exp: number; sealed: string }>();

async function accessFor(memberId: string, key: GoogleLink, fresh = false): Promise<string> {
  const hit = access.get(memberId);
  if (!fresh && hit && hit.sealed === key.token && hit.exp > Date.now() + 5 * 60_000) return hit.access;
  const refresh = unseal(key.token);
  if (!refresh) throw new GoogleError("invalid_grant");
  const t = await refreshAccess("google", refresh, false, SCOPE_DRIVE_FILE);
  // Narrow or not at all: this key is the one the picker's page holds.
  if (t.scopes.some((x) => x !== SCOPE_DRIVE_FILE)) throw new GoogleError("wide_key");
  access.set(memberId, { access: t.access, exp: t.expiresAt, sealed: key.token });
  return t.access;
}
/** Google says the permission is gone: said on the page, and asked for again only when they tap. */
async function goneNow(memberId: string, sealed: string): Promise<void> {
  access.delete(memberId);
  await T.mutate((d) => {
    const k = driveOf(d, memberId)?.key;
    if (k && k.token === sealed) k.status = "reconnect";
  });
}
async function withKey<R>(memberId: string, key: GoogleLink, fn: (access: string) => Promise<R>): Promise<R> {
  try {
    try {
      return await fn(await accessFor(memberId, key));
    } catch (e) {
      if (!(e instanceof GoogleError) || e.status !== 401) throw e;
      return await fn(await accessFor(memberId, key, true));
    }
  } catch (e) {
    if (isGone(e) || (e instanceof GoogleError && e.status === 401)) {
      await goneNow(memberId, key.token);
      throw new GoogleError("invalid_grant");
    }
    throw e;
  }
}

/* ---------- to Google and back ---------- */

const pageFor = async (t: Trip): Promise<string> => {
  const id = randomBytes(24).toString("base64url");
  await picks.put(hashOf(id), t);
  return `${PICK_PATH}?k=${id}`;
};

/** `url` starting with "/": the picker's own page, no Google consent needed. */
export async function startDrive(token: string | null, origin: string, q: { back?: unknown; from?: unknown }): Promise<{ url: string; state?: string } | { no: "off" | "signin" }> {
  if (!(await driveReady())) return { no: "off" };
  const w = await who(token);
  if (!w) return { no: "signin" };
  const trip: Trip = { memberId: w.m.id, back: cleanBack(q.back), from: cleanFrom(q.from) };
  if (keyOk(driveOf(w.s, w.m.id))) return { url: await pageFor(trip) };
  const state = randomBytes(32).toString("base64url");
  await states.put(hashOf(state), trip);
  return { url: driveUrl(state, origin, w.s.network?.[w.m.id]?.google?.email || undefined), state };
}
/** Is this callback's state one of Drive's? Google sends every connection back to the one address. */
export const isDriveState = async (state: unknown): Promise<boolean> => {
  const raw = String(state ?? "");
  return driveOn() && !!raw && raw.length <= 200 && !!(await states.peek(hashOf(raw)));
};
/** Where the browser goes next: the picker, or back to their page with a word for what happened. */
export async function finishDrive(token: string | null, q: { state: string | null; code: string | null; error: string | null }, cookie: string | null, origin: string): Promise<string> {
  const raw = String(q.state ?? "");
  const got = raw && raw.length <= 200 ? await states.take(hashOf(raw)) : null;
  const back = (word: "denied" | "failed") => `${got?.back ?? "/"}#rn-drive=${word}`;
  if (!got || !cookie || !same(cookie, raw) || !(await driveReady())) return back("failed");
  const w = await who(token);
  if (!w || w.m.id !== got.memberId) return back("failed");
  const saidNo = async () => {
    // Asked once. A no is kept, and only their own tap opens Google again.
    await T.mutate((d) => void (driveIn(d, w.m.id).no ??= iso(Date.now())));
    return back("denied");
  };
  if (q.error) return q.error === "access_denied" ? saidNo() : back("failed");
  const code = String(q.code ?? "");
  if (!code || code.length > 1000) return back("failed");
  let t;
  try {
    t = await exchangeCode("google", code, origin, false);
  } catch (e) {
    console.error(`Google Drive: the code exchange failed (${e instanceof GoogleError ? e.code : "error"})`);
    return back("failed");
  }
  if (!t.scopes.includes(SCOPE_DRIVE_FILE)) return saidNo();
  if (!t.refresh) {
    console.error("Google Drive: no refresh token came back");
    return back("failed");
  }
  const key: GoogleLink = { token: seal(t.refresh), email: "", scopes: [SCOPE_DRIVE_FILE], connectedAt: iso(Date.now()), status: "ok" };
  const kept = await T.mutate((d, sd) => {
    // Signed out or closed while Google's page was open: nothing is kept.
    if (memberByToken(sd, token, d)?.id !== w.m.id) return false;
    const b = driveIn(d, w.m.id);
    b.key = key;
    delete b.no;
    return true;
  });
  if (!kept) return back("failed");
  access.delete(w.m.id);
  return pageFor(got);
}

/* ---------- the picker ---------- */

export interface PickPage {
  back: string;
  /** For Google's picker: null when the key can't be had now. */
  open: { token: string; key: string; app: string; kinds: string; most: number } | null;
}
/** Null: not their page, or too old. */
export async function pickPage(token: string | null, k: string | null): Promise<PickPage | null> {
  if (!(await driveReady())) return null;
  const w = await who(token);
  const trip = k && k.length <= 200 ? await picks.peek(hashOf(k)) : null;
  if (!w || !trip || trip.v.memberId !== w.m.id) return null;
  const b = driveOf(w.s, w.m.id);
  if (!keyOk(b)) return { back: trip.v.back, open: null };
  try {
    return { back: trip.v.back, open: { token: await withKey(w.m.id, b.key, async (a) => a), key: pickerKey(), app: projectNumber(), kinds: PICK_KINDS, most: DRIVE_PICK_MAX } };
  } catch (e) {
    console.error(`Google Drive: no key for the picker (${e instanceof GoogleError ? e.code : "error"})`);
    return { back: trip.v.back, open: null };
  }
}

/** What they picked. The answer is where to go back to. Nothing is read yet. */
export async function picked(token: string | null, k: unknown, ids: unknown, nowMs = Date.now()): Promise<{ back: string }> {
  const w = await who(token);
  if (!w) throw new ActionError(DRIVE_NO.signin);
  const trip = typeof k === "string" && k.length <= 200 ? await picks.take(hashOf(k)) : null;
  if (!trip || trip.memberId !== w.m.id) throw new ActionError(DRIVE_NO.connect);
  const b = driveOf(w.s, w.m.id);
  const list = [...new Set(Array.isArray(ids) ? ids.filter((x): x is string => typeof x === "string" && GID.test(x)) : [])];
  if (!list.length) return { back: `${trip.back}#rn-drive=none` };
  if (list.length > DRIVE_PICK_MAX) throw new ActionError(DRIVE_NO.most(DRIVE_PICK_MAX));
  if (!keyOk(b)) return { back: `${trip.back}#rn-drive=failed` };
  // A file whose client was kept, or still waits to be checked, is not read again. One whose draft was dropped or is past its 14 days is.
  const waits = waitingIds(w.s, w.m.id, nowMs);
  const had = new Set((b.files ?? []).filter((f) => f.kept || (f.draft && waits.has(f.draft))).map((f) => f.gid));
  const at = iso(nowMs);
  const got = await Promise.all(
    list.filter((g) => !had.has(g)).map(async (gid): Promise<DriveFile | "gone"> => {
      const f = { id: `gf_${randomBytes(8).toString("hex")}`, gid, at };
      try {
        const m = await withKey(w.m.id, b.key, (a) => driveMeta(a, gid));
        const no = !canRead(m.mime) ? "type" : (m.size ?? 0) > READ_MAX_BYTES ? "big" : null;
        return { ...f, name: m.name, mime: m.mime, ...(no ? { state: "no", code: no } : { state: "wait" }) };
      } catch (e) {
        return isGone(e) ? "gone" : { ...f, name: "This file", mime: "", state: "no", code: codeOf(e) };
      }
    }),
  );
  if (got.includes("gone")) return { back: `${trip.back}#rn-drive=failed` };
  const news = got.filter((x): x is DriveFile => x !== "gone");
  await T.mutate((d, sd) => {
    if (memberByToken(sd, token, d)?.id !== w.m.id || !driveOf(d, w.m.id)?.key) return;
    const x = driveIn(d, w.m.id);
    const again = new Set(news.map((f) => f.gid));
    x.files = [...news, ...(x.files ?? []).filter((f) => !again.has(f.gid))].slice(0, DRIVE_FILES_MAX);
    const t = tallyIn(x);
    t.picked += news.length;
    const day = at.slice(0, 10);
    if (x.day && x.day !== day) t.back++;
    x.day = day;
  });
  return { back: `${trip.back}#rn-drive=picked` };
}

/* ---------- reading one ---------- */

const codeOf = (e: unknown): string => {
  if (!(e instanceof GoogleError)) return "slow";
  if (e.code === "exportSizeLimitExceeded") return "big";
  if (e.status === 404) return "gone";
  return e.status === 403 && !/ate[Ll]imit/.test(e.code) ? "locked_drive" : "slow_drive";
};
const reading = new Set<string>();

export type DriveRead = { ok: true; file: DriveFileView; note?: string } | { ok: false; agree: unknown } | { ok: false; code: string; title: string; line?: string; file?: DriveFileView };

/**
 * One picked file. Until the member's one yes, nothing is fetched and nothing leaves Merlin. `rules`: "No, ask me more": Merlin's
 * own rules read it here. The file is in memory for as long as it takes to read, and nowhere else.
 */
export async function readDrive(token: string | null, id: unknown, o: { agree?: boolean; rules?: boolean } = {}): Promise<DriveRead> {
  const w = await who(token);
  if (!w) throw new ActionError(DRIVE_NO.signin);
  const R = await reader();
  if (!R.on()) throw new ActionError(DRIVE_NO.key);
  const b = driveOf(w.s, w.m.id);
  const f = b?.files?.find((x) => x.id === String(id ?? ""));
  if (!f) throw new ActionError(DRIVE_NO.lost);
  if (f.state === "found") return { ok: true, file: viewOf(f, R) };
  if (f.code === "type" || f.code === "big") return refused(f, f.code, R);
  if (!keyOk(b)) return { ok: false, code: "connect", title: DRIVE_NO.connect };
  if (!o.agree && !o.rules) {
    const agree = await R.ask(token);
    if (agree) return { ok: false, agree };
  }
  const one = `${w.m.id}|${f.gid}`;
  if (reading.has(one)) return { ok: false, code: "reading", title: DRIVE_NO.reading };
  // Room first, as for an upload: a file that finds none is not fetched.
  const done = roomFor(w.m.id, READ_MAX_BYTES);
  if (!done) return refused(f, "busy", R);
  reading.add(one);
  try {
    let buf: Buffer | "big";
    try {
      buf = await withKey(w.m.id, b.key, (a) => driveBytes(a, f.gid, f.mime, READ_MAX_BYTES));
    } catch (e) {
      if (isGone(e)) return { ok: false, code: "connect", title: DRIVE_NO.connect };
      return await settle(w.m.id, f, { state: "no", code: codeOf(e) }, R);
    }
    if (buf === "big") return await settle(w.m.id, f, { state: "no", code: "big" }, R);
    const ext = EXPORTS[f.mime]?.ext ?? "";
    const name = ext && !f.name.toLowerCase().endsWith(ext) ? f.name + ext : f.name;
    const role = await aside("roleOf", [name, buf], { late: () => new Error("late"), who: w.m.id }).catch(() => null);
    const got: ReadAnswer = await R.read(token, { name, buf }, { ...o, opened: done });
    buf = Buffer.alloc(0);
    if (!got.ok) {
      if (got.agree) return { ok: false, agree: got.agree };
      // "Wait" and "busy" are about now, not about the file: it stays to be read.
      return /^(wait|busy|full|signin|off)$/.test(got.code) ? refused(f, got.code, R) : await settle(w.m.id, f, { state: "no", code: got.code }, R);
    }
    return await settle(w.m.id, f, { state: "found", draft: got.id, client: got.name, ...(role ? { role } : {}) }, R, got.note);
  } finally {
    reading.delete(one);
    done();
  }
}

/** What came of a file, saved on their list: only while it is still there (they may have disconnected meanwhile). */
async function settle(memberId: string, f: DriveFile, to: Partial<DriveFile> & Pick<DriveFile, "state">, R: Awaited<ReturnType<typeof reader>>, note?: string): Promise<DriveRead> {
  const now = await T.mutate((d) => {
    const x = driveOf(d, memberId)?.files?.find((y) => y.id === f.id);
    if (!x) {
      // Disconnected while it was read: its draft goes the way the others went.
      if (to.draft) dropDraftsIn(d, memberId, new Set([to.draft]));
      return null;
    }
    delete x.code;
    Object.assign(x, to);
    if (to.state === "found") tallyIn(driveIn(d, memberId)).found++;
    return { ...x };
  });
  if (!now) return { ok: false, code: "lost", title: DRIVE_NO.lost };
  return now.state === "found" ? { ok: true, file: viewOf(now, R), ...(note ? { note } : {}) } : refused(now, now.code!, R);
}

type Reader = Awaited<ReturnType<typeof reader>>;
/** Why a file is not used, in one line, and what may follow it. */
function whyNot(f: DriveFile, code: string, R: Reader): NonNullable<DriveFileView["why"]> {
  if (code === "gone") return { title: DRIVE_NO.gone(f.name) };
  if (code === "locked_drive") return { title: DRIVE_NO.locked(f.name) };
  if (code === "slow_drive") return { title: DRIVE_NO.slow };
  const n = R.no(code as Parameters<Reader["no"]>[0], f.name);
  return { title: n.title, short: n.short, ...(n.line ? { line: n.line } : {}), ...(n.type ? { type: true } : {}) };
}
const refused = (f: DriveFile, code: string, R: Reader): DriveRead => ({ ok: false, code, ...whyNot(f, code, R), file: viewOf(f, R) });

/* ---------- what a page shows ---------- */

export interface DriveFileView {
  id: string;
  name: string;
  kind: "doc" | "sheet" | "pdf" | "word" | "file";
  state: DriveFile["state"];
  /** `short`: beside the file's name. `type`: typing the client in is the way on. */
  why?: { title: string; line?: string; short?: string; type?: true };
  /** The draft in Money it became, its client and the member's role there. */
  draft?: string;
  client?: string | null;
  role?: string;
  fn?: string;
  kept?: true;
  /** In their latest pick. */
  last?: true;
}
const kindOf = (m: string): DriveFileView["kind"] => (m.endsWith("google-apps.document") ? "doc" : m.endsWith("google-apps.spreadsheet") ? "sheet" : m === "application/pdf" ? "pdf" : /word/.test(m) ? "word" : "file");
function viewOf(f: DriveFile, R: Reader): DriveFileView {
  const fn = f.role ? functionOf(f.role) : null;
  return {
    id: f.id, name: f.name, kind: kindOf(f.mime), state: f.state, ...(f.state === "no" ? { why: whyNot(f, f.code!, R) } : {}),
    ...(f.state === "found" ? { draft: f.draft, client: f.client ?? null, ...(f.role ? { role: f.role } : {}), ...(fn ? { fn } : {}), ...(f.kept ? { kept: true as const } : {}) } : {}),
  };
}
export interface DriveView {
  on: true;
  /** Everything a pick needs is set on the server. */
  ready: boolean;
  connected: boolean;
  /** Google says the permission is gone. */
  again: boolean;
  /** Home may show its one card: nothing picked, never a no. */
  ask: boolean;
  /** The one question, while it is still to be asked. */
  agree: unknown | null;
  most: number;
  files: DriveFileView[];
  /** The clients found and not checked yet, from Drive or uploaded, and what they come to. */
  found: FoundClient[];
  signed: SignedPay | null;
}
export type { FoundClient, SignedPay };
/** Null: signed out. */
export async function driveView(token: string | null): Promise<DriveView | null> {
  const w = await who(token);
  if (!w) return null;
  const R = await reader();
  const b = driveOf(w.s, w.m.id);
  const ready = await driveReady();
  const files = b?.files ?? [];
  const roles = new Map(files.flatMap((f) => (f.draft && f.role ? [[f.draft, f.role] as const] : [])));
  return {
    on: true, ready, connected: keyOk(b), again: b?.key?.status === "reconnect", ask: ready && !b?.key && !b?.no && !b?.files?.length,
    agree: R.on() ? await R.ask(token) : null, most: DRIVE_PICK_MAX,
    files: files.map((f) => ({ ...viewOf(f, R), ...(f.at === files[0].at ? { last: true as const } : {}) })),
    ...foundOf(freshDrafts({ drafts: w.s.money?.[w.m.id]?.drafts, clients: w.s.money?.[w.m.id]?.clients ?? [] }, Date.now()), roles, iso(Date.now()).slice(0, 10)),
  };
}

export async function later(token: string | null): Promise<void> {
  const w = await who(token);
  if (!w) throw new ActionError(DRIVE_NO.signin);
  await T.mutate((d) => void (driveIn(d, w.m.id).no ??= iso(Date.now())));
}

/**
 * Everything from Drive goes: the key (given back, sealed), the list, and its drafts still unchecked. A client the member kept
 * is theirs and stays. Inside a save.
 */
function dropDrive(s: State, id: string, nowIso: string): string | null {
  const b = driveOf(s, id);
  if (!b) return null;
  const t = dropDriveKey(s, id);
  const mine = new Set((b.files ?? []).flatMap((f) => (!f.kept && f.draft ? [f.draft] : [])));
  dropDraftsIn(s, id, mine);
  (s as WithDrive).gdrive![id] = { ...(b.tally ? { tally: b.tally } : {}), no: nowIso };
  return t;
}

/** Another of the member's permissions on the same Google app. Google takes a grant back whole, so while one stands Merlin only forgets this key. */
const others = (s: State, id: string): boolean => {
  const n = s.network?.[id];
  const send = (s as State & { outbox?: Record<string, { grant?: GoogleLink }> }).outbox?.[id]?.grant;
  return [n?.google, n?.gmail?.ownClient ? undefined : n?.gmail, send].some((l) => !!l);
};
/** `revoked`: Google was told too. False with a calendar connected: Google may still list the permission, and Merlin holds no key to it. */
export async function disconnectDrive(token: string | null): Promise<{ revoked: boolean }> {
  const w = await who(token);
  if (!w) throw new ActionError(DRIVE_NO.signin);
  const out = await T.mutate((d) => ({ t: dropDrive(d, w.m.id, iso(Date.now())), kept: others(d, w.m.id) }));
  access.delete(w.m.id);
  const t = out.t && !out.kept ? unseal(out.t) : null;
  return { revoked: t ? await revoke(t).catch(() => false) : false };
}
/** Closing the account: the key and the copies go at once, not after the 30 days. Inside a save. */
export function closeDriveIn(s: State, id: string, nowIso: string): void {
  const had = others(s, id);
  const t = dropDrive(s, id, nowIso);
  access.delete(id);
  const open = t && !had ? unseal(t) : null;
  if (open) setTimeout(() => void revoke(open).catch(() => false), 0);
}
