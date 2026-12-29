"use client";

/**
 * SOWs on their way to be read (RN_MONEY_SOW=1 on top of RN_MONEY=1): the files picked, one request for each, three at a time.
 * Before the first one the member is asked whether it may be read (the answer "agree"); until they tap, nothing has left. A file
 * lives here only while it is sent. What comes back is a draft on the member's own Money, checked before it is kept.
 */
import { useEffect, useSyncExternalStore } from "react";
import { notUsed } from "@/lib/moneySow/words";
import { errorText } from "../../../../ui/shared";
import { loadMoney } from "./store";

/** What a file box takes. */
export const SOW_FILES = ".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document";
/** Files in one pick, and sent at the same time. */
export const A_PICK = 10;
const AT_ONCE = 3;
/** The most a file may weigh, as the server has it (READ_MAX_BYTES, lib/proposals/reader): said before it is sent. */
const BIG = 25 * 1024 * 1024;
const URL = "/api/money/sow";
const OFFLINE = "Merlin couldn't be reached. Check your connection and try again.";
const POLL_MS = 4_000;

export interface SowFile {
  id: string;
  name: string;
  file: File;
  /** agree: waits for the member's yes. no: it could not be read, and `say` tells why. */
  state: "wait" | "reading" | "agree" | "no";
  /** "Yes, read them" was tapped with this file on the page. */
  yes?: boolean;
  say?: string;
  code?: string;
  /** The same on a screen of its own, and on a card that shows the file's name already. `type`: typing the terms in helps. */
  title?: string;
  line?: string;
  short?: string;
  type?: boolean;
}
/** The one question before the first file is read. `more`: behind "How this works". */
export interface AgreeCard {
  tab: string;
  title: string;
  line: string;
  yes: string;
  no: string;
  more: string;
}
export interface SowNow {
  on: boolean;
  agreed: boolean;
  /** Files left to read this month, of how many, and the day the count starts again. */
  left: number;
  of: number;
  resets: string;
  agree: AgreeCard | null;
  /** Clients waiting to be checked, and the line that says so: "3 clients found. Check them." */
  drafts: number;
  found: string | null;
  /** What to say to each app, where, and whether Merlin is connected there. */
  say: Record<"claude" | "chatgpt", { words: string; open: string; connected: boolean }>;
}

let files: SowFile[] = [];
let agree: AgreeCard | null = null;
/** How these files may be read, once the member has said. */
let way: "yes" | "rules" | null = null;
let now: SowNow | null = null;
/** Checked and kept since the files were picked: "SOW 2 of 3" counts them. */
let kept = 0;
/** A plain line that came back with a file, by its draft: this month's readings are used up, so more of it is a question. */
let notes: Record<string, string> = {};
const subs = new Set<() => void>();
const tell = () => subs.forEach((f) => f());
const set = (id: string, p: Partial<SowFile>) => {
  files = files.map((f) => (f.id === id ? { ...f, ...p } : f));
  tell();
};

async function send(f: SowFile) {
  set(f.id, { state: "reading", say: undefined, code: undefined, title: undefined, line: undefined, short: undefined, type: undefined });
  const body = new FormData();
  body.append("file", f.file, f.name);
  if (f.yes) body.append("agree", "1");
  if (way === "rules") body.append("way", "rules");
  try {
    const r = await fetch(URL, { method: "POST", headers: { "x-rn-answer": "soft" }, body });
    const j = (await r.json().catch(() => null)) as { ok?: boolean; id?: string; note?: string; code?: string; say?: string; title?: string; line?: string; short?: string; type?: boolean; agree?: AgreeCard; error?: string } | null;
    if (j?.ok) {
      if (j.id && j.note) notes = { ...notes, [j.id]: j.note };
      await loadMoney(true);
      files = files.filter((x) => x.id !== f.id);
      tell();
    } else if (j?.code === "agree") {
      agree = j.agree ?? null;
      set(f.id, { state: "agree" });
    } else set(f.id, { state: "no", code: j?.code, say: j?.say ?? errorText(r.status, j?.error, "That file couldn't be read. Try again."), title: j?.title, line: j?.line, short: j?.short, type: j?.type });
  } catch {
    set(f.id, { state: "no", say: OFFLINE });
  }
  next();
}
function next() {
  // The question comes first: one file asks it, the others wait for the answer.
  if (files.some((f) => f.state === "agree")) return;
  const room = (way || now?.agreed ? AT_ONCE : 1) - files.filter((f) => f.state === "reading").length;
  for (const f of files.filter((x) => x.state === "wait").slice(0, Math.max(0, room))) void send(f);
}

export function addFiles(list: File[]) {
  if (!list.length) return;
  if (!files.length) kept = 0;
  files = [...files, ...list.slice(0, A_PICK).map((file, i) => ({ id: `${Date.now().toString(36)}${i}${Math.random().toString(36).slice(2, 6)}`, name: file.name, file, ...(file.size > BIG ? { state: "no" as const, ...notUsed("big", file.name) } : { state: "wait" as const }) }))];
  if (list.length > A_PICK) files = [...files, ...list.slice(A_PICK).map((file, i) => ({ id: `x${Date.now().toString(36)}${i}`, name: file.name, file, state: "no" as const, code: "many", say: `Merlin reads up to ${A_PICK} at a time.` }))];
  tell();
  next();
}
export function answerAgree(yes: boolean) {
  way = yes ? "yes" : "rules";
  agree = null;
  // The yes goes with the files picked when it was tapped. One picked later asks again if it was taken back meanwhile.
  files = files.map((f) => ({ ...f, ...(f.state === "agree" ? { state: "wait" as const } : {}), ...(yes ? { yes: true } : {}) }));
  tell();
  next();
}
export const again = (id: string) => (set(id, { state: "wait" }), next());
export function dropFile(id: string) {
  files = files.filter((f) => f.id !== id);
  tell();
  next();
}
export const countKept = () => {
  kept++;
  tell();
};
export const startCount = () => {
  kept = 0;
};

const read = async () => {
  try {
    const r = await fetch(URL, { cache: "no-store" });
    const j = (await r.json().catch(() => null)) as SowNow | null;
    if (r.ok && j) now = { ...j, on: j.on !== false };
  } catch {
    // Asked again in a moment.
  }
  tell();
};
const sub = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};
const none: SowFile[] = [];
const noNotes: Record<string, string> = {};
/** `ask`: read what the server knows, once, or every few seconds while the screen is open and looked at (the member is in Claude or ChatGPT). */
export function useSow(ask: false | "once" | "poll" = false): { files: SowFile[]; agree: AgreeCard | null; kept: number; notes: Record<string, string>; state: SowNow | null } {
  const f = useSyncExternalStore(sub, () => files, () => none);
  const a = useSyncExternalStore(sub, () => agree, () => null);
  const k = useSyncExternalStore(sub, () => kept, () => 0);
  const s = useSyncExternalStore(sub, () => now, () => null);
  const n = useSyncExternalStore(sub, () => notes, () => noNotes);
  useEffect(() => {
    if (!ask) return;
    void read();
    if (ask === "once") return;
    const t = setInterval(() => document.visibilityState === "visible" && void read(), POLL_MS);
    return () => clearInterval(t);
  }, [ask]);
  return { files: f, agree: a, kept: k, notes: n, state: s };
}
