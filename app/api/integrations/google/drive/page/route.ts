/**
 * GET /api/integrations/google/drive/page?k=...: the page Google's own file picker opens on (lib/gdrive pickPage). It holds a key
 * that opens only the files a member picks for Merlin, for an hour at most, and it is the only page that may load Google's
 * script (PICKER_CSP in next.config.ts). No script stands in the page: its settings are on <main>, read by ./script.
 */
import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { driveHere, pickPage } from "@/lib/gdrive";
import { PICK_PAGE } from "@/lib/gdrive/words";
import { publicOrigin } from "@/lib/mcp/http";
import { ownerPage } from "@/lib/ownerFirst";

export const dynamic = "force-dynamic";
const noStore = { "cache-control": "no-store" };
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
const data = (v: Record<string, string | number>) => Object.entries(v).map(([k, x]) => ` data-${k}="${esc(String(x))}"`).join("");

export const GET = guarded((req: NextRequest) => ownerPage(req, () => get(req)));
async function get(req: NextRequest): Promise<NextResponse> {
  if (!(await driveHere(req.cookies.get("rn_table")?.value ?? null))) return NextResponse.json({ error: "Not found." }, { status: 404, headers: noStore });
  const k = req.nextUrl.searchParams.get("k");
  const p = await pickPage(req.cookies.get("rn_table")?.value ?? null, k);
  if (!p) return NextResponse.redirect(`${publicOrigin(req)}/`, { status: 303, headers: noStore });
  if (!p.open) return NextResponse.redirect(`${publicOrigin(req)}${p.back}#rn-drive=failed`, { status: 303, headers: noStore });
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><meta name="referrer" content="origin"><title>${esc(PICK_PAGE.title)}</title><style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f6f8f7;color:#10201b;font:500 16px/1.4 system-ui,sans-serif}main{display:grid;justify-items:center;gap:18px;padding:24px;text-align:center}h1{margin:0;font-size:20px}img{width:44px}
nav{display:flex;gap:10px}[hidden]{display:none!important}button,a{display:inline-flex;align-items:center;height:44px;padding:0 18px;border:1px solid #d6deda;border-radius:11px;background:#fff;color:#10201b;font:700 14px system-ui,sans-serif;text-decoration:none;cursor:pointer}button{background:#c9f24b;border-color:#c9f24b}
</style></head><body><main id="d"${data({ ...p.open, k: k!, back: p.back, title: PICK_PAGE.picker, failed: PICK_PAGE.failed, opening: PICK_PAGE.opening })}><img src="/brands/google-drive.svg" alt="Google Drive"><h1 id="say" role="status">${esc(PICK_PAGE.opening)}</h1><nav id="no" hidden><button id="again" type="button">${esc(PICK_PAGE.again)}</button><a href="${esc(p.back)}">${esc(PICK_PAGE.back)}</a></nav></main>
<script src="/api/integrations/google/drive/script" defer></script></body></html>`;
  return new NextResponse(html, { headers: { ...noStore, "content-type": "text/html; charset=utf-8" } });
}
