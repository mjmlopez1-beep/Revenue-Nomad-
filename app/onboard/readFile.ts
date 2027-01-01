"use client";

/**
 * The one file "Set it up for me" takes, read on the member's device (AutoSetup.tsx): a profile PDF
 * or resume (its text, with pdf.js, then the roles in it by rules: audit.ts rolesFromText), or a
 * past-seats file (the positions file of their data export, or the export's .zip: the reader the
 * app already has, lib/linkedin/read.ts, which opens only the files it reads). The file never
 * leaves the device. Its text does only when the member agrees to Merlin reading it.
 */
import { parsePositions, readExport } from "@/lib/linkedin/read";
import { cleanRoles, rolesFromText, type RoleRow } from "./audit";

export interface PickedRead {
  kind: "pdf" | "seats" | "text";
  roles: RoleRow[];
  /** The text of a PDF or a text file, for Merlin when the member agrees. Never kept. */
  text: string | null;
  problem: string | null;
}

/** The most pages and bytes read. */
const MAX_PAGES = 12;
const MAX_BYTES = 12 * 1024 * 1024;
export const FILE_ACCEPT = ".pdf,.csv,.zip,.txt,application/pdf,text/csv,application/zip,text/plain";

let lib: Promise<typeof import("pdfjs-dist")> | null = null;
function pdfjs() {
  return (lib ??= import("pdfjs-dist").then(
    (m) => {
      if (!m.GlobalWorkerOptions.workerPort) m.GlobalWorkerOptions.workerPort = new Worker(new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url), { type: "module" });
      return m;
    },
    // Not fetched (a dropped connection): the next one asks again.
    (e) => {
      lib = null;
      throw e;
    },
  ));
}

/** A PDF's text, line by line as it sits on the page. */
async function pdfText(file: File): Promise<string> {
  const m = await pdfjs();
  const task = m.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const doc = await task.promise;
  const lines: string[] = [];
  try {
    for (let n = 1; n <= Math.min(doc.numPages, MAX_PAGES); n++) {
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      const rows = new Map<number, { x: number; s: string }[]>();
      for (const it of content.items as { str?: string; transform?: number[] }[]) {
        if (!it.str || !it.transform) continue;
        const y = Math.round(it.transform[5] / 3) * 3;
        (rows.get(y) ?? rows.set(y, []).get(y)!).push({ x: it.transform[4], s: it.str });
      }
      for (const y of [...rows.keys()].sort((a, b) => b - a))
        lines.push(
          rows
            .get(y)!
            .sort((a, b) => a.x - b.x)
            .map((p) => p.s)
            .join(" ")
            .replace(/\s+/g, " ")
            .trim(),
        );
    }
  } finally {
    void task.destroy();
  }
  return lines.filter(Boolean).join("\n");
}

export async function readPicked(file: File): Promise<PickedRead> {
  const name = file.name.toLowerCase();
  if (file.size > MAX_BYTES && !name.endsWith(".zip")) return { kind: "text", roles: [], text: null, problem: "That file is too large to read here. Pick your resume or profile as a PDF." };
  try {
    if (name.endsWith(".pdf") || file.type === "application/pdf") {
      const text = await pdfText(file);
      if (text.length < 40) return { kind: "pdf", roles: [], text: null, problem: "There is no text in that PDF to read. A scanned page has none: pick the file your resume was exported from." };
      return { kind: "pdf", roles: rolesFromText(text), text, problem: null };
    }
    if (name.endsWith(".zip") || name.endsWith(".csv")) {
      const r = await readExport([file]);
      let rows = r.payload(["seats"]).positions ?? [];
      // A positions file saved under another name: read by its columns (company name, title, started on).
      if (!rows.length && name.endsWith(".csv")) rows = parsePositions((await file.text()).slice(0, 2_000_000));
      const roles = cleanRoles(rows.map((p) => ({ company: p.c, title: p.t, start: p.s, end: p.e })));
      return { kind: "seats", roles, text: null, problem: roles.length ? null : r.problems[0] ?? "Merlin found no roles in that file. Pick the positions file from your data export, or your resume as a PDF." };
    }
    const text = (await file.text()).slice(0, 200_000);
    return { kind: "text", roles: rolesFromText(text), text, problem: null };
  } catch {
    return { kind: "text", roles: [], text: null, problem: "That file couldn't be read. Pick a PDF, or skip the file: Merlin starts from what it has on file." };
  }
}
