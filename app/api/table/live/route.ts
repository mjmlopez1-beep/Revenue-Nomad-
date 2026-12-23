import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { BEAT_MS, chatLiveOn, closeAllLines, openLine, type ChatEvent } from "@/lib/chatLive";
import { limited } from "@/lib/rateLimit";
import { memberForToken } from "@/lib/table";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const COOKIE = "rn_table";
const err = (message: string, status: number) => NextResponse.json({ error: message }, { status, headers: { "cache-control": "no-store" } });

let ending = false;
/** Set with the first line, never before: a deploy ends the lines, so the process can finish and pages move to the next one. */
let listening = false;

/**
 * GET   The member's line for Messages (lib/chatLive.ts), as server-sent events: `event: ready` once it is open, then
 *       `data: {"id","kind"}` for each of their own conversations that changed. Their sign-in is checked when it opens
 *       and at every beat, and signing out closes it. 404 while RN_CHAT_LIVE is off.
 */
export const GET = guarded(async (req: NextRequest) => {
  if (!chatLiveOn()) return err("Not found.", 404);
  const token = req.cookies.get(COOKIE)?.value ?? null;
  const me = await memberForToken(token);
  if (!me || !token) return err("You're signed out. Sign in again.", 401);
  if (ending) return err("Merlin is starting again. Try in a moment.", 503);
  if (limited(`chat-live:${me.id}`, 60, 60_000)) return err("That's a lot in one minute. Give it a moment.", 429);
  if (!listening) {
    listening = true;
    process.once("SIGTERM", () => {
      ending = true;
      closeAllLines();
    });
  }

  const enc = new TextEncoder();
  let out: ReadableStreamDefaultController<Uint8Array>;
  let beat: ReturnType<typeof setInterval> | null = null;
  let off: (() => void) | null = null;
  const close = () => {
    off?.();
    off = null;
    if (beat) clearInterval(beat);
    beat = null;
    try {
      out.close();
    } catch {
      /* closed */
    }
  };
  const write = (s: string) => {
    try {
      // A page that stopped reading: let it go, it opens a new line when it is back.
      if ((out.desiredSize ?? 0) < -200) return close();
      out.enqueue(enc.encode(s));
    } catch {
      close();
    }
  };
  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      out = c;
      off = openLine(me.id, { token, send: (e: ChatEvent) => write(`data: ${JSON.stringify(e)}\n\n`), close });
      if (!off) return;
      write("event: ready\ndata: {}\n\n");
      beat = setInterval(() => {
        void memberForToken(token).then(
          (m) => (m?.id === me.id ? write(": keep\n\n") : close()),
          () => close(),
        );
      }, BEAT_MS);
    },
    cancel: close,
  });
  if (!off) return err("Merlin is open in a lot of tabs. New messages still show, a little later.", 429);
  if (req.signal.aborted) close();
  else req.signal.addEventListener("abort", close);
  return new Response(stream, { headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store, no-transform", "x-accel-buffering": "no", connection: "keep-alive" } });
});
