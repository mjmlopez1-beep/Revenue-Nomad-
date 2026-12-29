"use client";

/**
 * Client agreements from Google Drive in the browser (RN_GDRIVE, lib/gdrive): what is connected, the files picked, and each one
 * read into a draft, three at a time. Files uploaded beside it go the same way (app/api/money/sow). Until the member's one yes
 * nothing is read, and a Drive file is fetched once: again only with the member's "Try again". Every page that shows the offer uses this one list, so an answer given on one is there on the next.
 *
 * Google opens in this tab and comes back to the page the member tapped on, with "#rn-drive=" and what happened.
 */
import { takeOpened } from "./opened";
import { useEffect, useSyncExternalStore } from "react";
import type { DriveFileView, DriveView } from "@/lib/gdrive";
import type { DriveFrom } from "@/lib/gdrive/types";
import { errorText } from "../../ui/shared";
import { READ_ASK } from "@/lib/gdrive/words";

export type { DriveView, FoundClient, SignedPay } from "@/lib/gdrive";
/** What happened at Google: files picked, none, the permission refused, or it did not open. */
export type Word = "picked" | "none" | "denied" | "failed";
const URL_ = "/api/integrations/google/drive";
const SOW = "/api/money/sow";
/** One file at a time: the server keeps room for one of a member's Drive files (lib/apart/room.ts), and one takes about a second. */
const AT_ONCE = 1;
/** The server had no room just then: asked again this often before the member is told. */
const TRIES = 4;
const AGAIN_MS = 2500;
const tries = new Map<string, number>();
const OFFLINE = "Merlin couldn't be reached. Check your connection and try again.";
/** The most an uploaded file may weigh, as the server has it. */
const BIG = 25 * 1024 * 1024;
export const UPLOADS = ".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/** One file on its way: picked in Drive, or uploaded here. */
export interface Item {
  /** It can be asked for again: nothing is wrong with the file. */
  again?: boolean;
  id: string;
  name: string;
  kind: DriveFileView["kind"];
  from: "drive" | "up";
  /** ask: waits for the member's yes. */
  state: "wait" | "reading" | "ask" | "found" | "no";
  draft?: string;
  why?: DriveFileView["why"];
  /** Typing the client in is the way on. */
  type?: boolean;
  file?: File;
  yes?: boolean;
  /** The member pressed "Try again". */
  asked?: boolean;
}
interface Now {
  view: DriveView | null;
  word: Word | null;
  items: Item[];
  /** What the one question says behind "How this works". Null: not asked now. */
  ask: { more: string } | null;
}
let now: Now = { view: null, word: null, items: [], ask: null };
let way: "yes" | "rules" | null = null;
const subs = new Set<() => void>();
const put = (p: Partial<Now>) => {
  now = { ...now, ...p };
  subs.forEach((f) => f());
};
const setItem = (id: string, p: Partial<Item>) => put({ items: now.items.map((x) => (x.id === id ? { ...x, ...p } : x)) });

const isWord = (v: string): v is Word => /^(picked|none|denied|failed)$/.test(v);
/** The page it came back to, until that page has opened what was picked. */
let cameTo: string | null = null;
/** What Google's trip came back with, taken off the address once. */
function takeWord(): void {
  const read = (h?: string) => /^#rn-drive=(\w+)$/.exec(h ?? "")?.[1];
  const first = takeOpened();
  const here = read(window.location.hash);
  if (here) window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
  const w = here ?? read(first?.hash);
  if (w && isWord(w)) (now = { ...now, word: w }), (cameTo = here ? window.location.search : first!.search);
}
export const seenWord = () => now.word && put({ word: null });
/** Did the member just come back from picking, to this page? Yes until `landed`: the app may draw a page twice while it opens. */
export function cameBack(page: string): boolean {
  takeWord();
  return !!cameTo && new URLSearchParams(cameTo).get("p") === page;
}
export const landed = () => void (cameTo = null);

