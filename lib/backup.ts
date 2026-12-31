/**
 * Backups of the runtime state (intel.json: everything members added, unlocks, credits) and of
 * the files members upload or sign (signed PDFs, uploaded documents, signatures).
 *
 * 1. Daily snapshot on the data volume, gzipped: <data>/backups/intel-YYYY-MM-DD.json.gz, the
 *    last 14 days kept. Older uncompressed snapshots (intel-YYYY-MM-DD.json) are still read and
 *    count toward the 14 days.
 * 2. Off-site copy to an S3-compatible bucket (e.g. a Railway bucket) when these are set:
 *      RN_BACKUP_S3_ENDPOINT  e.g. https://storage.railway.app
 *      RN_BACKUP_S3_BUCKET
 *      RN_BACKUP_S3_KEY_ID / RN_BACKUP_S3_SECRET
 *      RN_BACKUP_S3_REGION    (default "auto")
 *      RN_BACKUP_S3_PATH_STYLE=1 for path-style endpoints (default: virtual-hosted, as Railway uses)
 *    The state goes up as backups/intel-YYYY-MM-DD.json.gz, overwritten through the day by the
 *    latest state (at most once an hour).
 * 3. With the same hourly upload, every file under <data>/proposals, <data>/documents and
 *    <data>/members that is new or changed since it last went up is uploaded once, under
 *    files/<path inside the data folder> (backupFiles). What went up is tracked in
 *    <data>/backups/files-manifest.json (path, size, time, SHA-256; never contents), and a copy of
 *    the manifest goes up as files/manifest.json. Nothing outside those three folders is read.
 * 4. Deleting (pruneBackups, once a day with the first write, never on a day uploads are held):
 *    off-site copies are kept OFFSITE_KEEP_DAYS (30). A state copy in the bucket (backups/intel-<day>,
 *    either form, and backups/before-<label>-<time> safety copies) is deleted once its day is 30
 *    or more days before today. A file deleted on the volume is marked gone in the manifest; its
 *    copy under files/ is deleted once the day it was marked gone is 30 or more days back, and it
 *    leaves the manifest. A deleted account's files go at once (forgetFiles). On the volume the
 *    safety and incident copies (backups/before-*, intel.json.replaced-* and .corrupt-*,
 *    intel.restore.json.applied-* and .bad-*) go after the same 30 days. The bucket is listed
 *    (ListObjectsV2, prefix backups/), so a copy missed one day (a failure, a day the server was
 *    down) is deleted the next. files/manifest.json is never deleted. So data deleted in Merlin
 *    is gone from every copy within 30 days.
 *
 * After a restore (holdUploads) nothing goes up that day, files included, and nothing is pruned.
 * restoreFiles puts the files back from the bucket (RN_RESTORE_FILES=1 at start,
 * docs/RESTORE-RUNBOOK.md). Logs say counts only, never a file's contents.
 */
import { promises as fs } from "fs";
import path from "path";
import { promisify } from "util";
import { gunzip as gunzipCb, gzip as gzipCb } from "zlib";
import { createHash, createHmac } from "crypto";
import { outOfRoom } from "./keptDir";
import { checkDisk } from "./storage";

const gzip = promisify(gzipCb);
const gunzip = promisify(gunzipCb);
const KEEP_DAYS = 14;
/** Off-site copies (and the volume's safety and incident copies) are kept this many days, then deleted (pruneBackups). */
export const OFFSITE_KEEP_DAYS = 30;
const DAY_MS = 86_400_000;
let lastUpload = 0;
/** The day pruneBackups last ran in this process: once a day at most. */
let prunedDay: string | null = null;
/** The day whose snapshot is already on disk, so later writes that day skip the disk checks. */
let snappedDay: string | null = null;
/** A daily snapshot's file name: the gzipped one, or an older uncompressed one. */
export const BACKUP_FILE = /^intel-\d{4}-\d{2}-\d{2}\.json(\.gz)?$/;
/** The folders of the data volume whose files are backed up off-site. */
export const FILE_FOLDERS = ["proposals", "documents", "members", "history-safe"] as const;
/** The local record of what files went up. */
export const FILES_MANIFEST = "files-manifest.json";

