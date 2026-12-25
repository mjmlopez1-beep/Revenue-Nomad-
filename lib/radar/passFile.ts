/**
 * Crystal Ball's whole-table passes (lib/radar/signals.ts), kept on the volume so a server that has just started has them.
 *
 * A deploy stops the old server before the new one starts (a volume belongs to one at a time), so whatever a start works
 * out, members wait for. Home needs the passes first, and they are the longest part of it: seconds of the one thread
 * (4 s of it at 24,000 companies, 2026-12-22). They are the same for every member and hold no plan, lock or permission: what a member
 * may see is decided from the state as it is now, after, exactly as with passes worked out in memory.
 *
 * Kept passes are used only when all of these are the same as when they were made; anything else, and they are worked out:
 *  - what the passes read: every record of the state (lib/table.ts recordsKey, a hash of the parts themselves as loaded),
 *    members' connections files and Google networks among them;
 *  - the member seed and the switches.
 * Made by other code that shapes a pass (lib/radar: a release), they are read only by a reader of their very version
 * (passReaders.ts) and stand in for ten minutes at most.
 * Made in this hour by the same server code, they are this hour's. Made in the hour before, or by server code that differs
 * outside lib/radar, they stand in as the hour before's do at the turn of an hour (signals.ts staleFor): pages are
 * answered from them while this hour's are worked out in the background, seconds later.
 *
 * One file, `kept/passes.bin` in the data folder, sealed with a key made from RN_INTEL_SEED_KEY as the seed itself is
 * (plain where there is none: a developer's machine). It is replaced whole, removed within seconds when a member's connections
 * file or network changes, and never backed up. A file that is damaged, sealed with another key or cut short is no file.
 * RN_KEEP_PASSES=off keeps and reads nothing.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import * as zlib from "node:zlib";
import { PASSES_MAX_MB, RESERVE_MB, keptDir, outOfRoom, roomFor, tidyKept } from "../keptDir";
import { codeKey, switches } from "../codeKey";
import { inWorker } from "../worker/role";
import { breathe } from "../stateCopy";
import { timed } from "../slow";
import { DATA_DIR, loadSeed, loadState, recordsKey, seedPrint, type Seed, type State } from "../table";
import { NotPlain, pack, unpack } from "./pack";
import { tableInternals as T } from "../table";
import { oldCodeMs, readerOf } from "./passReaders";
import { DETECT_FORMAT, HOUR_MS, MEMBER_FILES, PASS_OWN_PARTS, passesKept, putPasses, useRestore, freshPasses, } from "./signals";

/** Up by one when the file's own shape changes. */
export const FORMAT = `2.${DETECT_FORMAT}`;
const FILE = () => path.join(keptDir(DATA_DIR), "passes.bin");
const on = () => process.env.RN_KEEP_PASSES !== "off";
const sha = (x: string) => createHash("sha256").update(x).digest("hex");
const sealKey = () => (process.env.RN_INTEL_SEED_KEY ? createHash("sha256").update(`merlin kept passes\u0000${process.env.RN_INTEL_SEED_KEY}`).digest() : null);

/** The file's first line; the passes' own lines follow (pack.ts). */
interface Head {
  format: string;
  /** What the passes were made from (inputsKey). */
  key: Inputs;
  /** The server code's hash, and the hour they are as of. */
  lib: string;
  hour: number;
}
/** Compressed off the thread where this Node can (zstd, Node 22.15 on), as they are otherwise. */
type Z = { zstdCompress?: typeof zlib.gzip; zstdDecompress?: typeof zlib.gunzip };
const z = zlib as unknown as Z;
async function squeeze(b: Buffer): Promise<Buffer> {
  return z.zstdCompress ? Buffer.concat([Buffer.from("z"), await promisify(z.zstdCompress)(b)]) : Buffer.concat([Buffer.from("-"), b]);
}
async function unsqueeze(b: Buffer): Promise<Buffer | null> {
  const body = b.subarray(1);
  if (b[0] === 45) return body;
  return b[0] === 122 && z.zstdDecompress ? (promisify(z.zstdDecompress) as (b: Buffer, o: object) => Promise<Buffer>)(body, { chunkSize: 16 * 1024 * 1024 }) : null;
}

