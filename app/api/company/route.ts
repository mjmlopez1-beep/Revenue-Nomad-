/**
 * One company's record, as every page says it (lib/company/record.ts), for the signed-in member only.
 *
 * GET ?id=<public id>[&tz=<IANA time zone>]   { record }: its status, why now, the one way in and the one next step
 *
 * It holds only what the member can already see (lib/company/records.ts): a company locked for them comes back with no name,
 * no person and "Open the company". A company that isn't there for them: { record: null }.
 */
import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { companyRecords } from "@/lib/company/records";
import { limited } from "@/lib/rateLimit";
import { memberForToken } from "@/lib/table";

export const dynamic = "force-dynamic";
const COOKIE = "rn_table";
const noStore = { "cache-control": "no-store" };
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status, headers: noStore });

export const GET = guarded(async (req: NextRequest) => {
  // The app's own read: the connector has get_company.
  if (req.headers.get("authorization")) return fail("This is in the Merlin app only.", 403);
  const token = req.cookies.get(COOKIE)?.value ?? null;
  const me = await memberForToken(token);
  if (!me) return fail("You're signed out. Sign in again.", 401);
  if (limited(`company:${me.id}`, 240, 60_000)) return fail("That's a lot of reads in a minute. Give it a moment.", 429);
  const id = req.nextUrl.searchParams.get("id") ?? "";
  if (!/^[a-z]_[\w-]{1,40}$/i.test(id)) return fail("That company isn't there.");
  const tz = req.nextUrl.searchParams.get("tz");
  const record = (await companyRecords(token, [id], { tz: tz && tz.length < 60 ? tz : null })).get(id) ?? null;
  return NextResponse.json({ record }, { headers: noStore });
});
