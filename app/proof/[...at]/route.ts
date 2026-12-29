import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { publicOrigin } from "@/lib/mcp/http";
import { casePagesOn } from "@/lib/proof/flag";
import { PARTS, type Part } from "@/lib/proof/address";
import { REPORTS } from "@/lib/proof/types";
import { esc, wholePage } from "@/lib/proof/html";
import { REPORT_WORDS, pageAt, partAt, report } from "@/lib/proof/store";
import { clientIp, limited } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * The public pages (lib/proof, RN_CASE_PAGES), signed out:
 *
 *   /proof/<member>                         the Proof page
 *   /proof/<member>/<case>                  one case study
 *   either, + /photo, /picture, /pdf        what the page loads
 *   either, + /report                       "Report this page": GET asks why, POST { why } keeps the reason and the day
 *
 * Nothing is kept by a browser or in between, so Unpublish works at the next look. Off, unknown and unpublished all read the same.
 */
const HEAD = { "cache-control": "no-store", "x-content-type-options": "nosniff" };
const html = (body: string, status = 200) => new NextResponse(body, { status, headers: { ...HEAD, "content-type": "text/html; charset=utf-8" } });
/** One short sentence on a plain page. */
const plain = (title: string, inner = "") =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title><style>@font-face{font-family:S;src:url(/fonts/proof/schibsted.woff2) format("woff2");font-weight:400 900}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#F6F8F7;color:#10261f;font:500 19px/1.4 S,system-ui,sans-serif}main{width:min(440px,100% - 40px);padding:40px 0}h1{font-size:34px;line-height:1.08;letter-spacing:-.035em;margin:0 0 24px}label{display:flex;gap:12px;align-items:center;background:#fff;border:1.5px solid #CBD5D0;border-radius:12px;padding:16px 18px;margin-bottom:10px;cursor:pointer}label:has(:checked){border-color:#10261f}input{width:20px;height:20px;accent-color:#10261f;margin:0}button{font:650 19px/1 S,system-ui,sans-serif;background:#10261f;color:#fff;border:0;border-radius:12px;padding:19px 28px;width:100%;margin-top:10px;cursor:pointer}</style></head><body><main><h1>${esc(title)}</h1>${inner}</main></body></html>`;
const GONE = () => html(plain("This page isn’t public."), 404);
const WAIT = (when: string) => html(plain(`Try again in ${when}.`), 429);

const DOES = ["report"] as const;
type End = Part | (typeof DOES)[number];
function read(at: string[]): { member: string; c: string | null; end: End | null } | null {
  const last = at[at.length - 1];
  const end = at.length > 1 && ([...PARTS, ...DOES] as string[]).includes(last) ? (last as End) : null;
  const rest = end ? at.slice(0, -1) : at;
  return rest.length === 1 || rest.length === 2 ? { member: rest[0], c: rest[1] ?? null, end } : null;
}
const form = (note = "") => plain("Report this page", `<form method="post">${note ? `<p>${esc(note)}</p>` : ""}${REPORTS.map((r) => `<label><input type="radio" name="why" value="${r.k}" required>${esc(r.t)}</label>`).join("")}<button>Send</button></form>`);

export const GET = guarded(async (req: NextRequest, ctx: { params: Promise<{ at: string[] }> }) => {
  const w = casePagesOn() ? read((await ctx.params).at ?? []) : null;
  if (!w) return GONE();
  if (limited(`proof:${clientIp(req)}`, 240, 60_000)) return WAIT("a minute");
  if (w.end && w.end !== "report") {
    if (w.end !== "photo" && limited(`proof-draw:${clientIp(req)}`, 30, 60_000)) return WAIT("a minute");
    const x = await partAt(w.member, w.c, w.end);
    if (!x) return GONE();
    return new NextResponse(new Uint8Array(x.bytes), { headers: { ...HEAD, "content-type": x.type, "content-length": String(x.bytes.length), ...(x.name ? { "content-disposition": `attachment; filename="${x.name}"` } : {}) } });
  }
  const p = await pageAt(w.member, w.c, { origin: publicOrigin(req) });
  if (!p) return GONE();
  return html(w.end ? form() : wholePage(p.page, { url: p.url, picture: p.picture, index: true }));
});

export const POST = guarded(async (req: NextRequest, ctx: { params: Promise<{ at: string[] }> }) => {
  const w = casePagesOn() ? read((await ctx.params).at ?? []) : null;
  if (!w || w.end !== "report") return GONE();
  if (limited(`proof-report:${clientIp(req)}`, 6, 60 * 60_000)) return WAIT("an hour");
  const why = Number(req.headers.get("content-length") ?? 0) > 2000 ? null : new URLSearchParams((await req.text()).slice(0, 2000)).get("why");
  if (!REPORTS.some((r) => r.k === why)) return html(form(REPORT_WORDS.pick), 400);
  return (await report(w.member, w.c, why)) ? html(plain(REPORT_WORDS.thanks)) : GONE();
});