/** What the passes were made from, each part its own hash: a start can say which of them moved. */
async function inputsKey(seed: Seed, s: State): Promise<Record<"code" | "seed" | "switches" | "records", string>> {
  return {
    code: sha([FORMAT, codeKey().radar].join("\n")),
    seed: sha([seedPrint(seed), T.pubId("kept-passes")].join("\n")),
    switches: sha(switches().join("\n")),
    records: await recordsKey(s, PASS_OWN_PARTS, breathe),
  };
}
type Inputs = Awaited<ReturnType<typeof inputsKey>>;
const moved = (a: Inputs, b: Inputs) => (Object.keys(b) as (keyof Inputs)[]).filter((k) => a?.[k] !== b[k]);

function seal(plain: Buffer): Buffer {
  const key = sealKey();
  if (!key) return Buffer.concat([Buffer.from("P"), createHash("sha256").update(plain).digest(), plain]);
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  const body = c.update(plain);
  c.final();
  return Buffer.concat([Buffer.from("S"), iv, c.getAuthTag(), body]);
}
function unseal(raw: Buffer): Buffer | null {
  const key = sealKey();
  const kind = raw.subarray(0, 1).toString();
  if (!key) return kind === "P" && createHash("sha256").update(raw.subarray(33)).digest().equals(raw.subarray(1, 33)) ? raw.subarray(33) : null;
  if (kind !== "S") return null;
  const d = createDecipheriv("aes-256-gcm", key, raw.subarray(1, 13));
  d.setAuthTag(raw.subarray(13, 29));
  const plain = d.update(raw.subarray(29));
  d.final();
  return plain;
}

/** What the last start found: "warm" (this hour's), "stand-in" (the hour before's, or other server code's), or why nothing. For the log and the checks. */
type Found = "warm" | "stand-in" | "none" | "unread" | "other" | "old" | "damaged";
export let restored: Found | null = null;

const SAID: Record<Found, string> = {
  warm: "read, this hour's",
  "stand-in": "read, standing in while this hour's are worked out",
  none: "not read: there is no file",
  unread: "not read: the file could not be opened",
  other: "not read: made from something else",
  old: "not read: made more than an hour ago",
  damaged: "not read: the file is damaged or sealed with another key",
};
/** Read the kept passes into the memory of this state, when they are its own. Never throws. Said in the log either way, once a start. */
export async function restorePasses(seed: Seed, s: State, nowMs = Date.now()): Promise<Found | null> {
  if (!on()) {
    console.log("kept passes: off (RN_KEEP_PASSES)");
    return null;
  }
  const t0 = performance.now();
  const say = (r: Found, why = "") => {
    console.log(`kept passes: ${SAID[r]}${why ? ` (${why})` : ""}, ${Math.round(performance.now() - t0)} ms`);
    return (restored = r);
  };
  let raw: Buffer;
  try {
    raw = await fs.readFile(FILE());
  } catch (e) {
    return (e as { code?: unknown } | null)?.code === "ENOENT" ? say("none") : say("unread", whyNot(e));
  }
  try {
    const small = unseal(raw);
    const plain = small && (await unsqueeze(small));
    if (!plain) return say("damaged");
    // Read a line at a time: the head first, and the passes only when it is these records' file.
    const lines: string[] = [];
    for (let i = 0; i < plain.length; ) {
      const e = plain.indexOf(10, i);
      if (e < 0) return say("damaged");
      lines.push(plain.toString("utf8", i, e));
      i = e + 1;
      if (lines.length % 8 === 0) await breathe();
    }
    const k = JSON.parse(lines.shift()!) as Head;
    const reader = readerOf(k.format);
    if (!reader) return say("other", "another format");
    const hour = Math.floor(nowMs / HOUR_MS);
    if (k.hour !== hour && k.hour !== hour - 1) return say("old");
    const differ = moved(k.key, await inputsKey(seed, s));
    // The code alone may differ, for a while: nothing they were made from has changed.
    const oldCode = differ.includes("code") || k.format !== FORMAT;
    const records = differ.filter((x) => x !== "code");
    if (records.length) return say("other", `${records.join(", ")} changed`);
    const passes = reader.read(await timed("kept.read:all", () => unpack(lines, breathe)));
    if (!passes) return say("damaged", "not what its version holds");
    const own = !oldCode && k.hour === hour && k.lib === codeKey().lib;
    putPasses(seed, s, hour, passes, own, oldCode ? Date.now() + oldCodeMs() : undefined);
    if (own) saved = { hour, parts: partsOf(s) };
    return say(own ? "warm" : "stand-in", oldCode ? "made by the last release, for 10 minutes at most" : "");
  } catch (e) {
    return say("damaged", whyNot(e));
  }
}

