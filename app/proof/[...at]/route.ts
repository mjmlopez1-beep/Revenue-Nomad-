import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { publicOrigin } from "@/lib/mcp/http";
import { casePagesOn, proofLeadsOn } from "@/lib/proof/flag";
import { settleLead, takeLead } from "@/lib/proof/leads";
import { bodyUpTo } from "@/lib/visitors/body";
import { PARTS, type Part } from "@/lib/proof/address";
import { CHECK, HOSTED, edgeAddress, proofHost } from "@/lib/proof/host";
import { REPORTS } from "@/lib/proof/types";
import { esc, wholePage } from "@/lib/proof/html";
import { REPORT_WORDS, formAgain, pageAt, partAt, report } from "@/lib/proof/store";
import { clientAddress, limited } from "@/lib/rateLimit";
import { loadState } from "@/lib/table";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * The public pages (lib/proof, RN_CASE_PAGES), signed out:
 *
 *   /proof/<member>                         the Proof page
 *   /proof/<member>/<case>                  one case study
 *   either, + /photo, /picture, /pdf        what the page loads
 *   either, + /report                       "Report this page": GET asks why, POST { why } keeps the reason and the day
 *   either, + /talk                         POST the form behind "Talk to Vera": back to the page at #sent, or the form again with what is wrong
 *
 * On a member's own address the same without /proof/<member> (lib/proof/host.ts, domains.ts; middleware.ts sends it here), and Merlin's
 * address then leads there.
 *
 * Nothing is kept by a browser or in between, so Unpublish works at the next look. Off, unknown and unpublished all read the same.
 */
const HEAD = { "cache-control": "no-store", "x-content-type-options": "nosniff" };
const html = (body: string, status = 200) => new NextResponse(body, { status, headers: { ...HEAD, "content-type": "text/html; charset=utf-8" } });
/** One short sentence on a plain page. */
const plain = (title: string, inner = "") =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title><style>@font-face{font-family:S;src:url(/fonts/proof/schibsted.woff2) format("woff2");font-weight:400 900}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#F6F8F7;color:#10261f;font:500 19px/1.4 S,system-ui,sans-serif}main{width:min(440px,100% - 40px);padding:40px 0}h1{font-size:34px;line-height:1.08;letter-spacing:-.035em;margin:0 0 24px}label{display:flex;gap:12px;align-items:center;background:#fff;border:1.5px solid #CBD5D0;border-radius:12px;padding:16px 18px;margin-bottom:10px;cursor:pointer}label:has(:checked){border-color:#10261f}input{width:20px;height:20px;accent-color:#10261f;margin:0}button{font:650 19px/1 S,system-ui,sans-serif;background:#10261f;color:#fff;border:0;border-radius:12px;padding:19px 28px;width:100%;margin-top:10px;cursor:pointer}</style></head><body><main><h1>${esc(title)}</h1>${inner}</main></body></html>`;
const to = (location: string, status = 303) => new NextResponse(null, { status, headers: { ...HEAD, location } });
const GONE = () => html(plain("This page isn’t public."), 404);
const WAIT = (when: string) => html(plain(`Try again in ${when}.`), 429);

const DOES = ["report", "talk"] as const;
type End = Part | (typeof DOES)[number];
interface Asked {
  member: string;
  c: string | null;
  end: End | null;
  /** The member's own address it came in on. */
  host?: string;
  /** The page's own path there. */
  path: string;
}
const who = (req: NextRequest) => edgeAddress(req) ?? clientAddress(req);
async function read(req: NextRequest, ctx: { params: Promise<{ at: string[] }> }): Promise<Asked | string | null> {
  let at = casePagesOn() ? ((await ctx.params).at ?? []) : [];
  let host: string | undefined;
  if (at[0] === HOSTED || proofHost(req)) {
    if (at[0] !== HOSTED || proofHost(req) !== at[1]) return null;
    host = at[1];
    const D = await import("@/lib/proof/domains");
    const s = await loadState();
    if (at.length === 3 && at[2] === CHECK) return D.codesAt(s, host).map((c) => `merlin=${c}`).join(" ");
    const slug = D.slugAt(s, host);
    if (!slug) return null;
    at = [slug, ...at.slice(2)];
  }
  const last = at[at.length - 1];
  const end = at.length > 1 && ([...PARTS, ...DOES] as string[]).includes(last) ? (last as End) : null;
  const rest = end ? at.slice(0, -1) : at;
  if (rest.length !== 1 && rest.length !== 2) return null;
  return { member: rest[0], c: rest[1] ?? null, end, ...(host ? { host } : {}), path: host ? `/${rest[1] ?? ""}` : `/proof/${rest.join("/")}` };
}
const form = (note = "") => plain("Report this page", `<form method="post">${note ? `<p>${esc(note)}</p>` : ""}${REPORTS.map((r) => `<label><input type="radio" name="why" value="${r.k}" required>${esc(r.t)}</label>`).join("")}<button>Send</button></form>`);

