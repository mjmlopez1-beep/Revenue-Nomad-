/**
 * An SOW's words and what Merlin's rules make of them, in the process a member's file is read in (lib/apart). All of it is pure:
 * nothing here knows the member, the state or a setting. read.ts asks for it, and stops it when it takes too long.
 */
import { pdfjsNode } from "../documents/pdfjsNode";
import { Locked, NoText, NotRead, READ_MAX_BYTES, readLines } from "../proposals/reader";
import { LINES_MOST } from "../proposals/reader/doc";
import { PDF_PAGES } from "../proposals/reader/pdfPages";
import { build, type Built } from "./build";
import { check, refusedOf, type Reading } from "./check";
import { siteIn, type Own } from "./names";
import { fileText, pieces, SOW_LETTERS_MAX, SOW_PAGES_MAX, type FileText } from "./text";
import { REFUSED, type Refusal } from "./words";

export interface SowFile {
  name: string;
  buf: Buffer;
}
/** A file that can't be used, and the sentence the member reads. */
export class No extends Error {
  constructor(
    public code: Refusal,
    public say: string = REFUSED[code],
  ) {
    super(code);
  }
}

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
export async function wordsOf(file: SowFile): Promise<FileText> {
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
  // A run of brackets is read as spaces, and the rules look at each one from every other.
  for (const l of [...doc.lines, ...doc.edges]) l.text = l.text.replace(/[\s[\]]{40,}/g, (m) => m.slice(0, 40));
  const f = fileText(doc);
  if (f.text.length > SOW_LETTERS_MAX) throw new No("long");
  // A scan with a stamp on each page ("Envelope ID 1234") has a few words, and none of them are the SOW.
  if (f.text.length < Math.min(doc.pages, 10) * 120 && !/\d{3}/.test(f.text.replace(/\b[\dA-F-]{12,}\b/gi, ""))) throw new No("picture");
  return f;
}


/* ---------- what the rules make of them ---------- */

type Draft = Extract<Built, { ok: true }>["draft"];
/** The rules' own answer. `site`: the client's website, when the file has it. */
export interface Ruled {
  draft: Draft;
  site?: string;
}
const ruled = (f: FileText, draft: Draft): Ruled => {
  const site = draft.name ? siteIn(f.text, draft.name) : undefined;
  return { draft, ...(site ? { site } : {}) };
};
export interface RuleBy {
  own: Own;
  today: string;
}
export type First = { no: { code: Refusal; say: string } } | ({ no?: undefined; f: FileText } & Ruled);

/** The file's words, and the rules alone. */
export async function firstRead(file: SowFile, { own, today }: RuleBy): Promise<First> {
  try {
    const f = await wordsOf({ name: file.name, buf: Buffer.from(file.buf.buffer, file.buf.byteOffset, file.buf.byteLength) });
    const b = build({ f, own, today, fileName: file.name });
    if (!b.ok) throw new No(b.code);
    return { f, ...ruled(f, b.draft) };
  } catch (e) {
    if (e instanceof No) return { no: { code: e.code, say: e.say } };
    throw e;
  }
}
/** The same words with what the reading said of them, each value looked up in the file. `refused`: how many were not there. */
export function secondRead(f: FileText, fileName: string, { own, today }: RuleBy, reading: Reading): { refused: number } & Partial<Ruled> {
  const claims = check(f, reading, today);
  const b = build({ f, own, today, claims, fileName });
  return { refused: refusedOf(reading, claims), ...(b.ok ? ruled(f, b.draft) : {}) };
}
