/**
 * One SOW, from the file a member picked to a draft on their own Money (POST /api/money/sow):
 *
 *   1. Its words come out here, on Merlin's own server (lib/proposals/reader). A picture, a password, an old Word file: said so.
 *   2. Merlin's rules read them. An invoice, or a file with no client and no pay, stops here: nothing is sent anywhere.
 *   3. Once the member said yes, and while readings are left, Anthropic reads the words too (reading.ts), and every value it
 *      gives has to stand in the file (check.ts). No yes, none left, no answer: the rules alone, and more of it is a question.
 *   4. The terms, their page and the few words they stand in are saved as a draft. The file and its text are let go: they are
 *      never in the state, on the disk or in a log.
 */
import { randomBytes } from "crypto";
import { NEW_CHAT } from "@/app/onboard/connectApps";
import { pdfjsNode } from "../documents/pdfjsNode";
import { localDay } from "../localDay";
import { appsConnected } from "../mcp/oauth";
import type { SowDraft, SowState } from "../moneyTypes";
import { DRAFT } from "../moneyWords";
import { aiConfigured } from "../proposals/aiConfig";
import { budgetOf, chargeIn, type SowRun } from "../proposals/aiUsage";
import { Locked, NoText, NotRead, READ_MAX_BYTES, readLines } from "../proposals/reader";
import { LINES_MOST } from "../proposals/reader/doc";
import { PDF_PAGES } from "../proposals/reader/pdfPages";
import { loadSeed, loadState, memberByToken, tableInternals as T, zoneOf } from "../table";
import { build, type Built } from "./build";
import { check, refusedOf } from "./check";
import { asksLeft, freshDrafts, SOW_DRAFTS_MAX } from "./draft";
import { siteIn } from "./names";
import { ownNames } from "./own";
import { readWithAnthropic, SOW_LETTERS_MAX, type SowReading } from "./reading";
import { SOW_READS_MAX, sowState } from "./reads";
import { addDraftsIn, agreeIn, giveBackIn, keyOf, takeRead } from "./store";
import { fileText, pieces, type FileText } from "./text";
import { AGREE, APP_SAY, notUsed, REFUSED, USED_UP, type NotUsed, type Refusal } from "./words";

/** The longest SOW read, in pages. Past it a file is refused, never cut: the terms could be on the page left out. */
export const SOW_PAGES_MAX = 60;

export interface SowFile {
  name: string;
  buf: Buffer;
}
export type SowAnswer = { ok: true; id: string; name: string | null; note?: string } | ({ ok: false; agree?: typeof AGREE } & NotUsed);

/** A file that can't be used, and the sentence the member reads. */
class No extends Error {
  constructor(
    public code: Refusal,
    public say: string = REFUSED[code],
  ) {
    super(code);
  }
}
const refused = (n: No, file?: string): SowAnswer => ({ ok: false, ...notUsed(n.code, file && fileName(file), n.say) });

/* ---------- its words ---------- */