const today = () => new Date().toISOString().slice(0, 10);
/** The day on which nothing is uploaded off-site (see holdUploads). */
let heldDay: string | null = null;
/**
 * Keep today's off-site copy as it is. Called when this process started from an empty state or
 * from a backup: what is in memory may be older or emptier than the copy already uploaded today,
 * and that copy may be the best one left. Uploads start again tomorrow, under tomorrow's name.
 */
export function holdUploads(): void {
  heldDay = today();
}
/** Uploads are held today (after a restore or an empty start). */
export const uploadsHeld = () => heldDay === today();

/** gzip, or plain text, as a string: a backup or a restore file in either form (told by gzip's magic bytes). */
export async function readMaybeGzip(buf: Buffer): Promise<string> {
  if (buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b) return (await gunzip(buf)).toString("utf8");
  return buf.toString("utf8");
}

/** Snapshots on disk, one per day (a gzipped one wins over an old plain one for the same day), oldest first. */
async function snapshotsByDay(dir: string): Promise<{ day: string; files: string[] }[]> {
  const days = new Map<string, string[]>();
  for (const f of (await fs.readdir(dir).catch(() => [] as string[])).filter((x) => BACKUP_FILE.test(x))) {
    const d = f.slice(6, 16);
    days.set(d, [...(days.get(d) ?? []), f]);
  }
  return [...days.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([day, files]) => ({ day, files }));
}

/** The bytes of a text in pieces, a megabyte at a time with the thread given back between: in one go, a large state held every page (Dec 23, 2026). A piece never ends inside a character. */
export async function bytesOf(pieces: readonly string[]): Promise<Buffer> {
  const out: Buffer[] = [];
  let some: string[] = [];
  let n = 0;
  const flush = async () => {
    out.push(Buffer.from(some.join(""), "utf8"));
    some = [];
    n = 0;
    await new Promise<void>((r) => setImmediate(r));
  };
  for (const p of pieces)
    for (let i = 0; i < p.length; ) {
      let to = Math.min(p.length, i + MEGABYTE - n);
      // Never between the two halves of one character.
      if (to < p.length && (p.charCodeAt(to - 1) & 0xfc00) === 0xd800) to++;
      some.push(p.slice(i, to));
      n += to - i;
      i = to;
      if (n >= MEGABYTE) await flush();
    }
  if (n) await flush();
  return Buffer.concat(out);
}
const MEGABYTE = 1024 * 1024;

/** `json`: the state's text, or its pieces (only asked for when a snapshot or an upload is due, once a day or hour). */
export async function snapshot(dataDir: string, json: string | (() => readonly string[])): Promise<void> {
  const day = today();
  let gz: Buffer | null = null;
  const zipped = async () => (gz ??= await gzip(await bytesOf(typeof json === "function" ? json() : [json])));
  if (snappedDay !== day) {
    const dir = path.join(dataDir, "backups");
    const file = path.join(dir, `intel-${day}.json.gz`);
    try {
      await fs.mkdir(dir, { recursive: true });
      // The first write of the day keeps the start-of-day state (in either form, if one is there already).
      const have = (await snapshotsByDay(dir)).some((x) => x.day === day);
      if (!have) {
        const tmp = `${file}.tmp`;
        const body = await zipped();
        await fs.writeFile(tmp, body).catch((e) => {
          if (!outOfRoom(e, dataDir)) throw e;
          return fs.writeFile(tmp, body);
        });
        await fs.rename(tmp, file);
        const days = await snapshotsByDay(dir);
        for (const old of days.slice(0, Math.max(0, days.length - KEEP_DAYS))) for (const f of old.files) await fs.unlink(path.join(dir, f)).catch(() => {});
      }
      snappedDay = day;
      // Once a day: a warning line in the log when the volume is over 70% full (lib/storage.ts).
      void checkDisk(dataDir);
    } catch (e) {
      console.error("backup snapshot failed", e);
    }
  }
  // Once a day, never on a day uploads are held (after a restore): delete copies past OFFSITE_KEEP_DAYS. A failure is tried again tomorrow.
  if (prunedDay !== day && heldDay !== day) {
    prunedDay = day;
    void pruneBackups(dataDir).catch((e) => console.error("backup prune failed", e instanceof Error ? e.message : "error"));
  }
  if (s3Configured() && heldDay !== day && Date.now() - lastUpload > 60 * 60 * 1000) {
    lastUpload = Date.now();
    zipped()
      .then((body) => putObject(`backups/intel-${day}.json.gz`, body, "application/gzip"))
      .catch((e) => console.error("backup upload failed", e instanceof Error ? e.message : e));
    void backupFiles(dataDir).catch((e) => console.error("file backup failed", e instanceof Error ? e.message : e));
  }
}