async function call<T>(body?: object): Promise<T | { error: string }> {
  try {
    const r = await fetch(URL_, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : { cache: "no-store" });
    const j = (await r.json().catch(() => null)) as (T & { error?: string }) | null;
    return r.ok && j ? j : { error: errorText(r.status, j?.error, "That didn't go through. Try again.") };
  } catch {
    return { error: OFFLINE };
  }
}
let loading: Promise<void> | null = null;
let again: Promise<void> | null = null;
/** `fresh`: something changed since a read that is under way, so read once more after it. */
export function loadDrive(fresh = false): Promise<void> {
  if (loading) return fresh ? (again ??= loading.then(() => ((again = null), loadDrive()))) : loading;
  return (loading = call<{ view: DriveView }>().then((r) => {
    loading = null;
    if ("view" in r) take(r.view);
  }));
}
/** Files taken off the list, or seen through: they do not come back to it by themselves. */
const gone = new Set<string>();
/** The page open now shows files being read (Home and Settings only offer it). */
let reads = 0;
function take(view: DriveView) {
  // Files picked and not read yet join the list, with the rest of that pick. What is on its way here already stays as it is.
  if (!reads) return put({ view });
  const had = new Set([...now.items.map((x) => x.id), ...gone]);
  const pick = view.files.filter((f) => f.last);
  const news = pick.some((f) => f.state === "wait") || now.word === "picked" ? pick.filter((f) => !had.has(f.id)) : [];
  const items = [...now.items, ...news.map((f): Item => ({ id: f.id, name: f.name, kind: f.kind, from: "drive", state: f.state, ...(f.draft ? { draft: f.draft } : {}), ...(f.why ? { why: f.why } : {}), ...(f.again ? { again: true } : {}), ...(f.why?.type ? { type: true } : {}) }))];
  // The word is used up once its files are on the list, so a later read does not bring them again.
  put({ view, items, ...(now.word === "picked" ? { word: null } : {}) });
  next();
}

