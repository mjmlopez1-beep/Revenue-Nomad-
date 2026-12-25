/** Templates from a proposal that won: the member's app talking to /api/proposals3. */
import type { TemplateCheck } from "@/lib/proposals/p3/fromFile";
import type { Res } from "../api";

/** What the reader opens (lib/proposals/reader). The types beside the endings are for phones, which pick by type. */
export const TPL_ACCEPT = ".pdf,.docx,.pptx,.md,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation,text/plain,text/markdown";
/** The member's proposal, read into what Merlin would keep. `client` answers "Who was this for?": a name, or "" for none of the names shown. */
export async function readFile(file: Blob, name: string, client?: string): Promise<Res<TemplateCheck>> {
  try {
    const r = await fetch(`/api/proposals3?op=template&name=${encodeURIComponent(name)}${client === undefined ? "" : `&client=${encodeURIComponent(client)}`}`, { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: file });
    const j = await r.json().catch(() => ({}));
    return r.ok ? j : { ...j, error: j.error || "Merlin couldn't read that file. Try the Word file.", status: r.status };
  } catch {
    return { error: "Merlin couldn't be reached. Check your connection and try again." } as Res<TemplateCheck>;
  }
}
