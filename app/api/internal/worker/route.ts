/**
 * Between Merlin's two processes (RN_WORKER=1, scripts/start.mjs), over loopback, never for anyone else.
 *
 * POST with header x-merlin-worker: <RN_WORKER_SECRET>  (a random key start.mjs makes at each start and gives only to
 * the two processes; without it, or with the worker off, every request answers 404)
 *   { kind: "op", id, name, args }   to the web process: one change the worker made, run here (lib/worker/ops.ts) and
 *                                    answered once it is on the disk: { ok, r, a } or { ok: false, error }.
 *   { kind: "cmd", cmd, ... }        to the worker: start a job now (lib/worker/beat.ts workerCommand).
 */
import { timingSafeEqual } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { WORKER_HEADER } from "@/lib/worker/remote";
import { inWorker, workerOn } from "@/lib/worker/role";
import { bodyOf } from "@/lib/ownKeys";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const noStore = { "cache-control": "no-store" };
const notFound = () => NextResponse.json({ error: "Not found." }, { status: 404, headers: noStore });

function fromSibling(req: NextRequest): boolean {
  const want = process.env.RN_WORKER_SECRET ?? "";
  const got = req.headers.get(WORKER_HEADER) ?? "";
  if (want.length < 16 || !got) return false;
  const a = Buffer.from(got);
  const b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const POST = guarded(async (req: NextRequest) => {
  if (!workerOn() || !fromSibling(req)) return notFound();
  const body = (await bodyOf(req).catch(() => null)) as { kind?: unknown; id?: unknown; name?: unknown; args?: unknown; cmd?: unknown; job?: unknown; opts?: unknown } | null;
  if (!body) return NextResponse.json({ ok: false, error: "bad request" }, { status: 400, headers: noStore });
  if (inWorker()) {
    if (body.kind !== "cmd") return notFound();
    const { workerCommand } = await import("@/lib/worker/beat");
    return NextResponse.json(await workerCommand(body), { headers: noStore });
  }
  if (body.kind !== "op") return notFound();
  const { applyOp, isOp } = await import("@/lib/worker/ops");
  if (typeof body.id !== "string" || !body.id || !isOp(body.name) || !Array.isArray(body.args)) return NextResponse.json({ ok: false, error: "unknown call" }, { headers: noStore });
  try {
    return NextResponse.json(await applyOp(body.id, body.name, body.args), { headers: noStore });
  } catch (e) {
    // The change is in memory but not yet on the disk (a write failed): the worker sends it again.
    console.error(`worker call ${body.name} not on the disk yet`, e instanceof Error ? e.message : "error");
    return NextResponse.json({ ok: false, error: "not saved yet" }, { status: 503, headers: noStore });
  }
});