type Read = { ok: boolean; id?: string; file?: DriveFileView; agree?: { more?: string } | null; code?: string; title?: string; short?: string; line?: string; say?: string; type?: boolean; error?: string };
async function send(x: Item): Promise<void> {
  setItem(x.id, { state: "reading", why: undefined });
  let r: Read;
  if (x.from === "drive") {
    const a = await call<Read & { ok: boolean }>({ op: "read", file: x.id, ...(x.yes ? { agree: READ_ASK.id } : {}), ...(way === "rules" ? { way: "rules" } : {}), ...(x.asked ? { again: true } : {}) });
    r = "ok" in a ? (a as Read) : { ok: false, title: (a as { error?: string }).error ?? OFFLINE };
  } else {
    const body = new FormData();
    body.append("file", x.file!, x.name);
    if (x.yes) body.append("agree", "1");
    if (way === "rules") body.append("way", "rules");
    try {
      const a = await fetch(SOW, { method: "POST", headers: { "x-rn-answer": "soft" }, body });
      const j = (await a.json().catch(() => null)) as Read | null;
      r = typeof j?.ok === "boolean" ? j : { ok: false, title: errorText(a.status, j?.error, "That file couldn't be read. Try again.") };
    } catch {
      r = { ok: false, title: OFFLINE };
    }
  }
  if (r.ok) {
    // Who it is comes with the list, so the row turns into the client in one step.
    await loadDrive(true);
    setItem(x.id, { state: "found", draft: r.file?.draft ?? r.id, file: undefined });
  } else if (r.code === "busy" && r.file?.state !== "no" && (tries.get(x.id) ?? 0) < TRIES) {
    tries.set(x.id, (tries.get(x.id) ?? 0) + 1);
    await new Promise((go) => setTimeout(go, AGAIN_MS));
    return now.items.some((y) => y.id === x.id) ? send(x) : next();
  } else if (r.agree) {
    put({ ask: { more: r.agree.more ?? "" } });
    setItem(x.id, { state: "ask" });
  } else setItem(x.id, { state: "no", why: { title: r.short ?? r.title ?? r.say ?? OFFLINE, ...(r.line ? { line: r.line } : {}) }, ...(r.type ? { type: true } : {}), ...(!r.code || /^(busy|wait|full|slow|slow_drive|reading)$/.test(r.code) ? { again: true } : {}) });
  next();
}
function next() {
  // The question comes first: one file asks it, the others wait.
  if (now.items.some((x) => x.state === "ask")) return;
  const asks = !way && !!now.view?.agree;
  const first = now.items.find((x) => x.state === "wait");
  if (asks && first) {
    put({ ask: { more: (now.view!.agree as { more?: string }).more ?? "" } });
    return;
  }
  const room = AT_ONCE - now.items.filter((x) => x.state === "reading").length;
  for (const x of now.items.filter((y) => y.state === "wait").slice(0, Math.max(0, room))) void send(x);
}
/** "Try again": for a file Merlin could not get to. */
export function retry(id: string) {
  tries.delete(id);
  setItem(id, { state: "wait", why: undefined, again: undefined, asked: true });
  next();
}
export function answer(yes: boolean) {
  way = yes ? "yes" : "rules";
  put({ ask: null, items: now.items.map((x) => (x.state === "ask" || x.state === "wait" ? { ...x, state: "wait" as const, ...(yes ? { yes: true } : {}) } : x)) });
  next();
}
const kindOf = (n: string): Item["kind"] => (/\.pdf$/i.test(n) ? "pdf" : /\.docx?$/i.test(n) ? "word" : "file");
export function upload(list: File[]) {
  const most = now.view?.most ?? 10;
  const add = list.slice(0, most).map((file, i): Item => ({ id: `u${Date.now().toString(36)}${i}${Math.random().toString(36).slice(2, 6)}`, name: file.name, kind: kindOf(file.name), from: "up", file, ...(way === "yes" ? { yes: true } : {}), ...(file.size > BIG ? { state: "no", why: { title: "This file is over 25 MB." } } : { state: "wait" }) }));
  const over = list.slice(most).map((file, i): Item => ({ id: `o${Date.now().toString(36)}${i}`, name: file.name, kind: kindOf(file.name), from: "up", state: "no", why: { title: `Merlin reads up to ${most} at a time.` } }));
  if (!add.length) return;
  put({ word: null, items: [...now.items, ...add, ...over] });
  next();
}
export const drop = (id: string) => (gone.add(id), put({ items: now.items.filter((x) => x.id !== id) }), next());
/** The list was seen through: the next pick starts a new one. Drafts stay in Money. */
export const clearItems = () => (now.items.forEach((x) => gone.add(x.id)), put({ items: [], ask: null, word: null }));

/** To Google, or straight to the picker once it is connected, and back to `back`. */
export function startDrive(from: DriveFrom, back = window.location.pathname + window.location.search) {
  window.location.assign(`${URL_}/start?from=${from}&back=${encodeURIComponent(back)}`);
}
export async function later(): Promise<string | null> {
  const r = await call<{ view: DriveView }>({ op: "later" });
  return "error" in r ? r.error : (put({ view: r.view }), null);
}
export async function disconnect(): Promise<{ error: string } | { message: string }> {
  const r = await call<{ view: DriveView; message: string }>({ op: "disconnect" });
  if ("error" in r) return r;
  put({ view: r.view, items: [] });
  return { message: r.message };
}

const sub = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};
const nothing: Now = { view: null, word: null, items: [], ask: null };
/** `on`: Me.gdrive. Off: nothing is asked of the server and nothing shows. `shows`: this page shows the files as they are read. */
export function useDrive(on: boolean, shows = false): Now {
  const v = useSyncExternalStore(sub, () => now, () => nothing);
  useEffect(() => {
    if (!on) return;
    if (shows) reads++;
    takeWord();
    void loadDrive(true);
    return () => void (shows && reads--);
  }, [on, shows]);
  return on ? v : nothing;
}
