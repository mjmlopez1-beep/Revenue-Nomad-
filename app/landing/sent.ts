/**
 * "Sent with Merlin" in this browser (lib/sentWith.ts): Root keeps where the line was (keepSent) and counts the visit
 * once, the join form sends it with the join (sentNow) and then forgets it (dropSent). It lasts SENT_KEEP_DAYS. Kept in
 * memory too, for a browser that blocks storage. Never a name, an email or the document: only "proposal", "contract"
 * or "sign".
 */
import { cleanSentSrc, type SentSrc } from "@/lib/sentWith";

const KEY = "tp_sent";
const SENT_KEEP_DAYS = 30;
const DAY = 86_400_000;
let mem: { src: SentSrc; at: number } | null = null;

function read(): { src: SentSrc; at: number } | null {
  let x = mem;
  if (!x)
    try {
      const raw = localStorage.getItem(KEY);
      const j = raw ? (JSON.parse(raw) as { src?: unknown; at?: unknown }) : null;
      const src = cleanSentSrc(j?.src);
      x = src && typeof j?.at === "number" ? { src, at: j.at } : null;
    } catch {
      x = null;
    }
  return x && Date.now() - x.at <= SENT_KEEP_DAYS * DAY ? x : null;
}

/** A visit through the line: kept, and counted once in this browser (POST /api/sent, a count by where it was). */
export function keepSent(src: SentSrc): void {
  const had = read();
  mem = { src, at: Date.now() };
  try {
    localStorage.setItem(KEY, JSON.stringify(mem));
  } catch {}
  if (had) return;
  void fetch("/api/sent", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ src }), keepalive: true }).catch(() => {});
}

/** Where the line was, for a join from this browser in the last SENT_KEEP_DAYS, or null. */
export const sentNow = (): SentSrc | null => read()?.src ?? null;

/** Joined: the mark has done its job. */
export function dropSent(): void {
  mem = null;
  try {
    localStorage.removeItem(KEY);
  } catch {}
}