/* ---------- keeping them ---------- */
/** What the file on the disk was made from: the parts themselves (a part nobody changed is the same object, lib/cow.ts). */
let saved: { hour: number; parts: Map<string, unknown> } | null = null;
let own: { [k: string]: unknown } | null = null;
/** What a person had taken away: a change to any of these takes the file with it, at the next look, whether or not a new one can be written. */
const TAKEN_AWAY = [...MEMBER_FILES, "closures", "forgets", "leadersRemoved", "siteNamesOff", "names"] as const;
let warmedAt = 0;
let saidSize = false;
let busy = false;
const partsOf = (s: State): Map<string, unknown> => new Map(Object.entries(s).filter(([k]) => recordsKey.reads(k, PASS_OWN_PARTS)));
const sameParts = (a: Map<string, unknown>, b: Map<string, unknown>) => a.size === b.size && [...a].every(([k, v]) => b.get(k) === v);

/** Write this hour's passes for the state served now. Returns false when there are none to write. */
export async function savePasses(seed: Seed, s: State, nowMs = Date.now()): Promise<boolean> {
  const hour = Math.floor(nowMs / HOUR_MS);
  const passes = passesKept(seed, s, hour);
  if (!passes) return false;
  const key = await inputsKey(seed, s);
  await breathe();
  const head: Head = { format: FORMAT, key, lib: codeKey().lib, hour };
  const lines = await timed("kept.write:all", () => pack(passes, breathe));
  const parts: Buffer[] = [Buffer.from(`${JSON.stringify(head)}\n`)];
  for (const l of lines) {
    parts.push(Buffer.from(`${l}\n`));
    if (parts.length % 8 === 0) await breathe();
  }
  const sealed = seal(await squeeze(Buffer.concat(parts)));
  const file = FILE();
  // The old file and the new one are both there for a moment. No room, or too large: none is kept (lib/keptDir.ts).
  if (!(await roomFor(DATA_DIR, sealed.length, PASSES_MAX_MB))) {
    await dropPasses();
    if (!saidSize) console.log(`kept passes: ${(sealed.length / 1024 / 1024).toFixed(1)} MB not kept (at most ${PASSES_MAX_MB} MB, with ${RESERVE_MB} MB left free)`);
    saidSize = true;
    return false;
  }
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  try {
    await fs.writeFile(tmp, sealed, { mode: 0o600 });
    await fs.rename(tmp, file);
  } catch (e) {
    await fs.rm(tmp, { force: true }).catch(() => undefined);
    outOfRoom(e, DATA_DIR);
    throw e;
  }
  saved = { hour, parts: partsOf(s) };
  if (!saidSize) console.log(`kept passes: ${(sealed.length / 1024 / 1024).toFixed(1)} MB`);
  saidSize = true;
  return true;
}
export const dropPasses = async (): Promise<void> => {
  saved = null;
  await fs.rm(FILE(), { force: true }).catch(() => undefined);
};

