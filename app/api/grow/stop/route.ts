import { NextResponse } from "next/server";
import { stopMail } from "@/lib/grow";

export const dynamic = "force-dynamic";

/**
 * "Don't email me again" in an invite or its reminder (/api/grow/stop?i=<invite id>). The address
 * goes on Merlin's never-email list as a one-way hash: no member can invite it again by email, and
 * nothing already waiting is sent. GET from the email's link answers with a plain page; POST is
 * the one-click unsubscribe mail apps send.
 */
async function stop(req: Request) {
  const id = new URL(req.url).searchParams.get("i") ?? "";
  return id ? stopMail(id.slice(0, 64)) : false;
}

const page = (ok: boolean) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Merlin</title>
<style>body{margin:0;font:18px/1.5 system-ui,sans-serif;background:#f6f3ec;color:#1d2a26;display:grid;place-items:center;min-height:100vh;padding:16px;box-sizing:border-box}main{max-width:460px;background:#fff;border-radius:16px;padding:28px}h1{font-size:26px;margin:0 0 8px}</style></head>
<body><main><h1>${ok ? "Done. Merlin won't email you again." : "This link has ended"}</h1><p>${ok ? "No member can invite you by email from now on." : "Nothing more was changed."}</p></main></body></html>`;

export async function GET(req: Request) {
  const ok = await stop(req);
  return new NextResponse(page(ok), { status: ok ? 200 : 404, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}

export async function POST(req: Request) {
  const ok = await stop(req);
  return NextResponse.json({ ok }, { status: ok ? 200 : 404 });
}
