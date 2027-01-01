/**
 * A hidden client, on everything somebody reads (Evidence Bank): one table. Each row is one way a name gets into the member's words, each column
 * one place those words come out. A cell says "hidden" (nothing of the client is there) or "kept" (the words that are nobody's secret are there,
 * whole), and nothing else. A new name case is a row, a new page is a column.
 *
 *   npx tsx scripts/test-hidden-client.mts        HIDDEN_TABLE=1 prints the table
 *
 * Every name here is made up.
 */
import { NextRequest } from "next/server";
import { OLD_CASES } from "./caseRig.mts";
import { WEB, catchLog, check, count, newDir, ownEnv, say, tok, writeData } from "./pulseRig.mts";
import type { EvidenceCase } from "../lib/evidence/types";

type Cell = "hidden" | "kept";
interface Row {
  what: string;
  /** The hidden client, as it is called now. */
  is: string;
  site?: string;
  /** What it was called before. */
  was?: string;
  /** Another client of theirs, who shows. A proposal is to them, and a public page is about them. */
  other?: string;
  /** Whom the client is quoted by. */
  by?: string;
  /** What the member typed, in every field that takes words. */
  typed: string;
  /** Hidden: none of this is anywhere. Kept: these words are there. */
  no?: RegExp;
  yes?: string;
  /** Beside a client who shows, what differs where that client is named (a proposal to them, a public page about them). */
  beside?: { no?: RegExp; yes?: string };
  /** The unit of a result: an ordinary word, kept wherever the result is. */
  unit?: string;
  /** The same, as how the client reads: refused, or saved. */
  reads: Cell;
}
const B = /birchwel/i;
const ROWS: Row[] = [
  { what: "exact", is: "Birchwell Software", typed: "At Birchwell Software we doubled sales in a year.", no: B, reads: "hidden" },
  { what: "one word of it", is: "Birchwell Software", typed: "At Birchwell we doubled sales in a year.", no: B, reads: "hidden" },
  { what: "its website", is: "Birchwell Software", site: "birchwell.example", typed: "See birchwell.example for more.", no: B, reads: "hidden" },
  { what: "an earlier spelling", is: "Copperfell", was: "Birchwell", typed: "At Birchwell we doubled sales in a year.", no: B, reads: "hidden" },
  { what: "an earlier name of ordinary words", is: "Copperfell", was: "Tools Company", typed: "A tools company doubled.", yes: "company doubled", reads: "kept" },
  { what: "a near spelling", is: "Birchwell", typed: "At Birchwel we doubled sales in a year.", no: B, reads: "hidden" },
  { what: "a near spelling of an earlier name", is: "Copperfell", was: "Birchwell", typed: "At Birchwel we doubled sales in a year.", no: B, reads: "hidden" },
  { what: "the name as one word", is: "Birchwell Software", typed: "At BirchwellSoftware we doubled sales in a year.", no: B, reads: "hidden" },
  { what: "an accent added", is: "Birchwell Software", typed: "At Birchw\u00e9ll we doubled sales in a year.", no: /birchw/i, reads: "hidden" },
  { what: "a name of two letters", is: "GE", typed: "At GE we doubled sales in a year.", no: /\bGE\b/, reads: "hidden" },
  { what: "  and Inc. after it", is: "GE, Inc.", typed: "At GE we doubled sales in a year.", no: /\bGE\b/, reads: "hidden" },
  { what: "  and a word that is it", is: "Go", typed: "Go live took a week, then we go on.", yes: "Go live took a week, then we go on", reads: "kept" },
  { what: "a name like an amount", is: "3M", typed: "At 3M we doubled sales in a year.", no: /\b3M\b/, reads: "hidden" },
  { what: "  and the amount", is: "3M", typed: "Revenue went from $1.3M to $3M.", yes: "Revenue went from $1.3M to $3M", reads: "kept" },
  { what: "a name like a quarter", is: "Q2", typed: "At Q2 we doubled sales in a year.", no: /\bQ2\b/, reads: "hidden" },
  { what: "  and the quarter", is: "Q2", typed: "The win rate came to 31% in Q2.", yes: "came to 31% in Q2", reads: "kept" },
  { what: "an everyday word and Inc.", is: "AI Inc", typed: "At AI Inc we doubled sales in a year.", no: /\bAI Inc/i, reads: "hidden" },
  { what: "  and the word", is: "AI Inc", typed: "We used AI to write every quote.", yes: "used AI to write every quote", reads: "kept" },
  { what: "a result's unit that is it", is: "Points", unit: "points", typed: "The founder stopped closing deals.", yes: "The founder stopped closing deals", reads: "kept" },
  { what: "in another company's name, alone", is: "Alderbrook", other: "Alderbrook West", typed: "At Alderbrook we doubled sales in a year.", no: /alderbrook we doubled sales/i, reads: "hidden" },
  { what: "one word shared with another company", is: "Acme Health", other: "Acme Wealth", typed: "At Acme we doubled sales in a year.", no: /acme we doubled sales/i, reads: "hidden" },
  { what: "in another company's name, whole", is: "Alderbrook", other: "Alderbrook West", typed: "Alderbrook West grew too.", no: /alderbrook(?! west)/i, beside: { yes: "Alderbrook West grew too" }, reads: "hidden" },
  { what: "with another company's name in it", is: "Alderbrook West", other: "Alderbrook", typed: "At Alderbrook West we doubled sales in a year.", no: /alderbrook west/i, reads: "hidden" },
  { what: "a person's surname", is: "Birchwell Software", by: "Dana Birchwell", typed: "Dana Birchwell signed it in May.", no: B, reads: "hidden" },
  { what: "  and the rest of their name", is: "Birchwell Software", by: "Dana Birchwell", typed: "Then Dana Birchwell signed it in May.", yes: "Then Dana signed it", reads: "hidden" },
  { what: "a person near the client's name", is: "Marcum", by: "Marcus Bell", typed: "Then Marcus Bell signed it in May.", yes: "Then Marcus Bell signed it", reads: "kept" },
  // Nobody describes a client by the member's own name, so in "how it reads" it counts as the client's.
  { what: "the member near the client's name", is: "Verra", typed: "Then Vera Tran fixed it in May.", yes: "Then Vera Tran fixed it", reads: "hidden" },
  { what: "a common word near it", is: "Closer", typed: "Closed 14 deals in one quarter.", yes: "Closed 14 deals", reads: "kept" },
  { what: "a common word that is it", is: "Summit", typed: "We ran the summit in May.", yes: "the summit in May", reads: "kept" },
  { what: "a number at the end", is: "Client 1", typed: "At Client 1 we doubled sales in a year.", no: /client 1\b/i, reads: "hidden" },
  { what: "another number at the end", is: "Client 1", typed: "Then Client 12 grew sales in a year.", yes: "Then Client 12 grew", reads: "kept" },
  { what: "possessive", is: "Birchwell Software", typed: "Birchwell's reps doubled sales in a year.", no: B, yes: "client's reps doubled", reads: "hidden" },
  { what: "capitals", is: "Birchwell Software", typed: "At BIRCHWELL we doubled sales in a year.", no: B, reads: "hidden" },
  { what: "small letters", is: "Birchwell Software", typed: "At birchwell we doubled sales in a year.", no: B, reads: "hidden" },
  { what: "Inc. in the name", is: "Birchwell, Inc.", typed: "At Birchwell we doubled sales in a year.", no: B, reads: "hidden" },
  { what: "Inc. in the words", is: "Birchwell", typed: "At Birchwell, Inc. we doubled sales in a year.", no: B, reads: "hidden" },
];
/** Where the other client is named, so their whole name is theirs. */
const BESIDE = ["proposal to another client", "public page of another client", "their Proof page"];

