import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { aside } from "@/lib/apart/files";
import { bodyOf } from "@/lib/apart/room";
import { driveFor } from "@/lib/gdrive/who";
import { limited } from "@/lib/rateLimit";
import { AS_MEMBER_SAY, isAdmin, isOwner, loadState, memberForToken } from "@/lib/table";
import { moneySowOn } from "@/lib/moneySow/flag";
import type { SowFile } from "@/lib/moneySow/open";
import { readSow, sowPage, type SowAnswer } from "@/lib/moneySow/read";
import { noteRole } from "@/lib/moneySow/store";
import { AGREE, notUsed, REFUSED, type Refusal } from "@/lib/moneySow/words";
import { READ_MAX_BYTES } from "@/lib/proposals/reader";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const COOKIE = "rn_table";
const NO_STORE = { "cache-control": "no-store" };
const STATUS: Partial<Record<Refusal, number>> = { signin: 401, off: 404, big: 413, upload: 413, agree: 428, wait: 429, busy: 503 };
/** Files one member can send in ten minutes: a first pick of ten, each sent again after "Yes, read them", and two more picks. */
const FILES_PER_10_MIN = 40;
/** The form around the file. */
const FORM_BYTES = 64 * 1024;

/**
 * A member's SOWs, read into drafts they check in Money (lib/moneySow, RN_MONEY_SOW=1 on top of RN_MONEY=1; off: 404).
 *
 * GET   what the upload screen and "Which one has your SOWs?" need: SowPage (readings left, drafts waiting, what to say to
 *       Claude or ChatGPT). The member's own cookie only. Asked every few seconds, so it reads what is in memory.
 * POST  one file, multipart: `file`, and `agree=1` ("Yes, read them") or `way=rules` ("No, read without it", this time).
 *       { ok: true, id, name, note? }: a draft waits in Money. { ok: false, code, say, title, line, short, type?, agree? }: why
 *       not, in the member's words (NotUsed in lib/moneySow/words.ts).
 *       code "agree": the one question to ask first, and nothing has left Merlin. Money's page sends x-rn-answer: soft, so an
 *       expected "no" is a 200 with the same body.
 *
 * The file lives in this request's memory alone: never on the disk, in the state or in a log.
 */
export const GET = guarded(async (req: NextRequest) => {
  if (!moneySowOn()) return NextResponse.json({ error: "Not found." }, { status: 404, headers: NO_STORE });
  const page = await sowPage(req.cookies.get(COOKIE)?.value ?? null);
  return page ? NextResponse.json(page, { headers: NO_STORE }) : NextResponse.json({ error: REFUSED.signin }, { status: 401, headers: NO_STORE });
});

export const POST = guarded(async (req: NextRequest) => {
  if (!moneySowOn()) return NextResponse.json({ error: "Not found." }, { status: 404, headers: NO_STORE });
  const answer = (a: SowAnswer) => NextResponse.json(a, { status: a.ok || req.headers.get("x-rn-answer") === "soft" ? 200 : (STATUS[a.code] ?? 400), headers: NO_STORE });
  const no = (code: Refusal, name?: string) => answer({ ok: false, ...notUsed(code, name), ...(code === "agree" ? { agree: AGREE } : {}) });
  const token = req.cookies.get(COOKIE)?.value ?? null;
  const me = await memberForToken(token);
  if (!me) return no("signin");
  // "See what members see": an admin's own Money shows to them there, and nothing changes from it (app/api/money/route.ts).
  if (req.cookies.get("rn_as_member")?.value === "1" && isAdmin(me)) return NextResponse.json({ error: AS_MEMBER_SAY, ok: false, ...notUsed("off", null, AS_MEMBER_SAY), title: AS_MEMBER_SAY, short: AS_MEMBER_SAY }, { status: 403, headers: NO_STORE });
  if (limited(`sow:${me.id}`, FILES_PER_10_MIN, 10 * 60_000)) return no("wait");
  if (!/^multipart\/form-data;/i.test(req.headers.get("content-type") ?? "")) return no("empty");
  // Room first: a file that finds none is not read in at all.
  const got = await bodyOf(req, me.id, READ_MAX_BYTES + FORM_BYTES);
  if (typeof got === "string") return no(got === "gone" ? "upload" : got);
  try {
    const { file, ...how } = await formOf(got.body, req);
    got.body = NOTHING;
    if (!file) return no("empty");
    if (file.buf.length > READ_MAX_BYTES) return no("big", file.name);
    // Set-up fills in the member's role there too (RN_GDRIVE): the file is read for it here, before it is let go.
    const role = driveFor(await loadState(), me.id, isOwner(me), Date.now()) ? await aside("roleOf", [file.name, file.buf], { late: () => new Error("late"), who: me.id }).catch(() => null) : null;
    const said = await readSow(token, file, { ...how, opened: got.done });
    if (role && said.ok) await noteRole(me.id, said.id, role);
    return answer(said);
  } finally {
    got.done();
  }
});

const NOTHING = Buffer.alloc(0);
/** The one file of the form and how it may be read. The form itself goes from memory here. */
async function formOf(body: Buffer, req: NextRequest): Promise<{ file?: SowFile; agree?: boolean; rules?: boolean }> {
  const form = await new Response(new Uint8Array(body.buffer as ArrayBuffer, body.byteOffset, body.length), { headers: { "content-type": req.headers.get("content-type")! } }).formData().catch(() => null);
  const file = form?.get("file");
  if (!form || !(file instanceof File)) return {};
  return { file: { name: file.name, buf: Buffer.from(await file.arrayBuffer()) }, agree: form.get("agree") === "1", rules: form.get("way") === "rules" };
}