/** Looked at this often; the passes are worked out for the file alone at most every WORK_MS, and written at most every WRITE_MS. */
const LOOK_MS = 5_000;
const WRITE_MS = 60_000;
const WORK_MS = 5 * 60_000;
let wroteAt = 0;
/** Records still changing (a job saving every few seconds) are let finish first: a file made now would be of no use in a moment. */
const STILL_MS = 10_000;
let lookedAt: { parts: Map<string, unknown>; since: number } | null = null;
/** After a file that could not be made, none is tried for this long. */
const AGAIN_MS = 3_600_000;
let tryAgainAt = 0;
/** Why a file could not be made, for the log: names and codes only (NotPlain's path is field names), never a value or a message. */
export function whyNot(e: unknown): string {
  if (e instanceof NotPlain) return `NotPlain: ${e.type} at ${e.path.join(".") || "the root"}`;
  if (!(e instanceof Error)) return "not an error";
  const x = e as unknown as { name?: unknown; code?: unknown; syscall?: unknown; constructor?: { name?: unknown } };
  const word = (v: unknown) => (typeof v === "string" && /^[A-Za-z0-9_]{1,40}$/.test(v) ? v : null);
  return [word(x.constructor?.name) ?? word(x.name) ?? "error", word(x.code), word(x.syscall)].filter(Boolean).join(" ");
}
/** One look: a file no longer the state's own is made again, when the server is quiet (`quiet`). */
export async function keepPasses(quiet: () => boolean, nowMs = Date.now()): Promise<void> {
  if (busy || !on()) return;
  busy = true;
  try {
    // The volume short of room: nothing here stays on it, and nothing new is made.
    if (await tidyKept(DATA_DIR)) saved = null;
    const [seed, s] = await Promise.all([loadSeed(), loadState()]);
    // A connections file, a network, an account or a name was taken away: what was made from the old one leaves the disk at once.
    const mine = Object.fromEntries(TAKEN_AWAY.map((k) => [k, (s as unknown as Record<string, unknown>)[k]]));
    const moved = !!own && TAKEN_AWAY.some((k) => own![k] !== mine[k]);
    own = mine;
    if (moved) await dropPasses();
    const now = partsOf(s);
    if (saved && saved.hour === Math.floor(nowMs / HOUR_MS) && sameParts(saved.parts, now)) return;
    if (!lookedAt || !sameParts(lookedAt.parts, now)) lookedAt = { parts: now, since: lookedAt ? nowMs : 0 };
    if (nowMs - lookedAt.since < STILL_MS) return;
    if (nowMs < tryAgainAt || nowMs - wroteAt < WRITE_MS || !quiet()) return;
    if (!passesKept(seed, s, Math.floor(nowMs / HOUR_MS))) {
      if (nowMs - warmedAt < WORK_MS) return;
      warmedAt = nowMs;
      await freshPasses(seed, s, nowMs);
    }
    wroteAt = nowMs;
    await savePasses(seed, s, nowMs);
  } catch (e) {
    // Not again for an hour: what failed once fails the same way each minute, and costs the whole of it each time.
    tryAgainAt = nowMs + AGAIN_MS;
    console.error(`kept passes: not written (${whyNot(e)}); trying again in an hour`);
  } finally {
    busy = false;
  }
}
let timer: ReturnType<typeof setInterval> | null = null;
/** From the web process, once it has warmed (lib/warm.ts). */
export function startKeeping(quiet: () => boolean): void {
  if (timer || !on() || inWorker()) return;
  timer = setInterval(() => void keepPasses(quiet), LOOK_MS);
  timer.unref?.();
}
/** The first pass asked for reads the file first (signals.ts passKeptSliced waits for it). */
useRestore(async (seed, s) => void (await restorePasses(seed, s)));
