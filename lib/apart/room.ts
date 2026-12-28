/**
 * Room for the files members upload (server only). A file waits in the server's memory for its turn in the process that reads it
 * (files.ts), and 24 files of 24 MB took the server from 235 MB to 2.0 GB (2026-12-25). So all of them together have a limit, and
 * room is taken before a byte of one is read in: past the limit the answer is that Merlin is busy.
 *
 * Two members can't take all of it. A member who holds nothing may use any of it; one who does may add a file only while all the
 * files together stay under ROOM_BESIDE, which leaves room for two more files of the largest size.
 */

const MB = 1024 * 1024;
/** What all the files in the server's memory may weigh together. */
export const ROOM_BYTES = 100 * MB;
/** The same, for a member's second file and on. */
export const ROOM_BESIDE = 48 * MB;
/** A body that stops coming for this long gives its room back. */
const STILL_MS = 20_000;
/** And so does one that is not all here in this long: a minute, and three seconds for each MB it may weigh (25 MB: 2 minutes 15). */
export const wholeMs = (bytes: number): number => 60_000 + Math.ceil((bytes / MB) * 3_000);
/** What the buffer a body is copied into starts at. It doubles as the body comes, and is never larger than the room taken. */
const FIRST_BYTES = 64 * 1024;

// One for the whole server, however many times the built app holds this file.
const held = ((globalThis as { __rnRoom?: Map<string, number> }).__rnRoom ??= new Map<string, number>());
/** What is held now, by everyone. */
export const roomHeld = (): number => [...held.values()].reduce((n, b) => n + b, 0);

/** Room for a file of a member's. Null: there is none now. Call what comes back once the file is read; a second call does nothing. */
export function roomFor(who: string, bytes: number): (() => void) | null {
  const mine = held.get(who) ?? 0;
  if (roomHeld() + bytes > (mine ? ROOM_BESIDE : ROOM_BYTES)) return null;
  held.set(who, mine + bytes);
  let on = true;
  return () => {
    if (!on) return;
    on = false;
    const left = (held.get(who) ?? 0) - bytes;
    if (left > 0) held.set(who, left);
    else held.delete(who);
  };
}

/**
 * A request's body, read in once there is room for it. "big": over `most` bytes, and "busy": no room, both before it is read in.
 * "gone": it stopped coming, or came too slowly. `done` gives the room back, once the file is read.
 */
export async function bodyOf(req: Request, who: string, most: number, { still = STILL_MS, whole = wholeMs }: { still?: number; whole?: (bytes: number) => number } = {}): Promise<{ body: Buffer; done: () => void } | "big" | "busy" | "gone"> {
  const said = req.headers.get("content-length");
  const size = said === null ? most : Number(said);
  if (!(size <= most)) return "big";
  // Without a length it may be as large as one may be.
  const done = roomFor(who, size);
  if (!done) return "busy";
  const reader = req.body?.getReader();
  const stop = (why: "big" | "gone") => {
    void reader?.cancel().catch(() => undefined);
    done();
    return why;
  };
  const until = performance.now() + whole(size);
  // Copied out of each piece at once: a file sent a few bytes at a time holds no more than its size, however many pieces it is in.
  let body = Buffer.allocUnsafeSlow(Math.min(size, FIRST_BYTES));
  let n = 0;
  try {
    while (reader) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const left = Math.min(still, until - performance.now());
      if (left <= 0) return stop("gone");
      const got = await Promise.race([reader.read(), new Promise<null>((go) => (timer = setTimeout(() => go(null), left)))]).finally(() => clearTimeout(timer));
      if (!got) return stop("gone");
      if (got.done) break;
      // More than it said it was.
      const to = n + got.value.byteLength;
      if (to > size) return stop("big");
      if (to > body.length) {
        const more = Buffer.allocUnsafeSlow(Math.min(size, Math.max(to, body.length * 2)));
        body.copy(more, 0, 0, n);
        body = more;
      }
      body.set(got.value, n);
      n = to;
    }
  } catch {
    return stop("gone");
  }
  return { body: body.subarray(0, n), done };
}
