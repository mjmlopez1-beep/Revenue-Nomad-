import { NextRequest, NextResponse } from "next/server";
import { lookupCompany, normalizeDomain } from "@/lib/companyLookup";
import { limited } from "@/lib/rateLimit";
import { companyMatches, existingCompany, firmMatches, memberForToken } from "@/lib/table";
import { guarded } from "@/lib/apiGuard";

export const dynamic = "force-dynamic";

/**
 * GET ?url=acme.com: prefill for the Add record form (signed-in members only).
 * GET ?firm=north: the investor field's firms on file (lib/investors): by name or website, never who follows them.
 * GET ?name=quill: the company field's matches on file for a partial name (lib/table.ts companyMatches): a locked
 * company described by its free facts, never named.
 */
export const GET = guarded(async (req: NextRequest) => {
  const token = req.cookies.get("rn_table")?.value ?? null;
  if (!(await memberForToken(token))) {
    return NextResponse.json({ error: "You're signed out. Sign in again to add a company." }, { status: 401 });
  }
  const firm = req.nextUrl.searchParams.get("firm");
  if (firm !== null) {
    if (limited(`firmmatch:${token}`, 60, 60_000)) return NextResponse.json({ error: "That's 60 lookups in a minute, which is the limit. Give it a moment, then try again." }, { status: 429 });
    return NextResponse.json({ matches: await firmMatches(token, firm) });
  }
  const name = req.nextUrl.searchParams.get("name");
  if (name !== null) {
    if (limited(`comatch:${token}`, 60, 60_000)) return NextResponse.json({ error: "That's 60 lookups in a minute, which is the limit. Give it a moment, then try again." }, { status: 429 });
    return NextResponse.json({ matches: await companyMatches(token, name) });
  }
  if (limited(`lookup:${token}`, 30, 60_000)) return NextResponse.json({ error: "That's 30 lookups in a minute, which is the limit. Give it a moment, then try again." }, { status: 429 });
  const url = req.nextUrl.searchParams.get("url") ?? "";
  const domain = normalizeDomain(url);
  if (!domain) return NextResponse.json({ error: "That doesn't look like a web address. Paste the whole thing, like acme.com." }, { status: 400 });
  const found = await lookupCompany(url);
  const existing = await existingCompany(domain, found?.name ?? null, token);
  return NextResponse.json({ domain, name: found?.name ?? null, industry: found?.industry ?? null, description: found?.description ?? null, existing });
});