/**
 * A copy of the state taken before a one-time change to it (lib/testCleanup.ts), gzipped like the daily snapshots, in the
 * same folder: <data>/backups/before-<label>-<time>.json.gz. It is no daily snapshot (BACKUP_FILE), so it is never pruned
 * with them and never picked on its own to stand in for a damaged state file: someone puts it back by hand
 * (docs/RESTORE-RUNBOOK.md, as intel.restore.json). Written to a temporary name, renamed, then read back and compared, so
 * the caller only goes on when the copy on the disk is whole. Throws when any of that fails. Returns the file's name.
 * A copy goes off-site too when the bucket is set up (best effort: the copy on the volume is the one that counts).
 */
export async function snapshotBefore(dataDir: string, label: string, json: string, now = new Date()): Promise<string> {
  if (!/^[a-z0-9-]{1,40}$/.test(label)) throw new Error("backup label");
  const dir = path.join(dataDir, "backups");
  const name = `before-${label}-${now.toISOString().replace(/[:.]/g, "-")}.json.gz`;
  const file = path.join(dir, name);
  const body = await gzip(Buffer.from(json, "utf8"));
  await fs.mkdir(dir, { recursive: true });
  const tmp = `${file}.tmp`;
  try {
    await fs.writeFile(tmp, body).catch((e) => {
      if (!outOfRoom(e, dataDir)) throw e;
      return fs.writeFile(tmp, body);
    });
    await fs.rename(tmp, file);
    const back = (await gunzip(await fs.readFile(file))).toString("utf8");
    const sha = (x: string) => createHash("sha256").update(x).digest("hex");
    if (back.length !== json.length || sha(back) !== sha(json)) throw new Error("the backup read back differs from what was written");
  } catch (e) {
    await fs.unlink(tmp).catch(() => {});
    await fs.unlink(file).catch(() => {});
    throw e;
  }
  if (s3Configured() && heldDay !== today()) void putObject(`backups/${name}`, body, "application/gzip").catch((e) => console.error("backup upload failed", e instanceof Error ? e.message : e));
  return name;
}

export const s3Configured = () =>
  !!(process.env.RN_BACKUP_S3_ENDPOINT && process.env.RN_BACKUP_S3_BUCKET && process.env.RN_BACKUP_S3_KEY_ID && process.env.RN_BACKUP_S3_SECRET);

const sha256 = (s: string | Buffer) => createHash("sha256").update(s).digest("hex");
const hmac = (k: Buffer | string, s: string) => createHmac("sha256", k).update(s).digest();

/**
 * How long one request may take, its answer read: 2 minutes, and for a file going up the time it needs at a slow 200 KB a
 * second. A copy coming down (a restore) can be any size: 30 minutes. RN_BACKUP_TIMEOUT_MS: tests only.
 */
const S3_BASE_MS = 2 * 60_000;
const S3_BYTES_PER_MS = 200;
const S3_DOWN_MS = 30 * 60_000;
export const s3LimitMs = (method: "PUT" | "GET" | "DELETE", bytes: number, object: boolean): number =>
  Number(process.env.RN_BACKUP_TIMEOUT_MS) || (method === "GET" && object ? S3_DOWN_MS : S3_BASE_MS + Math.ceil(bytes / S3_BYTES_PER_MS));