const wide = (s: string) => Buffer.from(s, "utf16le");
const PICTURE = /^(?:\x89PNG|\xff\xd8\xff|GIF8|RIFF|II\*\0|MM\0\*|.{4}ftyphei)/s;
/** What stops a file before it is opened: nothing in it, too big, a password on a Word file, a Word file from before 2007. */
function turnedAway({ buf }: SowFile): Refusal | null {
  if (!buf.length) return "empty";
  if (buf.length > READ_MAX_BYTES) return "big";
  const head = buf.subarray(0, 512).toString("latin1");
  if (PICTURE.test(head)) return "picture";
  // A Word file with a password, and one from before 2007, open with the same four bytes.
  if (buf.length > 8 && buf.readUInt32BE(0) === 0xd0cf11e0) return buf.includes(wide("EncryptedPackage")) ? "locked" : buf.includes(wide("WordDocument")) ? "old" : null;
  if (/^\s*\{\\rtf/.test(head)) return "old";
  return /^\s*<(?:!doctype|html|\?xml)\b/i.test(head) ? "type" : null;
}
/** Files opened at the same moment on the whole server. Opening one is heavy work, so the others wait their turn. */
const AT_ONCE = 2;
let opened = 0;
const waiting: (() => void)[] = [];
async function inTurn<T>(open: () => Promise<T>): Promise<T> {
  if (opened >= AT_ONCE) await new Promise<void>((go) => waiting.push(go));
  else opened++;
  try {
    return await open();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else opened--;
  }
}
/** The pages of a long PDF, counted without reading them. */
async function pagesOf(buf: Buffer): Promise<number> {
  const task = (await pdfjsNode()).getDocument({ data: new Uint8Array(buf), verbosity: 0 });
  try {
    return (await task.promise).numPages;
  } catch {
    return PDF_PAGES;
  } finally {
    await task.destroy().catch(() => {});
  }
}
/** A file of plain text, with its longest lines cut: the reader takes it line by line. Any other file as it is. */
function cutLines(buf: Buffer): Buffer {
  const wide = buf[0] === 0xff && buf[1] === 0xfe;
  if (buf.subarray(0, 1024).includes("%PDF-") || (buf.length > 4 && buf.readUInt32LE(0) === 0x04034b50) || (!wide && buf.subarray(0, 4096).includes(0))) return buf;
  const text = buf.toString(wide ? "utf16le" : "utf8");
  if (text.length > SOW_LETTERS_MAX * 2) throw new No("long");
  return Buffer.from(text.split(/\r\n?|\n/).flatMap(pieces).join("\n"));
}
async function wordsOf(file: SowFile): Promise<FileText> {
  const no = turnedAway(file);
  if (no) throw new No(no);
  let doc;
  try {
    doc = await readLines(file.name, cutLines(file.buf));
  } catch (e) {
    if (e instanceof Locked) throw new No("locked");
    if (e instanceof NoText) throw new No("picture");
    // Its own sentence says what the file is ("an Apple file") or what went wrong, and what to do.
    if (e instanceof NotRead) throw /^Upload\b/.test(e.message) ? new No("type") : new No("broken", e.message);
    throw e;
  }
  if (doc.pages > SOW_PAGES_MAX || doc.lines.length >= LINES_MOST || (doc.pages >= PDF_PAGES && file.buf.subarray(0, 1024).includes("%PDF-") && (await pagesOf(file.buf)) > SOW_PAGES_MAX)) throw new No("long");
  const f = fileText(doc);
  if (f.text.length > SOW_LETTERS_MAX) throw new No("long");
  // A scan with a stamp on each page ("Envelope ID 1234") has a few words, and none of them are the SOW.
  if (f.text.length < Math.min(doc.pages, 10) * 120 && !/\d{3}/.test(f.text.replace(/\b[\dA-F-]{12,}\b/gi, ""))) throw new No("picture");
  return f;
}

/* ---------- the whole of it ---------- */

/** The file's own name as the member has it, for the check card. */
const fileName = (raw: string): string => raw.replace(/^.*[\\/]/, "").replace(/[\u0000-\u001f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, "").trim().slice(0, 160) || "SOW";

/** `agree`: they tapped "Yes, read them". `rules`: they tapped "No, read without it", this time. */
export async function readSow(token: string | null, file: SowFile, o: { agree?: boolean; rules?: boolean } = {}, nowMs = Date.now()): Promise<SowAnswer> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  if (!me) return refused(new No("signin"));
  let f: FileText;
  let rules: Built;
  const today = localDay(nowMs, zoneOf(s, me.id));
  const own = ownNames(s, me);
  try {
    f = await inTurn(() => wordsOf(file));
    rules = build({ f, own, today, fileName: file.name });
    if (!rules.ok) throw new No(rules.code);
  } catch (e) {
    if (e instanceof No) return refused(e, file.name);
    throw e;
  }
  // Asked once, and only for a file that can be read. Until the yes, nothing has left Merlin.
  const agreed = !!s.money?.[me.id]?.agreedAt;
  if (aiConfigured() && !agreed && !o.rules) {
    if (!o.agree) return { ...refused(new No("agree")), agree: AGREE } as SowAnswer;
    await T.mutate((d) => agreeIn(d, me.id, nowMs));
  }
  const may = aiConfigured() && !o.rules;
  const had = freshDrafts({ drafts: s.money?.[me.id]?.drafts }, nowMs);
  // The very same file is waiting to be checked already, read at least as well as it would be now.
  const same = had.find((d) => d.key?.slice(1) === keyOf("a", f.text).slice(1));
  if (same && (!may || same.key?.[0] === "a")) return { ok: true, id: same.id, name: same.name };
  if (!same && had.length >= SOW_DRAFTS_MAX) return refused(new No("full"));

  let built = rules;
  let got: SowReading | null = null;
  let back = false;
  let run: SowRun | undefined;
  let note: string | undefined;
  if (may && budgetOf(s, me.id, nowMs).open) {
    if (await takeRead(me.id, nowMs)) {
      got = await readWithAnthropic(f.text);
      back = !got;
      const claims = got && check(f, got.reading, today);
      const two = claims && build({ f, own, today, claims, fileName: file.name });
      if (two?.ok) built = two;
      // What this reading took, in numbers, for Health's cost line (admin): nothing of the file, the client or the member.
      if (got && claims && built.ok) run = { letters: f.text.length, secs: got.secs, stated: built.draft.rows.length, asked: asksLeft({ ...built.draft, at: new Date(nowMs).toISOString() }), refused: refusedOf(got.reading, claims) };
    } else if (sowState(await loadState(), me.id, nowMs).left === 0) note = USED_UP(SOW_READS_MAX, sowState(s, me.id, nowMs).resets);
  }
  const { draft: d } = built as Extract<Built, { ok: true }>;
  const site = d.name ? siteIn(f.text, d.name) : undefined;
  const draft: SowDraft = { id: `sd_${randomBytes(6).toString("hex")}`, at: new Date(nowMs).toISOString(), from: "sow", file: fileName(file.name), key: keyOf(got ? "a" : "r", f.text), ...(site ? { site } : {}), ...d };
  const kept = await T.mutate((x, sd) => {
    if (got) chargeIn(x, me.id, nowMs, { inTok: got.inTok, outTok: got.outTok, sow: run });
    if (back) giveBackIn(x, me.id, nowMs);
    // Signed out or closed while it was read: nothing is kept.
    if (memberByToken(sd, token, x)?.id !== me.id) return "signin" as const;
    return addDraftsIn(x, me.id, [draft], nowMs).length ? ("full" as const) : null;
  });
  if (kept) return refused(new No(kept));
  return { ok: true, id: draft.id, name: draft.name, ...(note ? { note } : {}) };
}

/* ---------- the upload screen ---------- */

export interface SowPage extends SowState {
  on: true;
  /** The one question before the first file, while it is still to be asked. */
  agree: typeof AGREE | null;
  /** Clients waiting to be checked, and the line that says so. */
  drafts: number;
  found: string | null;
  /** What to say to Claude or ChatGPT, where, and whether Merlin is connected there. */
  say: Record<"claude" | "chatgpt", { words: string; open: string; connected: boolean }>;
}
/** Asked every few seconds while the member is in Claude or ChatGPT, so it reads only what is in memory. Null: signed out. */
export async function sowPage(token: string | null, nowMs = Date.now()): Promise<SowPage | null> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  if (!me) return null;
  const n = freshDrafts({ drafts: s.money?.[me.id]?.drafts }, nowMs).length;
  const on = await appsConnected(me.id);
  const state = sowState(s, me.id, nowMs);
  return {
    on: true,
    ...state,
    agree: aiConfigured() && !state.agreed ? AGREE : null,
    drafts: n,
    found: n ? DRAFT.found(n) : null,
    say: { claude: { words: APP_SAY, open: NEW_CHAT.claude, connected: on.claude }, chatgpt: { words: APP_SAY, open: NEW_CHAT.chatgpt, connected: on.chatgpt } },
  };
}
