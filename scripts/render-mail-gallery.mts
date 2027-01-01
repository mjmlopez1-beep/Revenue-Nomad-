/**
 * Writes every email of scripts/mail-gallery.mts as an HTML file and list.json, for looking at:
 *   npx tsx scripts/render-mail-gallery.mts <folder>
 * Pictures load from the folder's own art copy, so nothing is fetched. Made-up data; sends nothing.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { mailGallery, previewOf } from "./mail-gallery.mts";

const dir = path.resolve(process.argv[2] ?? "mail-gallery");
mkdirSync(dir, { recursive: true });
const all = await mailGallery();
for (const m of all) writeFileSync(path.join(dir, `${m.key}.html`), m.mail.html);
writeFileSync(
  path.join(dir, "list.json"),
  JSON.stringify(
    all.map((m) => ({ ...m, mail: undefined, from: m.mail.fromName ?? "Merlin", subject: m.mail.subject, preview: previewOf(m.mail.html), kb: Math.round(Buffer.byteLength(m.mail.html) / 102.4) / 10 })),
    null,
    1,
  ),
);
console.log(`${all.length} emails in ${dir}`);
process.exit(0);
