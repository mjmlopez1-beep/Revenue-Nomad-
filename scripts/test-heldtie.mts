/**
 * What a way in through a seat holder rests on (Dec 23, 2026): the first step and the words on the link agree, on the page and
 * in the connector. "Catch up" only where the two have been in touch, or the member said they know them; an entry in an address
 * book is "Say hello". "On Merlin" only for a member who has signed in. Every company, person and address is made up.
 *
 *   npx tsx scripts/test-heldtie.mts
 */
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { ME, TOK, seedOf, stateOf, tiesEnv } from "./tiesWorld.mts";

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
let fails = 0;
const check = (name: string, ok: boolean, saw?: unknown) => {
  if (!ok) fails++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok || saw === undefined ? "" : `\n     saw ${JSON.stringify(saw)?.slice(0, 700)}`}`);
};
const DAY = 86_400_000;
const t0 = Date.now();
const iso = (ms: number) => new Date(ms).toISOString();
const day = (ms: number) => iso(ms).slice(0, 10);

/** Four fractionals in a seat now, each Avery's in a different way. `came`: they have signed in. */
const WHO = [
  { k: "robin", first: "Robin", last: "Vossmade", came: false, from: "contacts" },
  { k: "ada", first: "Ada", last: "Fieldmade", came: true, from: "contacts" },
  { k: "noor", first: "Noor", last: "Bellmade", came: false, from: "claude" },
  { k: "remy", first: "Remy", last: "Coastmade", came: true, from: "claude" },
  { k: "lin", first: "Lin", last: "Marchmade", came: false, from: "calendar" },
] as const;
const mem = (k: string) => `mem_held_${k}`;
const coId = (k: string) => `c_held${k}`;
const mail = (k: string) => `${k}@${k}works.example`;
const seed = seedOf(t0) as Any;
const state = stateOf(t0) as Any;
const people = (from: string) => WHO.filter((w) => w.from === from).map((w) => ({ key: mail(w.k), email: mail(w.k), name: `${w.first} ${w.last}`, src: [from], ...(from === "calendar" ? { meetings: 5, first: day(t0 - 90 * DAY), last: day(t0 - 20 * DAY) } : {}) }));
for (const w of WHO) {
  seed.members.push({ id: mem(w.k), name: `${w.first} ${w.last}`, email: mail(w.k), title: "Fractional CMO", token: `tok-held-${w.k}-0001` });
  seed.companies.push({ id: coId(w.k), fields: { ...seed.companies[0].fields, name: `${w.first}field Supply`, website: `${w.k}field.example` } });
  seed.engagements.push({ id: `e_held${w.k}`, companyId: coId(w.k), verified: true, fields: { source: "Member", operator: `${w.first} ${w.last}`, role: "Fractional CMO", function: "Marketing", type: "Fractional", status: "Active", start: "2025-06" } });
  if (w.came) state.seen[mem(w.k)] = iso(t0 - DAY);
}
state.paths = {};
state.network[ME].cal = { at: iso(t0), companies: {}, unmatched: 0, real: 0, sameName: people("calendar") };
state.network[ME].con = { at: iso(t0), companies: {}, unmatched: 0, real: 0, sameName: people("contacts") };
state.network[ME].claude = { at: iso(t0), unmatched: 0, real: 0, saves: [], named: [], companies: Object.fromEntries(WHO.filter((w) => w.from === "claude").map((w) => [coId(w.k), { people: people("claude").filter((p) => p.key === mail(w.k)) }])) };
const dir = mkdtempSync(path.join(tmpdir(), "heldtie-"));
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
writeFileSync(path.join(dir, "intel.json"), JSON.stringify(state));
Object.assign(process.env, tiesEnv(dir));

const W = await import("../lib/paths/ways");
const P = await import("../lib/paths/index");
const Tie = await import("../lib/paths/ties");
const T = await import("../lib/table");
const McpWays = await import("../lib/mcp/ways");
const { peerTieOf } = await import("../lib/outreachStory");
const pub = T.tableInternals.pubId as (id: string) => string;
const me = (await T.loadSeed()).members.find((m: Any) => m.id === ME);
const known = (await P.knownView(TOK.me)) as Any;
const everyone = [...known.people, ...known.holders];

const want: Record<string, { act: string; words: RegExp }> = {
  robin: { act: "Say hello to Robin", words: /^In your contacts, not met$/ },
  ada: { act: "Say hello to Ada", words: /^In your contacts and on Merlin, not met$/ },
  noor: { act: "Catch up with Noor", words: /^You said you know them$/ },
  remy: { act: "Catch up with Remy", words: /^You said you know them, and they are on Merlin$/ },
  lin: { act: "Catch up with Lin", words: /^5 meetings, last / },
};
for (const w of WHO) {
  const v = (await W.wayIn(TOK.me, pub(coId(w.k)))) as Any;
  const r = v?.routes?.find((x: Any) => x.nodes[1]?.label === `${w.first} ${w.last}`);
  const got = r && { act: Tie.peerAct(w.first, Tie.metFirst(r)), words: r.links[0].words, kind: r.kind, sub: r.nodes[1].sub, step: r.steps[0]?.title, why: r.why, note: r.steps[0]?.note?.body ?? "" };
  check(`${w.k}: ${want[w.k].act}, and the link says why`, !!got && got.act === want[w.k].act && want[w.k].words.test(got.words), got ?? v?.routes?.map((x: Any) => x.nodes.map((n: Any) => n.label)));
  if (!r) continue;
  check(`${w.k}: "on Merlin" is said ${w.came ? "" : "nowhere, since they never signed in"}`.trim(), w.came || !/on Merlin/.test([got.words, got.kind, got.sub, got.step, got.why].join(" | ")), got);
  const k = everyone.find((x: Any) => x.name === `${w.first} ${w.last}`);
  check(`${w.k}: the company page's People list picks the same first step`, !!k && Tie.peerAct(w.first, peerTieOf(k) !== "never") === want[w.k].act, k);
  const out = (await McpWays.waysIn({ member: me, origin: "https://post.example.com" } as Any, { company_id: pub(coId(w.k)) })) as Any;
  const links = out.routes.flatMap((x: Any) => x.links) as string[];
  check(`${w.k}: the connector's link says the same as the page's`, links.some((l) => l.replace(/^\w+ relationship: /, "") === r.links[0].words), out.routes);
}
console.log(fails ? `${fails} failed` : "all held-tie checks passed");
process.exit(fails ? 1 : 0);