export const GET = guarded(async (req: NextRequest, ctx: { params: Promise<{ at: string[] }> }) => {
  const w = await read(req, ctx);
  if (typeof w === "string") return html(plain(w));
  if (!w) return GONE();
  if (limited(`proof:${who(req)}`, 240, 60_000)) return WAIT("a minute");
  // The form's own address opened by hand (a page loaded again after a mistake): the page it is on.
  if (w.end === "talk") return to(w.path);
  if (w.end && w.end !== "report") {
    if (w.end !== "photo" && limited(`proof-draw:${who(req)}`, 30, 60_000)) return WAIT("a minute");
    const x = await partAt(w.member, w.c, w.end);
    if (!x) return GONE();
    return new NextResponse(new Uint8Array(x.bytes), { headers: { ...HEAD, "content-type": x.type, "content-length": String(x.bytes.length), ...(x.name ? { "content-disposition": `attachment; filename="${x.name}"` } : {}) } });
  }
  const p = await pageAt(w.member, w.c, { origin: publicOrigin(req), host: w.host });
  if (!p) return GONE();
  if (!p.page) return to(w.end ? `${p.url}/${w.end}` : p.url, 302);
  return html(w.end ? form() : wholePage(p.page, { url: p.url, picture: p.picture, index: true }));
});

/** The Talk form. A person is never refused for good: a limit says when to send it again and keeps what they typed. */
async function talk(req: NextRequest, w: Asked) {
  if (!proofLeadsOn()) return GONE();
  const text = await bodyUpTo(req, 8000);
  const q = new URLSearchParams(text ?? "");
  const x = { name: q.get("name"), email: q.get("email"), note: q.get("note"), web: q.get("web"), t: q.get("t") };
  const again = async (had: Parameters<typeof formAgain>[2], status: number) => {
    const p = await formAgain(w.member, w.c, had, { origin: publicOrigin(req), host: w.host });
    return p ? html(wholePage(p, { url: "", picture: "", index: false }), status) : GONE();
  };
  if (limited(`proof-talk:${who(req)}`, 8, 60 * 60_000)) return again({ name: x.name ?? "", email: x.email ?? "", note: x.note ?? "", bad: "Try again in an hour." }, 429);
  const r = await takeLead(w.member, w.c, x);
  if (r.is === "gone") return GONE();
  if (r.is === "again") return again(r.had, 400);
  // The lead is on the disk. Its company and its deal are worked out after the reader is thanked.
  if (r.lead && r.member) void settleLead(r.member, r.lead).catch((e) => console.error("A lead waits for its company:", e instanceof Error ? e.name : "unknown"));
  return to(`${w.path}#sent`);
}

export const POST = guarded(async (req: NextRequest, ctx: { params: Promise<{ at: string[] }> }) => {
  const w = await read(req, ctx);
  if (typeof w === "string") return GONE();
  if (w?.end === "talk") return talk(req, w);
  if (!w || w.end !== "report") return GONE();
  if (limited(`proof-report:${who(req)}`, 6, 60 * 60_000)) return WAIT("an hour");
  const why = Number(req.headers.get("content-length") ?? 0) > 2000 ? null : new URLSearchParams((await req.text()).slice(0, 2000)).get("why");
  if (!REPORTS.some((r) => r.k === why)) return html(form(REPORT_WORDS.pick), 400);
  return (await report(w.member, w.c, why)) ? html(plain(REPORT_WORDS.thanks)) : GONE();
});
