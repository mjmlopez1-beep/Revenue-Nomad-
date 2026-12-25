/**
 * The second start of scripts/test-truth2.mts: the very world that suite left behind, opened with RN_SITE_FACTS off. Prints
 * one line ("OFF {...}") that the suite reads. Not a suite of its own: run through test-truth2.
 */
globalThis.fetch = (async () => new Response("{}", { status: 404 })) as typeof fetch;
const t = await import("../lib/table");
const T = t.tableInternals;
const { memberView } = await import("../lib/mcp/view");
const { leadersReader } = await import("../lib/leaders/types");
const { loadState } = t as unknown as { loadState: () => Promise<Record<string, any>> }; // eslint-disable-line @typescript-eslint/no-explicit-any
const m = (await t.memberById("m1"))!;
let view = await memberView(m);
const co = (id: string) => view.byId.get(T.pubId(id))!;
const cell = (id: string, k: string) => (co(id).c.cells as Record<string, { v?: string }>)[k]?.v ?? null;
const hqBefore = cell("c_unseen", "hq");
const place = { text: "Denver, Colorado", city: "Denver", region: "Colorado", country: "United States", how: "called" as const, page: "https://unseen.test/about", at: new Date().toISOString() };
const factsBefore = JSON.stringify((await loadState()).siteFacts?.c_unseen ?? null);
await t.saveLeaders([{ companyId: "c_unseen", status: "none", functions: {}, pages: 1, team: false, press: false, robots: 0, facts: { place } }] as never, null);
view = await memberView(m);
const roles = co("c_post").engs;
console.log(
  `OFF ${JSON.stringify({
    reader: leadersReader(), postings: (await t.postingTargets(10)).length, kept: JSON.stringify((await loadState()).siteFacts?.c_unseen ?? null) !== factsBefore, hq: cell("c_unseen", "hq"), hqBefore,
    saysRaised: co("c_raised").c.saysRaised ?? null, quiet: roles.find((e) => e.quiet)?.quiet ?? null, reportsTo: roles.find((e) => e.reportsTo)?.reportsTo ?? null, label: cell("c_wool", "industry"),
  })}`,
);
process.exit(0);
