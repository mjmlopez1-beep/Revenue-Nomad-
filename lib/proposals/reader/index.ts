/** Any proposal a member uploads, into its sections. What it is comes from the file itself, not its name. */
import { readDocx, readPptx } from "./office";
import { readPdf, Locked, NoText } from "./pdf";
import { readPlain } from "./plain";
import { sectionsOf, type Section } from "./sections";
import type { DocLook } from "./doc";

export { Locked, NoText };
export type { Section };
export const READ_MAX_BYTES = 25 * 1024 * 1024;
export const READ_TYPES = [".docx", ".pdf", ".pptx", ".md", ".txt"] as const;
export class NotRead extends Error {}

export interface ReadDoc {
  title: string;
  sections: Section[];
  look: DocLook;
  pages: number;
}

export async function readDoc(fileName: string, buf: Buffer): Promise<ReadDoc> {
  if (!buf.length) throw new NotRead("That file is empty. Pick another one.");
  if (buf.length > READ_MAX_BYTES) throw new NotRead("That file is over 25 MB. Save a smaller copy and try again.");
  const head = buf.subarray(0, 8);
  const doc = head.subarray(0, 5).toString("latin1") === "%PDF-" || buf.subarray(0, 1024).includes("%PDF-")
    ? await readPdf(buf)
    : head.readUInt32LE(0) === 0x04034b50
      ? buf.includes("ppt/slides/")
        ? readPptx(buf)
        : readDocx(buf)
      : head.readUInt32BE(0) === 0xd0cf11e0
        ? null
        : /\.(?:md|txt|markdown)$/i.test(fileName) || !buf.subarray(0, 4096).includes(0)
          ? readPlain(buf.toString("utf8"))
          : null;
  if (!doc) throw new NotRead(/\.(?:doc|ppt)$/i.test(fileName) ? "That is an older Office file. Save it as a PDF and try again." : "Upload a PDF, Word document or PowerPoint.");
  const { title, sections } = sectionsOf(doc);
  return { title, sections, look: doc.look, pages: doc.pages };
}
