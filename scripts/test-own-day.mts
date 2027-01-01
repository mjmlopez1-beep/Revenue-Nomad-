/**
 * Every date a member sees is in their own time zone (outside audit, Dec 30, 2026): an evening in Los Angeles is never told as the day after.
 * In process, no server. Everything is made up.
 *
 *   npx tsx scripts/test-own-day.mts
 */
process.env.TZ = "America/Los_Angeles";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

const D = await import("../lib/localDay.ts");
const P = await import("../lib/pipeline.ts");
const S = await import("../app/post/settings/model.ts");
const A = await import("../app/post/alerts/model.ts");
const C = await import("../app/post/crystal/crystalModel.ts");
const W = await import("../lib/paths/warm2Core.ts");
let passed = 0;
let failed = 0;
const check = (what: string, ok: boolean, got?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${what}${ok ? "" : `: ${JSON.stringify(got)?.slice(0, 900)}`}`);
};
/** 8 in the evening on Dec 29 in Los Angeles. Dec 30 in UTC. */
const AT = "2026-12-30T04:00:00.000Z";
const NOW = Date.parse("2027-01-08T20:00:00.000Z");
const of = (f: any, ...a: unknown[]) => { try { return f?.(...a); } catch (e) { return String(e); } }; // eslint-disable-line @typescript-eslint/no-explicit-any

check("a moment is on the member's day, and a day stays that day", of((D as any).dayAt, AT) === "2026-12-29" && of((D as any).dayAt, "2026-12-30") === "2026-12-30" && of((D as any).dayAt, AT, "UTC") === "2026-12-30"); // eslint-disable-line @typescript-eslint/no-explicit-any
check("how Merlin knows a deal's stage", /Dec 29/.test((P.viaLine as any)("you", AT, "America/Los_Angeles")), (P.viaLine as any)("you", AT, "America/Los_Angeles")); // eslint-disable-line @typescript-eslint/no-explicit-any
const set = S as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
check("Settings", of(set.dayWords, AT, NOW) === "Dec 29" && of(set.dayWords, AT, Date.parse("2026-12-30T07:00:00Z")) === "Today", [of(set.dayWords, AT, NOW)]);
const al = A as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
check("Alerts", /Dec 29/.test(of(al.whenWords, AT, NOW)) && /Dec 29/.test(of(al.countingWords, AT)) && of(al.whenWords, AT, Date.parse("2026-12-31T07:00:00Z")) === "Yesterday", [of(al.whenWords, AT, NOW), of(al.countingWords, AT)]);
check("Crystal Ball, since the last visit", C.sinceWords(AT, "2027-01-08") === "Dec 29" && C.sinceWords(AT, "2026-12-31") === "Tuesday", [C.sinceWords(AT, "2027-01-08"), C.sinceWords(AT, "2026-12-31")]);
const pc = W as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const path2 = pc.dayWords ?? pc.whenDay;
if (path2) check("Warm paths", /yesterday|Dec 29|Tuesday/.test(of(path2, AT, NOW)), of(path2, AT, NOW));

// A signed paper and its page say the same day: the one printed on the sealed PDF (UTC). What is not on a paper stays on the member's day.
const { fieldText } = await import("../lib/documents/pdf.ts");
const paper = (fieldText as any)({ kind: "date" }, { signed: { at: AT, name: "Vera Tran" } }); // eslint-disable-line @typescript-eslint/no-explicit-any
const CD = (await import("../app/post/contracts/days.ts").catch(() => ({}))) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
check("a signed contract's page says the day its PDF says", paper === "Dec 30, 2026" && of(CD.paperShort, AT) === "Dec 30" && of(CD.paperWhen, AT) === "Dec 30, 4:00 AM UTC", [paper, of(CD.paperShort, AT), of(CD.paperWhen, AT)]);
check("...a draft, a link sent and its end stay on the member's day", of(CD.dayShort, AT) === "Dec 29" && of(CD.when, AT) === "Dec 29, 8:00 PM", [of(CD.dayShort, AT), of(CD.when, AT)]);
const row = (status: string) => of(CD.rowDay, { status, at: AT });
check("...so in the list: signed as on the paper, the rest as the member lived it", row("completed") === "Dec 30" && row("awaiting") === "Dec 29" && row("draft") === "Dec 29", [row("completed"), row("awaiting"), row("draft")]);
const M2 = await import("../app/post/proposalsPage/model.ts");
const said = (st: string) => JSON.stringify(of((M2 as any).rowOf, { id: "p1", title: "Growth plan", company: { name: "Birchwell Software" }, companyName: "Birchwell Software", status: st, updatedAt: AT, linkDays: 30, fields: {}, blocks: [], signer: { name: "Vera Tran", email: "v@example.com" }, send: { sentAt: AT, viewedAt: AT, views: 1, signedAt: AT, memberSignedAt: st === "signed" ? AT : null, expiresAt: null, signer: { name: "Vera Tran" } } }, null, NOW)); // eslint-disable-line @typescript-eslint/no-explicit-any
check("...a signed proposal too", /Dec 30/.test(said("signed")) && /signed Dec 30/.test(said("client_signed")), [said("signed"), said("client_signed")]);

/** A moment cut to its UTC day right where it is said. A new one belongs through dayAt (lib/localDay.ts). */
const CUT = /\b(?:shortDay|longDay|dateWords|niceDay|prettyDay)\((?:[^()]|\([^()]*\))*\b\w*(?:[aA]t|since|when)\)?\.slice\(0, ?10\)/;
const found: string[] = [];
const walk = (dir: string) => {
  for (const f of readdirSync(dir, { withFileTypes: true })) {
    const at = path.join(dir, f.name);
    if (f.isDirectory()) walk(at);
    else if (/\.tsx?$/.test(f.name) && !/admin/i.test(at)) readFileSync(at, "utf8").split("\n").forEach((l, i) => CUT.test(l) && found.push(`${path.relative(ROOT, at)}:${i + 1} ${l.trim().slice(0, 100)}`));
  }
};
const ROOT = process.env.READY_SRC ?? path.resolve(import.meta.dirname, "..");
walk(path.join(ROOT, "app"));
walk(path.join(ROOT, "lib"));
check("no line cuts a moment to its UTC day where it says it", !found.length, found);

// One count of days, joined from two branches: a moment on its own day there, a day and a month alone never through a zone.
const at = Date.parse("2026-12-31T20:00:00Z");
const since = (iso: string, tz: string) => D.daysSince(iso, at, tz);
check("days since: one count for a moment, a day and a month", since(AT, "America/New_York") === 2 && since(AT, "UTC") === 1 && since("2026-12-30", "America/New_York") === 1 && since("2026-12-30", "Asia/Tokyo") === 2 && since("2026-12", "America/New_York") === 30 && since("2027-02-01", "UTC") === 0 && since("not a day", "UTC") === null, ["America/New_York", "UTC"].map((z) => since(AT, z)));
check("...and nobody counts beside it", !/export (function|const) daysSince/.test(readFileSync(path.join(ROOT, "lib/roleDates.ts"), "utf8")));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