const dir = newDir("hidden-client");
writeData(dir);
ownEnv(dir);
Object.assign(process.env, { RN_CASES: "1", RN_CASE_PAGES: "1", RN_CASE_TALK: "", RN_LOOK2: "1", RN_PROPOSALS3: "on" });
catchLog();
const T = await import("../lib/table");
const E = await import("../lib/evidence/store");
const D = await import("../lib/evidence/printed");
const S = await import("../lib/cases/store");
const CS = await import("../lib/caseShare/store");
const PR = await import("../lib/proof/store");
const H = await import("../lib/visitors/people");
const MCP = await import("../lib/mcp/evidence");
const PV = await import("../lib/visitors/proofVisits");
const PAGE = await import("../app/proof/[...at]/route");
const VERA = "mem_vera";
const V = tok("vera");
const O = "https://post.example.com";
const NOW = Date.now();
const iso = (ms: number) => new Date(ms).toISOString();
/** Words as a person reads them: straight marks, no pictures, no tags. */
const plain = (x: unknown) => (typeof x === "string" ? x.replace(/<style[\s\S]*?<\/style>|<script(?! type="application\/ld)[\s\S]*?<\/script>/g, " ").replace(/<\/?(?:b|i|em|strong|span|mark|wbr)\b[^>]*>/g, "").replace(/&#39;|&#x27;|&rsquo;/g, "'").replace(/&quot;|&ldquo;|&rdquo;/g, '"').replace(/&amp;/g, "&") : JSON.stringify(x)).replace(/data:[^"')]+/g, "").replace(/’/g, "'").replace(/\s+/g, " ");
const web = async (at: string) => {
  const res = await PAGE.GET(new NextRequest(`${O}${at}`) as never, { params: Promise.resolve({ at: at.replace(/^\/proof\//, "").split("/") }) } as never);
  return res.status === 200 ? res.text() : `status ${res.status}`;
};
const same = (l: { url?: string }) => l.url!.split("/c/")[1];

async function read(r: Row): Promise<Record<string, unknown>> {
  await T.tableInternals.mutate((s) => {
    const x = s as unknown as Record<string, Record<string, unknown> | undefined>;
    for (const k of ["evidence", "caseShare", "inbox"]) if (x[k]) delete x[k]![VERA];
    if (s.proof?.by[VERA]) delete s.proof.by[VERA];
  });
  const make = async (name: string, site: string | undefined, by: string) => {
    const c = await S.saveStudy(V, { client: { name, ...(site ? { site } : {}) }, role: "Fractional VP Sales", fn: "Sales", start: "2025-01", end: "2025-09", sit: "The founder ran every deal.", built: "Wrote the sales process and hired two reps.", now: "The team sells without the founder", nums: [{ k: "Win rate", before: "18%", after: "31%", src: { kind: "crm" } }], quote: { text: "They fixed how we sell.", by, title: "CEO", src: { kind: "member" } } } as never, {}, NOW);
    await S.readyStudy(V, c.id, {}, NOW);
    return c.id;
  };
  const on = async (cid: string, go: (c: EvidenceCase) => void) => T.tableInternals.mutate((s) => void go(s.evidence![VERA].find((x) => x.id === cid)!));
  const cid = await make(r.was ?? r.is, r.site, r.by ?? "Renee Oduya");
  if (r.was) await on(cid, (c) => ((c.clientWas = [{ name: r.was! }]), (c.clientName = r.is)));
  const other = await make(r.other ?? "Larkfield Energy", undefined, "Omar Finch");
  await on(cid, (c) => {
    Object.assign(c, { title: r.typed, soldTo: r.typed, took: r.typed, text: r.typed, textBy: "member" });
    Object.assign(c.answers, { problem: r.typed, did: r.typed, numbers: r.typed });
    c.quote!.text = r.typed;
    Object.assign(c.page!, { asked: true, does: r.typed, head: r.typed, now: r.typed, still: [r.typed], steps: [{ date: "2025-03", what: r.typed }] });
  });
  await on(other, (c) => void Object.assign(c.page!, { asked: true, now: r.typed, still: [r.typed] }));
  const link = await CS.createLink(V, { caseId: cid, name: "Ines Moreau", email: "ines@millbrook.example" }, { origin: O }, NOW);
  await S.nameClient(V, cid, false, {}, NOW);
  // A result's before, after and when are typed too: "31% since Birchwell signed".
  // What the member wrote once it was hidden stays theirs: the words above are put back, as an older case holds them.
  await on(cid, (c) => void Object.assign(c, { title: r.typed, outcomes: [{ k: "Win rate", before: `18%. ${r.typed}`, after: `31%. ${r.typed}`, ...(r.unit ? { unit: r.unit } : {}) }] }));
  const out: Record<string, unknown> = {};
  const url = same((await CS.listLinks(V, cid, { origin: O }, NOW)).links.find((x) => x.id === link.id)!);
  const two = await CS.casePage(url, NOW);
  out["two-page link"] = two.status === "ok" ? two.paper : two;
  for (const at of [0, 3_600_000]) await CS.recordBeacon({ token: url, events: [{ t: "open" }], cookie: null, memberToken: null, ua: WEB }, NOW + at);
  let s = await T.loadState();
  const seed = await T.loadSeed();
  const me = T.tableInternals.memberIndex(seed, s).byId.get(VERA)!;
  const c = s.evidence![VERA].find((x) => x.id === cid)!;
  out["bell"] = s.inbox?.[VERA];
  out["Home"] = { moves: CS.movesIn(s, VERA, NOW + 7_200_000, me.name), people: H.peopleByLink(s, VERA, { host: new Map() }, { companies: new Map() }, () => null, NOW + 7_200_000), title: PV.studyTitle(s, VERA, cid) };
  // A link from before the two pages, as hiding the client leaves it (lib/caseShare/store.ts clientChanged).
  await T.tableInternals.mutate((x) => void x.caseShare![VERA].forEach((l) => (delete l.paper, (l.hideClient = true))));
  const one = await CS.casePage(same((await CS.listLinks(V, cid, { origin: O }, NOW)).links[0]), NOW);
  out["one-page link"] = one.status === "ok" ? one.case : one;
  out["PDF"] = S.paperFor(seed, s, me, c);
  out["proposal, new"] = E.proofItem(seed, s, c);
  out["the connector"] = MCP.caseOut(seed, s, c);
  out["proof for a note"] = T.storyProofOf(seed, s, VERA, NOW).cases.find((x) => x.id === cid) ?? "status none";
  const said = { blocks: [{ kind: "proof", title: "Proof", text: r.typed }, { kind: "", title: "Why me", text: r.typed }] };
  out["proposal, sent"] = D.docAsPrinted(seed, s, VERA, said as never, { name: "Millbrook AI" }).blocks.map((b) => b.text);
  out["proposal to another client"] = D.docAsPrinted(seed, s, VERA, said as never, { name: r.other ?? "Larkfield Energy" }).blocks.map((b) => b.text);
  out["quote and its author"] = { q: E.quoteOut(c, me.name), page: S.paperFor(seed, s, me, c).quote };
  await PR.publish(V, cid, {}, { origin: O });
  await PR.publish(V, other, {}, { origin: O });
  await PR.publishHome(V, { head: r.typed }, { origin: O });
  const pages = (await PR.proofView(V, { origin: O })).pages;
  const at = (x: string) => new URL(pages[x].url).pathname;
  out["public page"] = `${at(cid)} ${await web(at(cid))}`;
  out["public page of another client"] = await web(at(other));
  out["their Proof page"] = await web(at(other).split("/").slice(0, 3).join("/"));
  // How it reads: typed by the member in either editor, and one saved before anything checked it.
  const label = r.typed.replace(/\.$/, "").slice(0, 60);
  const tries: [string, () => Promise<unknown>][] = [["how it reads, on the page", () => S.saveStudy(V, { id: cid, label } as never, {}, NOW)], ["how it reads, in the old editor", () => E.saveCase(V, { id: cid, clientLabel: label }, {}, NOW)]];
  for (const [k, go] of tries) out[k] = await go().then(() => "kept", (e: Error) => (e.message === E.LABEL_NAMES ? "hidden" : e.message));
  await on(cid, (x) => void (x.clientLabel = label));
  s = await T.loadState();
  const bad = s.evidence![VERA].find((x) => x.id === cid)!;
  out["how it reads, saved before"] = [S.paperFor(seed, s, me, bad).client, E.proofItem(seed, s, bad), E.caseView(bad).client, PR.titleOf(s, VERA, "none") || ""];
  return out;
}

try {
  const table: string[] = [];
  for (const r of ROWS) {
    say(`\n${r.what}: ${r.is}${r.was ? `, once ${r.was}` : ""}${r.other ? `, beside ${r.other}` : ""}: "${r.typed}"`);
    const got = await read(r);
    if (r.unit) for (const col of ["proposal, new", "the connector", "proof for a note"]) check(`${col}: its unit kept`, plain(got[col]).includes(`"unit":"${r.unit}"`), plain(got[col]).slice(0, 500));
    for (const [col, x] of Object.entries(got)) {
      if (col.startsWith("how it reads") && col !== "how it reads, saved before") {
        check(`${col}: ${r.reads === "hidden" ? "refused, with why" : "saved"}`, x === r.reads, x);
        table.push(`${r.what} | ${col} | ${String(x)}`);
        continue;
      }
      const words = plain(x);
      // Only the words count there, not that somebody opened it: a title or the client.
      const w = r.beside && BESIDE.includes(col) ? r.beside : r;
      const saved = col === "how it reads, saved before";
      const no = saved ? (r.reads === "hidden" && r.no) || (r.reads === "hidden" ? new RegExp(r.is.split(/[ ,]/)[0], "i") : null) : w.no;
      const yes = saved || ["bell", "Home", "their Proof page", "quote and its author"].includes(col) ? null : w.yes;
      const at = no ? words.search(no) : -1;
      check(`${col}: ${w.no || (saved && no) ? "hidden" : "kept"}`, words.length > 20 && !/^\{?"?status[" :]/.test(words) && at < 0 && (!yes || words.toLowerCase().includes(yes.toLowerCase())), at >= 0 ? words.slice(Math.max(0, at - 80), at + 80) : words.slice(0, 500));
      table.push(`${r.what} | ${col} | ${w.no || (saved && no) ? "hidden" : "kept"}`);
    }
  }
  if (process.env.HIDDEN_TABLE) say(table.join("\n"));
} catch (e) {
  check("the table ran to its end", false, (e as Error).stack);
}
say(`\n${count.passes} passed, ${count.failures} failed`);
process.exit(count.failures ? 1 : 0);
