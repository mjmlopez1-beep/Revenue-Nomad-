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
 *  - the member seed, the switches, and the code that shapes a pass (lib/radar).
 * Made in this hour by the same server code, they are this hour's. Made in the hour before, or by server code that differs
 * outside lib/radar, they stand in as the hour before's do at the turn of an hour (signals.ts hourBefore): pages are
 * answered from them while this hour's are worked out in the background, seconds later.
 *
 * One file, `kept/passes.bin` in the data folder, sealed with a key made from RN_INTEL_SEED_KEY as the seed itself is
 * (plain where there is none: a developer's machine). It is replaced whole, removed the moment a member's connections
 * file or network changes, and never backed up. A file that is damaged, sealed with another key or cut short is no file.
 * RN_KEEP_PASSES=off keeps and reads nothing.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { deserialize, serialize } from "node:v8";
import { codeKey, switches } from "../codeKey";
import { inWorker } from "../worker/role";
import { breathe } from "../stateCopy";
import { timed } from "../slow";
import { DATA_DIR, loadSeed, loadState, pubId, recordsKey, seedPrint, type Seed, type State } from "../table";
import { HOUR_MS, PASS_OWN_PARTS, passesKept, putPasses, useRestore, warmPasses, type KeptPasses } from "./signals";

/** Up by one when the file's own shape changes. */
const FORMAT = 1;
const FILE = () => path.join(DATA_DIR, "kept", "passes.bin");
const on = () => process.env.RN_KEEP_PASSES !== "off";
const sha = (x: string) => createHash("sha256").update(x).digest("hex");
const sealKey = () => (process.env.RN_INTEL_SEED_KEY ? createHash("sha256").update(`merlin kept passes\u0000${process.env.RN_INTEL_SEED_KEY}`).digest() : null);

interface Kept {
  format: number;
  /** What the passes were made from (inputsKey). */
  key: string;
  /** The server code's hash, and the hour they are as of. */
  lib: string;
  hour: number;
  passes: KeptPasses;
}

async function inputsKey(seed: Seed, s: State): Promise<string> {
  return sha([FORMAT, codeKey().radar, seedPrint(seed), pubId("kept-passes"), ...switches(), await recordsKey(s, PASS_OWN_PARTS, breathe)].join("\n"));
}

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
export let restored: "warm" | "stand-in" | "none" | "other" | "old" | "damaged" | null = null;

/** Read the kept passes into the memory of this state, when they are its own. Never throws. */
export async function restorePasses(seed: Seed, s: State, nowMs = Date.now()): Promise<typeof restored> {
  if (!on()) return null;
  const say = (r: typeof restored) => (restored = r);
  let raw: Buffer;
  try {
    raw = await fs.readFile(FILE());
  } catch {
    return say("none");
  }
  try {
    const plain = unseal(raw);
    if (!plain) return say("damaged");
    const k = timed("kept.read", () => deserialize(plain) as Kept);
    if (k.format !== FORMAT) return say("other");
    const hour = Math.floor(nowMs / HOUR_MS);
    if (k.hour !== hour && k.hour !== hour - 1) return say("old");
    if (k.key !== (await inputsKey(seed, s))) return say("other");
    const own = k.hour === hour && k.lib === codeKey().lib;
    putPasses(seed, s, own ? hour : hour - 1, k.passes);
    if (own) saved = { hour, parts: partsOf(s) };
    return say(own ? "warm" : "stand-in");
  } catch {
    return say("damaged");
  }
}

/* ---------- keeping them ---------- */
/** What the file on the disk was made from: the parts themselves (a part nobody changed is the same object, lib/cow.ts). */
let saved: { hour: number; parts: Map<string, unknown> } | null = null;
let own: { [k: string]: unknown } | null = null;
let warmedAt = 0;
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
  const kept: Kept = { format: FORMAT, key, lib: codeKey().lib, hour, passes };
  const plain = timed("kept.write", () => serialize(kept));
  await breathe();
  const sealed = timed("kept.seal", () => seal(plain));
  const file = FILE();
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  await fs.writeFile(tmp, sealed, { mode: 0o600 });
  await fs.rename(tmp, file);
  saved = { hour, parts: partsOf(s) };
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
/** One look: a file no longer the state's own is made again, when the server is quiet (`quiet`). */
export async function keepPasses(quiet: () => boolean, nowMs = Date.now()): Promise<void> {
  if (busy || !on()) return;
  busy = true;
  try {
    const [seed, s] = await Promise.all([loadSeed(), loadState()]);
    // A connections file or a network changed (deleted, say): what was made from the old one leaves the disk at once.
    const mine = Object.fromEntries(PASS_OWN_PARTS.map((k) => [k, (s as unknown as Record<string, unknown>)[k]]));
    const moved = !!own && PASS_OWN_PARTS.some((k) => own![k] !== mine[k]);
    own = mine;
    if (moved) await dropPasses();
    if (saved && saved.hour === Math.floor(nowMs / HOUR_MS) && sameParts(saved.parts, partsOf(s))) return;
    if (nowMs - wroteAt < WRITE_MS || !quiet()) return;
    if (!passesKept(seed, s, Math.floor(nowMs / HOUR_MS))) {
      if (nowMs - warmedAt < WORK_MS) return;
      warmedAt = nowMs;
      await warmPasses(seed, s, nowMs - 31 * 86_400_000, nowMs);
    }
    wroteAt = nowMs;
    await savePasses(seed, s, nowMs);
  } catch (e) {
    console.error(`kept passes: not written (${e instanceof Error ? e.name : "error"})`);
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