/** One signed request to the bucket (AWS Signature V4, virtual-hosted or path style). `query`: a listing's parameters (key "" is the bucket itself). */
async function s3(method: "PUT" | "GET" | "DELETE", key: string, body?: Buffer | string, contentType = "application/json", query: Record<string, string> = {}): Promise<Response> {
  const endpoint = new URL(process.env.RN_BACKUP_S3_ENDPOINT!);
  const bucket = process.env.RN_BACKUP_S3_BUCKET!;
  const region = process.env.RN_BACKUP_S3_REGION || "auto";
  const keyId = process.env.RN_BACKUP_S3_KEY_ID!;
  const secret = process.env.RN_BACKUP_S3_SECRET!;
  const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, "");
  const date = amzDate.slice(0, 8);
  const pathStyle = process.env.RN_BACKUP_S3_PATH_STYLE === "1";
  // RFC 3986 per segment, as S3 wants it (encodeURIComponent leaves !'()* alone).
  const enc = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  const objectPath = `/${key.split("/").map(enc).join("/")}`;
  const canonicalUri = pathStyle ? `/${bucket}${objectPath}` : objectPath;
  const payloadHash = sha256(body ?? "");
  const host = pathStyle ? endpoint.host : `${bucket}.${endpoint.host}`;
  const put = method === "PUT";
  const canonicalHeaders = `${put ? `content-type:${contentType}\n` : ""}host:${host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
  const signedHeaders = `${put ? "content-type;" : ""}host;x-amz-content-sha256;x-amz-date`;
  const canonicalQuery = Object.entries(query)
    .map(([k, v]) => `${enc(k)}=${enc(v)}`)
    .sort()
    .join("&");
  const canonicalRequest = [method, canonicalUri, canonicalQuery, canonicalHeaders, signedHeaders, payloadHash].join("\n");
  const scope = `${date}/${region}/s3/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256(canonicalRequest)].join("\n");
  const kSigning = hmac(hmac(hmac(hmac(`AWS4${secret}`, date), region), "s3"), "aws4_request");
  const signature = createHmac("sha256", kSigning).update(stringToSign).digest("hex");
  const limit = s3LimitMs(method, typeof body === "string" ? Buffer.byteLength(body) : (body?.length ?? 0), !!key);
  return fetch(`${endpoint.protocol}//${host}${canonicalUri}${canonicalQuery ? `?${canonicalQuery}` : ""}`, {
    method,
    headers: {
      ...(put ? { "content-type": contentType } : {}),
      "x-amz-content-sha256": payloadHash,
      "x-amz-date": amzDate,
      Authorization: `AWS4-HMAC-SHA256 Credential=${keyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    },
    ...(put ? { body: typeof body === "string" ? body : new Uint8Array(body ?? Buffer.alloc(0)) } : {}),
    signal: AbortSignal.timeout(limit),
  }).catch((e) => {
    throw e instanceof Error && e.name === "TimeoutError" ? new Error(`S3 ${method} gave up after ${Math.round(limit / 1000)} s`) : e;
  });
}

/** PUT one object. */
export async function putObject(key: string, body: string | Buffer, contentType = "application/json"): Promise<void> {
  const r = await s3("PUT", key, body, contentType);
  if (!r.ok) throw new Error(`S3 PUT ${r.status}: ${(await r.text()).slice(0, 200)}`);
}

/** A state copy in the bucket, and the day in its name: backups/intel-<day>.json(.gz), or a safety copy backups/before-<label>-<time>.json.gz. */
const STATE_COPY = /^backups\/(?:intel-(\d{4}-\d{2}-\d{2})\.json(?:\.gz)?|before-[a-z0-9-]{1,40}-(\d{4}-\d{2}-\d{2})T\d{2}-\d{2}-\d{2}-\d{3}Z\.json\.gz)$/;
export const stateCopyDay = (key: string): string | null => {
  const m = STATE_COPY.exec(key);
  return m ? (m[1] ?? m[2] ?? null) : null;
};
/** A copy dated `day` (YYYY-MM-DD) is past keeping on `today`: its day is OFFSITE_KEEP_DAYS or more days back. Today's never is. */
export const pastKeeping = (day: string, today: string): boolean => {
  const cut = new Date(Date.parse(`${today}T00:00:00Z`) - OFFSITE_KEEP_DAYS * DAY_MS).toISOString().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && day <= cut;
};
/**
 * Keys deleteObject may delete: a backed-up file's copy (files/<proposals|documents|members>/...), or a state copy under
 * backups/ past keeping (OFFSITE_KEEP_DAYS) on `day`. Never files/manifest.json, never a state copy of the last 30 days.
 */
export const deletableKey = (key: string, day: string = today()) => {
  if (key.startsWith("files/")) return safeRel(key.slice("files/".length));
  const d = stateCopyDay(key);
  return !!d && pastKeeping(d, day);
};

/** DELETE one object: a file copy, or a state copy past keeping (deletableKey); refused for anything else. */
async function deleteObject(key: string, day: string = today()): Promise<void> {
  if (!deletableKey(key, day)) throw new Error("refused: not deletable");
  const r = await s3("DELETE", key);
  if (!r.ok && r.status !== 404) throw new Error(`S3 DELETE ${r.status}`);
}

/** Listing pages read at most (1,000 keys each). */
const LIST_PAGES_MAX = 50;
/** Every key under `prefix` (ListObjectsV2, signed GET on the bucket). */
export async function listKeys(prefix: string): Promise<string[]> {
  const keys: string[] = [];
  const unxml = (x: string) => x.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
  let token: string | null = null;
  for (let page = 0; page < LIST_PAGES_MAX; page++) {
    const r = await s3("GET", "", undefined, undefined, { "list-type": "2", prefix, ...(token ? { "continuation-token": token } : {}) });
    if (!r.ok) throw new Error(`S3 LIST ${r.status}`);
    const xml = await r.text();
    for (const m of xml.matchAll(/<Key>([^<]*)<\/Key>/g)) keys.push(unxml(m[1]));
    token = /<IsTruncated>true<\/IsTruncated>/.test(xml) ? (/<NextContinuationToken>([^<]*)<\/NextContinuationToken>/.exec(xml)?.[1] ?? null) : null;
    if (!token) break;
    token = unxml(token);
  }
  return keys;
}

/** GET one object, or null when the bucket has no such key. */
export async function getObject(key: string): Promise<Buffer | null> {
  const r = await s3("GET", key);
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`S3 GET ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}

/* ---------- uploaded files ---------- */

/** gone: when the file was found deleted on the volume (a replaced document, a deleted draft). A restore does not bring it back, and its off-site copy is deleted OFFSITE_KEEP_DAYS later (pruneBackups). */
/** purge: the file belonged to a deleted account; its off-site copy is being deleted (retried until it is), then the entry goes. */
type Manifest = Record<string, { size: number; mtimeMs: number; sha256: string; at: string; gone?: string; purge?: string }>;
/** A path inside the data folder that may be backed up or restored: one of FILE_FOLDERS, plain names, no "..". */
const SAFE_REL = new RegExp(`^(${FILE_FOLDERS.join("|")})(/[A-Za-z0-9_][A-Za-z0-9_.-]*)+$`);
/** A file being written right now (a temporary or staged name): not backed up until it is in place. */
const IN_FLIGHT = /\.tmp$/;
export const safeRel = (rel: string) => SAFE_REL.test(rel) && !rel.split("/").includes("..");

/** Every regular file under the backed-up folders (links are not followed), as paths inside the data folder. */
async function listFiles(dataDir: string): Promise<string[]> {
  const out: string[] = [];
  const walk = async (rel: string) => {
    const abs = path.join(dataDir, rel);
    const st = await fs.lstat(abs).catch(() => null);
    if (!st) return;
    if (st.isDirectory()) {
      for (const n of (await fs.readdir(abs).catch(() => [] as string[])).sort()) await walk(`${rel}/${n}`);
    } else if (st.isFile() && !IN_FLIGHT.test(rel) && safeRel(rel)) out.push(rel);
  };
  for (const f of FILE_FOLDERS) await walk(f);
  return out;
}

async function readManifest(dataDir: string): Promise<Manifest> {
  try {
    const m = JSON.parse(await fs.readFile(path.join(dataDir, "backups", FILES_MANIFEST), "utf8")) as unknown;
    return m && typeof m === "object" && !Array.isArray(m) ? (m as Manifest) : {};
  } catch {
    return {};
  }
}

let filesRunning = false;
/** backupFiles and forgetFiles change the manifest one at a time. */
let manifestLock: Promise<unknown> = Promise.resolve();
function locked<T>(fn: () => Promise<T>): Promise<T> {
  const run = manifestLock.then(fn, fn);
  manifestLock = run.catch(() => undefined);
  return run;
}
async function writeManifest(dataDir: string, manifest: Manifest): Promise<void> {
  const text = JSON.stringify(manifest);
  const file = path.join(dataDir, "backups", FILES_MANIFEST);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(`${file}.tmp`, text, { mode: 0o600 });
  await fs.rename(`${file}.tmp`, file);
  if (s3Configured()) await putObject("files/manifest.json", text);
}
/** Delete the off-site copies marked purge; an entry leaves the manifest once its copy is gone. True when the manifest changed. */
async function purgeMarked(manifest: Manifest): Promise<{ deleted: number; failed: number }> {
  const out = { deleted: 0, failed: 0 };
  for (const [rel, m] of Object.entries(manifest)) {
    if (!m.purge) continue;
    try {
      await deleteObject(`files/${rel}`);
      delete manifest[rel];
      out.deleted++;
    } catch {
      out.failed++;
    }
  }
  return out;
}

/**
 * A deleted account's files (lib/account.ts afterPurge: the 30-day delete, or a test member
 * deleted by an admin): their off-site copies are deleted too, and they leave the manifest, so
 * the bucket keeps nothing of the account. `prefixes` are the account's folders inside the data
 * folder (proposals/<send id>, documents/<document id>, members/<member id>). Only those
 * files' copies are ever deleted; nothing under backups/ is. Runs even while uploads are held
 * (deleting is what the member asked for). A copy that can't be deleted now stays marked and is
 * tried again with the next file backup. Counts only in the log.
 */
export function forgetFiles(dataDir: string, prefixes: string[]): Promise<{ deleted: number; failed: number }> {
  const want = prefixes.filter((p) => safeRel(p)).map((p) => `${p}/`);
  return locked(async () => {
    if (!want.length) return { deleted: 0, failed: 0 };
    const manifest = await readManifest(dataDir);
    const now = new Date().toISOString();
    let marked = 0;
    for (const [rel, m] of Object.entries(manifest))
      if (want.some((p) => rel.startsWith(p)) && !m.purge) {
        m.purge = now;
        marked++;
      }
    if (!marked) return { deleted: 0, failed: 0 };
    const out = s3Configured() ? await purgeMarked(manifest) : { deleted: 0, failed: marked };
    await writeManifest(dataDir, manifest).catch(() => undefined);
    console.log(`file backup: ${out.deleted} off-site ${out.deleted === 1 ? "copy" : "copies"} of a deleted account's files deleted, ${out.failed} to retry`);
    return out;
  });
}
/** Files are going up now (the checks wait on it). */
export const filesUnderWay = () => filesRunning;
/**
 * Upload each file under proposals/, documents/ and members/ that is new or changed since it
 * last went up (size and time first, then its SHA-256), once, as files/<path>. Nothing while
 * uploads are held. Deletes nothing off-site but a deleted account's copies still marked purge
 * (pruneBackups deletes the rest). Returns what it did (counts only).
 */
export async function backupFiles(dataDir: string): Promise<{ uploaded: number; skipped: number; failed: number }> {
  const none = { uploaded: 0, skipped: 0, failed: 0 };
  if (!s3Configured() || uploadsHeld() || filesRunning) return none;
  filesRunning = true;
  return locked(async () => {
  try {
    const manifest = await readManifest(dataDir);
    const out = { ...none };
    // A deleted account's copies that could not be deleted before: tried again first.
    let changed = (await purgeMarked(manifest)).deleted > 0;
    const here = await listFiles(dataDir);
    const present = new Set(here);
    // Deleted on the volume: marked gone in the manifest, so a restore leaves it out. Its off-site copy goes 30 days later (pruneBackups).
    for (const [rel, m] of Object.entries(manifest))
      if (!present.has(rel) && !m.gone && !m.purge) {
        m.gone = new Date().toISOString();
        changed = true;
      }
    for (const rel of here) {
      const abs = path.join(dataDir, rel);
      const st = await fs.stat(abs).catch(() => null);
      if (!st) continue;
      const had = manifest[rel];
      if (had && !had.gone && had.size === st.size && had.mtimeMs === st.mtimeMs) {
        out.skipped++;
        continue;
      }
      let bytes: Buffer;
      try {
        bytes = await fs.readFile(abs);
      } catch {
        continue;
      }
      const hash = sha256(bytes);
      if (had && had.sha256 === hash) {
        manifest[rel] = { size: st.size, mtimeMs: st.mtimeMs, sha256: hash, at: had.at };
        changed = true;
        out.skipped++;
        continue;
      }
      try {
        await putObject(`files/${rel}`, bytes, rel.endsWith(".pdf") ? "application/pdf" : rel.endsWith(".png") ? "image/png" : "application/octet-stream");
        manifest[rel] = { size: st.size, mtimeMs: st.mtimeMs, sha256: hash, at: new Date().toISOString() };
        changed = true;
        out.uploaded++;
      } catch {
        out.failed++;
      }
    }
    if (changed) await writeManifest(dataDir, manifest);
    if (out.uploaded || out.failed) console.log(`file backup: ${out.uploaded} uploaded, ${out.failed} failed, ${out.skipped} already off-site`);
    return out;
  } finally {
    filesRunning = false;
  }
  });
}

/** On the volume: a safety copy (backups/before-*) or a state file kept aside after an incident (intel.json.replaced-/corrupt-<time>, intel.restore.json.applied-/bad-<time>), and its day. */
const LOCAL_BEFORE = /^before-[a-z0-9-]{1,40}-(\d{4}-\d{2}-\d{2})T\d{2}-\d{2}-\d{2}-\d{3}Z\.json\.gz$/;
const LOCAL_ASIDE = /^intel\.(?:json\.(?:replaced|corrupt)|restore\.json\.(?:applied|bad))-(\d{4}-\d{2}-\d{2})T\d{2}-\d{2}-\d{2}-\d{3}Z$/;

/**
 * Delete what is past keeping (OFFSITE_KEEP_DAYS), once a day from snapshot (it never throws into
 * the caller; what fails is tried again the next day):
 *  - on the volume: safety copies (backups/before-*) and state files kept aside after an incident,
 *    once their day is 30 or more days back (the daily snapshots keep their own 14 days);
 *  - in the bucket: every state copy under backups/ (listed, so a missed day is caught up) whose day
 *    is 30 or more days back, and each file copy marked gone in the manifest on a day 30 or more days
 *    back, which then leaves the manifest. A file that is back on the volume is left to backupFiles.
 * Never today's copy or one of the last 30 days, never files/manifest.json. Nothing on a day uploads
 * are held (after a restore). Counts only in the log.
 */
export async function pruneBackups(dataDir: string, nowMs: number = Date.now()): Promise<{ local: number; deleted: number; failed: number }> {
  const out = { local: 0, deleted: 0, failed: 0 };
  if (uploadsHeld()) return out;
  const day = new Date(nowMs).toISOString().slice(0, 10);
  const sweep = async (dir: string, re: RegExp) => {
    for (const f of await fs.readdir(dir).catch(() => [] as string[])) {
      const d = re.exec(f)?.[1];
      if (d && pastKeeping(d, day)) await fs.unlink(path.join(dir, f)).then(() => void out.local++, () => void out.failed++);
    }
  };
  await sweep(path.join(dataDir, "backups"), LOCAL_BEFORE);
  await sweep(dataDir, LOCAL_ASIDE);
  if (s3Configured()) {
    try {
      for (const key of await listKeys("backups/")) {
        const d = stateCopyDay(key);
        if (!d || !pastKeeping(d, day)) continue;
        await deleteObject(key, day).then(() => void out.deleted++, () => void out.failed++);
      }
    } catch {
      out.failed++;
    }
    await locked(async () => {
      const manifest = await readManifest(dataDir);
      const present = new Set(await listFiles(dataDir));
      let changed = false;
      for (const [rel, m] of Object.entries(manifest)) {
        if (!m.gone || m.purge || present.has(rel) || !pastKeeping(m.gone.slice(0, 10), day)) continue;
        try {
          await deleteObject(`files/${rel}`, day);
          delete manifest[rel];
          changed = true;
          out.deleted++;
        } catch {
          out.failed++;
        }
      }
      if (changed) await writeManifest(dataDir, manifest).catch(() => void out.failed++);
    });
  }
  if (out.local || out.deleted || out.failed)
    console.log(`backup prune: ${out.deleted} off-site ${out.deleted === 1 ? "copy" : "copies"} past ${OFFSITE_KEEP_DAYS} days deleted, ${out.local} on the volume, ${out.failed} to retry tomorrow`);
  return out;
}

/**
 * Put the backed-up files back from the bucket (docs/RESTORE-RUNBOOK.md): every file the
 * off-site manifest lists that is missing on the volume (or differs from it) is fetched, checked
 * against its SHA-256 and written in place (0700 folders, 0600 files). A file on the volume that
 * already matches is left alone, and nothing is deleted. A file that had been deleted on the volume
 * (marked gone in the manifest, e.g. by an account closure) is not brought back. Counts only in the log.
 */
export async function restoreFiles(dataDir: string): Promise<{ restored: number; kept: number; failed: number }> {
  const out = { restored: 0, kept: 0, failed: 0 };
  if (!s3Configured()) throw new Error("the bucket is not set up (RN_BACKUP_S3_*)");
  const raw = await getObject("files/manifest.json");
  if (!raw) throw new Error("the bucket has no files/manifest.json");
  const manifest = JSON.parse(raw.toString("utf8")) as Manifest;
  const root = path.resolve(dataDir);
  // What is on the volume and matches the bucket goes in the local manifest, so it is not uploaded again.
  const localManifest = await readManifest(dataDir);
  const note = async (rel: string, abs: string, sha: string) => {
    const st = await fs.stat(abs).catch(() => null);
    if (st) localManifest[rel] = { size: st.size, mtimeMs: st.mtimeMs, sha256: sha, at: manifest[rel]?.at ?? new Date().toISOString() };
  };
  for (const [rel, m] of Object.entries(manifest)) {
    if (m.gone || m.purge) continue;
    const abs = path.resolve(root, rel);
    if (!safeRel(rel) || !abs.startsWith(root + path.sep)) {
      out.failed++;
      continue;
    }
    const local = await fs.readFile(abs).catch(() => null);
    if (local && sha256(local) === m.sha256) {
      out.kept++;
      await note(rel, abs, m.sha256);
      continue;
    }
    try {
      const bytes = await getObject(`files/${rel}`);
      if (!bytes || sha256(bytes) !== m.sha256) throw new Error("missing or changed");
      await fs.mkdir(path.dirname(abs), { recursive: true, mode: 0o700 });
      await fs.writeFile(`${abs}.restore.tmp`, bytes, { mode: 0o600 });
      await fs.rename(`${abs}.restore.tmp`, abs);
      await note(rel, abs, m.sha256);
      out.restored++;
    } catch {
      out.failed++;
    }
  }
  const mf = path.join(dataDir, "backups", FILES_MANIFEST);
  await fs.mkdir(path.dirname(mf), { recursive: true });
  await fs.writeFile(`${mf}.tmp`, JSON.stringify(localManifest), { mode: 0o600 });
  await fs.rename(`${mf}.tmp`, mf);
  console.error(`FILES RESTORED from the bucket: ${out.restored} put back, ${out.kept} already there, ${out.failed} could not be.`);
  return out;
}
