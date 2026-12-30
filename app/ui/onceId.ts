/**
 * The one-time id of a tap that costs or sends something (lib/once.ts has the server's side). The same action tapped again before Merlin gave
 * a sure answer carries the same id, a reload of the page included, so it never runs twice. A sure answer ends the id: the next tap is a new one.
 * The guard in front of the page's fetch (netGuard.ts) adds it, so no screen has to think of it.
 */
import { keepsNoMore, markOf, mine } from "./keptText";

const TYPES = new Set([
  "unlock", "unlockMany", "undoUnlock", "unlockFractional", "add", "addPerson", "suggestAdd", "benchRate", "invite",
  "grow.invite", "grow.inviteMany", "grow.fix", "grow.connect",
  "peer.pass", "peer.refer", "peer.linkAgain", "peer.team", "peer.circlePost",
  "message.start", "message.connect", "message.send", "pipeline.note",
]);
const OPS: Record<string, ReadonlySet<string>> = {
  "/api/pods": new Set(["start", "pitch", "newLink", "invite", "ask"]),
  "/api/proposals": new Set(["create", "quick", "draft", "duplicate"]),
  "/api/proposals3": new Set(["blank", "duplicate"]),
  "/api/documents": new Set(["copy"]),
  "/api/contracts": new Set(["remind"]),
};

/** Does this save carry an id? A note or a tap with an id of its own (cid, tap) has no need of one, and a price asked for spends nothing. */
export function needsOnce(path: string, body: unknown): boolean {
  if (typeof body !== "string" || (path !== "/api/table" && !OPS[path])) return false;
  try {
    const b = JSON.parse(body) as { op?: unknown; action?: Record<string, unknown> };
    if (path !== "/api/table") return OPS[path].has(String(b.op));
    const a = b.action;
    return !!a && TYPES.has(String(a.type)) && !a.cid && !a.tap && !a.quote;
  } catch {
    return false;
  }
}

const KEY = "tp_once";
const DAY = 86_400_000;
const MAX = 20;
type Open = Record<string, { id: string; at: number }>;
let open: Open | null = null;
/** The server keeps its answers too (Me.keepsTaps, RN_ONCE): the ids outlast a reload. Without it they are in this page's memory only. */
let kept = false;
export function keepsTaps(yes: boolean): void {
  if (yes === kept) return;
  const now = open;
  kept = yes;
  if (yes) {
    open = null;
    open = { ...read(), ...now };
    write();
  } else
    try {
      window.sessionStorage.removeItem(KEY);
    } catch {}
}
const read = (): Open => {
  if (open) return open;
  if (!kept) return (open = {});
  try {
    const j = JSON.parse(window.sessionStorage.getItem(KEY) ?? "null") as { w?: string; open?: Open } | null;
    open = mine(j?.w) ? j!.open! : {};
  } catch {
    open = {};
  }
  return (open ??= {});
};
const write = () => {
  if (!kept || keepsNoMore()) return;
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify({ w: markOf(), open: open ?? {} }));
  } catch {}
};
/** What was tapped, as a number: the words themselves are never kept. */
function nameOf(path: string, body: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  const t = `${path} ${body}`;
  for (let i = 0; i < t.length; i++) {
    const c = t.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  return `${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}${t.length.toString(36)}`;
}
const fresh = (): string => {
  const x = new Uint8Array(18);
  crypto.getRandomValues(x);
  return Array.from(x, (v) => (v % 36).toString(36)).join("") + Date.now().toString(36);
};

/** This tap's id, and what ends it. */
export function onceFor(path: string, body: string, now = Date.now()): { id: string; done: () => void } {
  const o = read();
  const k = nameOf(path, body);
  for (const [x, v] of Object.entries(o)) if (now - v.at > DAY) delete o[x];
  const mine = (o[k] ??= { id: fresh(), at: now });
  const all = Object.entries(o).sort((x, y) => x[1].at - y[1].at);
  for (const [x] of all.slice(0, Math.max(0, all.length - MAX))) if (x !== k) delete o[x];
  write();
  return {
    id: mine.id,
    done: () => {
      if (read()[k]?.id !== mine.id) return;
      delete read()[k];
      write();
    },
  };
}
