/** Any proposal a member uploads, into its lines and then its sections. What it is comes from the file itself, not its name. */
import { fitted, Locked, NoText, NotRead, timed, type Doc, type DocLine, type DocLook } from "./doc";
import { readPdf } from "./pdf";
import { readPlain } from "./plain";
import { sectionsOf, type Flow, type Section } from "./sections";
import { readPptx } from "./slides";
import { readDocx } from "./word";
import { zipOf } from "./zip";

export { Locked, NoText, NotRead };
export type { Doc, DocLine, Section };
export const READ_MAX_BYTES = 25 * 1024 * 1024;
export const READ_TYPES = [".docx", ".pdf", ".pptx", ".md", ".txt"] as const;

export interface ReadDoc {
  title: string;
  sections: Section[];
  look: DocLook;
  pages: number;
  pagesKnown: boolean;
  /** Headers and footers: who the file is from and to is often there. */
  edges: string[];
  /** The file's own name, without its ending: many are named after the client. */
  file: string;
  /** Parts its maker marked as their own ("Internal notes, remove before sending"). Their words are not here. */
  internal: string[];
  /** What the sections were cut from. */
  flow: Flow;
}

const PICTURE = "That is a picture. Try the PDF or Word file.";
/** What a file that is none of ours is, so the member knows what to do next. */
function whatItIs(fileName: string, buf: Buffer): string {
  const ext = fileName.toLowerCase().match(/\.([a-z\d]{1,8})$/)?.[1] ?? "";
  const head = buf.subarray(0, 12).toString("latin1");
  if (/^(?:doc|dot|ppt|pps)$/.test(ext) || head.startsWith("\xd0\xcf\x11\xe0")) return "That is an older Office file. Save it as a PDF and try again.";
  if (/^(?:pages|key|numbers)$/.test(ext)) return "That is an Apple file. Export it as a PDF or Word file and try again.";
  if (/^(?:gdoc|gslides)$/.test(ext)) return "That is a link to a Google file. Download it as a PDF or Word file and try again.";
  if (/^(?:xlsx?|csv|ods)$/.test(ext)) return "That is a spreadsheet. Try the PDF or Word file.";
  if (/^(?:png|jpe?g|gif|heic|webp|tiff?|bmp)$/.test(ext) || /^(?:\x89PNG|\xff\xd8\xff|GIF8|RIFF)/.test(head)) return PICTURE;
  return "Upload a PDF, Word document or PowerPoint.";
}

/** Every line of a file with its page, before it is cut into sections. Throws NotRead, NoText or Locked, each with a sentence a member can act on. */
export async function readLines(fileName: string, buf: Buffer): Promise<Doc> {
  const doc = await linesOf(fileName, buf);
  return { ...doc, lines: fitted(doc.lines), edges: fitted(doc.edges) };
}
async function linesOf(fileName: string, buf: Buffer): Promise<Doc> {
  if (!buf.length) throw new NotRead("That file is empty. Pick another one.");
  if (buf.length > READ_MAX_BYTES) throw new NotRead("That file is over 25 MB. Save a smaller copy and try again.");
  if (buf.subarray(0, 1024).includes("%PDF-")) return readPdf(buf);
  if (buf.length > 4 && buf.readUInt32LE(0) === 0x04034b50) {
    const zip = zipOf(buf);
    if (zip.names.includes("word/document.xml")) return readDocx(zip);
    if (zip.names.some((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))) return readPptx(zip);
    throw new NotRead(whatItIs(fileName, buf));
  }
  if (/\.(?:gdoc|gslides|csv)$/i.test(fileName)) throw new NotRead(whatItIs(fileName, buf));
  // Words saved as they are: no zero bytes, unless it says it is written two bytes a letter.
  const wide = buf[0] === 0xff && buf[1] === 0xfe;
  if (wide || !buf.subarray(0, 4096).includes(0)) return readPlain(wide ? buf.toString("utf16le") : buf.toString("utf8"));
  throw new NotRead(whatItIs(fileName, buf));
}

export async function readDoc(fileName: string, buf: Buffer): Promise<ReadDoc> {
  const doc = await readLines(fileName, buf);
  const { title, sections, internal, flow } = timed(() => sectionsOf(doc));
  return { title, sections, internal, flow, look: doc.look, pages: doc.pages, pagesKnown: doc.pagesKnown, edges: doc.edges.map((l) => l.text), file: fileName.replace(/^.*[\\/]/, "").replace(/\.[a-z\d]{1,8}$/i, "").slice(0, 160) };
}
