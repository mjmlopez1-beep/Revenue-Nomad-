/**
 * Checks of Warm paths that starts with who to go after now (RN_WARM2, lib/paths/warm2.ts and warm2Core.ts), on the
 * made-up world in scripts/warm2-world.mts:
 *
 *   npx tsx scripts/test-warm2.mts
 *
 * No private data, no network. What each person's standing makes the first step, what each connected source changes, search,
 * locked companies, blocks and hidden members, asks that wait and asks nobody can help with, the people a member's own
 * Claude found waiting for their Keep, and the switch off leaving today's answers as they are.
 */
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import * as X from "./warm2-world.mts";

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  ok ? passed++ : failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)}`.slice(0, 900)}`);
};
const dir = mkdtempSync(path.join(tmpdir(), "rn-warm2-"));
X.writeWorld(dir);
for (const k of ["RN_PATHS", "RN_SUGGEST", "RESEND_API_KEY", "RN_BILLING", "RN_SEND", "RN_SCAN_TEST", "RN_BACKUP_S3_ENDPOINT", "RN_GOOGLE_API_TEST"]) delete process.env[k];
Object.assign(process.env, X.ENV, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_WARM2: "1", RN_STARTER_CREDITS: "25" });

type C = typeof import("../lib/paths/warm2Core.ts");
type Home = import("../lib/paths/warm2Core.ts").W2Home;
type Co = import("../lib/paths/warm2Core.ts").W2Company;
type Person = import("../lib/paths/warm2Core.ts").W2Person;
type List = import("../lib/paths/warm2Core.ts").W2List;
type Hit = import("../lib/paths/warm2Core.ts").W2Hit;
type MapV = import("../lib/paths/warm2Core.ts").W2Map;

async function main() {
  const K: C = await import("../lib/paths/warm2Core.ts");
  const W = await import("../lib/paths/warm2.ts");
  const P = await import("../lib/paths/index.ts");
  const Ways = await import("../lib/paths/ways.ts");
  const t = await import("../lib/table.ts");
  const G = await import("../lib/google/index.ts");
  const T = t.tableInternals;
  const pub = (id: string) => T.pubId(id);
  const home = async (k: string) => (await W.w2Home(X.TOK(k))) as Home;
  const company = async (k: string, id: string) => (await W.w2Company(X.TOK(k), pub(id))) as Co;
  const person = async (k: string, id: string) => (await W.w2Person(X.TOK(k), id)) as Person;
  const list = async (k: string, l: string) => (await W.w2List(X.TOK(k), l, 0)) as List;
  const search = async (k: string, q: string) => (await W.w2Search(X.TOK(k), q)) as Hit;

  /* ---------- the switch off ---------- */
  console.log("\nThe switch off");
  const names = (v: unknown) => JSON.stringify(v);
  const stable = (v: unknown) => names(v).replace(/"at":"[^"]+"/g, "");
  delete process.env.RN_WARM2;
  await P.importConnections(X.TOK("jo"), X.LINKEDIN);
  const offWarm = stable(await Ways.warmView(X.TOK("jo")));
  const offView = (await t.getTable?.(X.TOK("jo")).catch(() => null)) as { me?: object } | null;
  for (const [n, v] of [["home", await W.w2Home(X.TOK("jo"))], ["list", await W.w2List(X.TOK("jo"), "now", 0)], ["person", await W.w2Person(X.TOK("jo"), "x")], ["company", await W.w2Company(X.TOK("jo"), pub(X.CO.halcyon))], ["search", await W.w2Search(X.TOK("jo"), "Dana")], ["map", await W.w2Map(X.TOK("jo"))], ["found", await W.w2Found(X.TOK("jo"))]] as const)
    check(`off: ${n} answers only that it is off`, names(v) === '{"on":false}', v);
  for (const f of [() => W.w2Ask(X.TOK("jo")), () => W.w2Keep(X.TOK("jo"), [], [])]) check("off: nothing can be asked or kept", await f().then(() => false, (e: Error) => /isn't on/.test(e.message)));
  const RELS = (await import("../lib/google/compute.ts")).relationships;
  check("off: the relationships a member's Claude may save are the ones before", !RELS().includes("introduced you before") && RELS().length === 7);
  process.env.RN_WARM2 = "1";
  check("on: Warm paths' own list is the same answer, to the letter", stable(await Ways.warmView(X.TOK("jo"))) === offWarm);
  if (offView?.me) check("off: the member's own record says nothing of it", !("warm2" in offView.me));

  for (const k of ["li", "free"]) await P.importConnections(X.TOK(k), X.LINKEDIN);
  await P.importContacts(X.TOK("csv"), X.CSV);

  /* ---------- the words ---------- */
  console.log("\nThe first step, by how they stand");
  const w = (rel: import("../lib/paths/warm2Core.ts").Rel, email: string | null = null) => ({ first: "Dana", rel, email });
  const S = (rel: Parameters<typeof w>[0], o: Parameters<C["stepOf"]>[1] = {}, email: string | null = null) => K.stepOf(w(rel, email), o);
  check("connected: ask on Merlin", S("connected")?.label === "Ask Dana" && S("connected")?.kind === "ask");
  check("connected and decides: message them, nobody in between", S("connected", { decides: true })?.label === "Message Dana");
  check("Connect only for someone on Merlin and not connected, Message only for someone connected", (["connected", "known", "requested", "new", "contact", "quiet", "closed"] as const).every((rel) => [{}, { decides: true }, { google: true }, { google: true, decides: true }, { peer: true }, { hello: true }].every((o) => { const l = S(rel, o, "a@b.example")?.label ?? ""; return (!/^Connect/.test(l) || rel === "known" || rel === "new") && (!/^Message/.test(l) || rel === "connected") && (!/^(Write to|Email)/.test(l) || rel === "contact"); })));
  check("on Merlin, not connected: connect", S("known")?.kind === "connect" && S("new")?.kind === "connect");
  check("asked to connect: nothing more to tap", S("requested")?.still === true);
  check("not on Merlin: email with Google and an address, else write", S("contact", { google: true }, "a@b.example")?.label === "Email Dana" && S("contact", {}, "a@b.example")?.label === "Write to Dana" && S("contact", { google: true })?.label === "Write to Dana");
  check("gone quiet: catch up", S("quiet")?.label === "Catch up");
  check("said not now: no step, and no word of it", S("closed") === null && !/no|declin|refus/i.test(K.REL_WORDS.closed));
  check("a fractional in the seat there now: catch up, never ask", S("connected", { peer: true })?.label === "Catch up" && S("contact", { peer: true, google: true }, "a@b.example")?.label === "Catch up" && S("known", { peer: true })?.kind === "connect" && S("connected", { peer: true, asked: true })?.label === "Sent");
  const pn = K.peerNote("Ron", "Acme", "Jordan", false).body;
  check("...the note asks how it goes, offers help both ways, a call and Merlin, and never an introduction", /How is it going\?/.test(pn) && /glad to help/.test(pn) && /bring you in/.test(pn) && /set up a call and connect on Merlin/.test(pn) && !/introduc|room for|who decides/i.test(pn), pn);
  check("asked already: Asked", S("connected", { asked: true })?.kind === "asked");
  const note = K.meetNote("Theo", "Jordan", "Fractional VP Sales", { co: { id: "x", name: "Fernhill Data" }, kind: "SaaS" });
  check("never met: the note says how the member could help and asks for nothing", /Happy to introduce you/.test(note) && !/introduc(e|ing) me|would you be open|could you/i.test(note), note);
  const every = [note, K.connectNote("A", "B"), ...Object.values(K.congratsNote("A", "C", "B")), ...Object.values(K.catchupNote("A", "B")), ...Object.values(K.askNote("A", "C", "B")), K.offerNote("A", "C"), K.DEEPER_PROMPT, K.DEEPER_HOW("Claude")];
  check("no em dash and no tool words in any note", every.every((x) => !/[\u2013\u2014]|\bAI\b/.test(x)));
  check("what Claude is asked never asks for a message", /Never the messages/.test(K.DEEPER_PROMPT));
  check("...nor names a tool: Save them to Merlin", /Save them to Merlin\./.test(K.DEEPER_PROMPT) && !/_/.test(K.DEEPER_PROMPT));
  check("only ever a connection: Say hello, never Catch up", K.stepOf({ first: "Bea", rel: "contact", email: null, met: false }, { peer: true })?.label === "Say hello" && K.stepOf({ first: "Bea", rel: "contact", email: null, met: true }, { peer: true })?.label === "Catch up");
  check("a drawing's name is whole words, never cut", K.shortCo("Mapleton Regional Clinics") === "Mapleton Regional" && K.shortCo("Halcyon Freight") === "Halcyon Freight" && K.shortCo("Internationalization Partners") === "Internationalization" && K.shortCo("Oak and Ash Construction Group", 9) === "Oak", K.shortCo("Mapleton Regional Clinics"));

  /* ---------- home ---------- */
  console.log("\nHome, by what is connected");
  const jo = await home("jo");
  const card = (h: Home, id: string) => h.cards.find((c) => c.co.id === pub(id));
  check("companies to go after now: a fit, a need and a way in, and the count is all of them", jo.lead === "now" && jo.now === jo.cards.length && jo.cards.every((c) => c.co.zone === "go" && c.co.need && c.way), jo.cards.map((c) => c.co.name));
  check("a company that does not fit is nowhere", ![...jo.cards, ...(await list("jo", "keep")).cards, ...(await list("jo", "find")).cards].some((c) => c.co.name === "Offbeat Farm"));
  check("the headline and the merged count", K.homeHead(jo) === `${jo.now} companies to go after now.` && jo.loose && K.knownLine(jo) === `Picked from your ${jo.known} contacts and connections.`, [K.homeHead(jo), K.knownLine(jo)]);
  check("the need reads as what is new there", K.factOf(card(jo, X.CO.halcyon)!.co) === "Halcyon Freight is hiring a Fractional VP Sales.");
  check("Dana, connected and there now, leads Halcyon", card(jo, X.CO.halcyon)?.way?.who.first === "Dana" && card(jo, X.CO.halcyon)?.way?.who.rel === "connected");
  check("the member knows who decides at Juniper: writing to them comes first", card(jo, X.CO.juniper)?.way?.decides === true && card(jo, X.CO.juniper)?.way?.who.first === "Uma");
  check("Noor is not on Merlin, and has the address the member's Google holds", card(jo, X.CO.fernhill)?.way?.who.rel === "contact" && card(jo, X.CO.fernhill)?.way?.who.email === "noor@fe.example");
  check("each row counts what its list holds, and none is empty", jo.rows.every((r) => r.n > 0));
  for (const r of jo.rows.filter((x) => x.k !== "moved")) check(`row ${r.k}: its list holds ${r.n}`, (await list("jo", r.k)).n === r.n, (await list("jo", r.k)).n);
  check("someone the member knows just joined a company that fits", jo.rows.some((r) => r.k === "moved" && r.title === "Marcus just joined Tidewell"), jo.rows);
  // A company is on a person's page only when the tie there is their own: never "Knows Theo there".
  const tied = /^(works there|held a seat there|decides there)$|^just joined$/;
  for (const q of ["dana whit", "Priya", "Theo", "Ravi", "Uma", "Noor", "Bea", "Marcus", "Gus", "Olga"]) {
    const hit = (await search("jo", q)).people[0];
    const x = await person("jo", hit.id);
    check(`${q}: every company on their page is their own tie, and the counts agree`, x.cos.every((c) => tied.test(c.way.there)) && x.n === x.cos.length && (x.moved || hit.n === x.n), { n: x.n, search: hit.n, cos: x.cos.map((c) => [c.co.name, c.way.there]) });
  }
  const ravi = await person("jo", (await search("jo", "Ravi")).people[0].id);
  check("Ravi worked at Mapleton with Theo: Theo's Brightline is not a company of Ravi's", ravi.cos.length === 1 && /^Mapleton/.test(ravi.cos[0].co.name ?? ""), ravi.cos.map((c) => c.co.name));
  const mapped = (await W.w2Map(X.TOK("jo"))) as MapV;
  for (const x of mapped.people) {
    const theirs = new Set((await person("jo", x.id)).cos.map((c) => c.co.id));
    check(`map: every solid line from ${x.first} is a company on their page, and no other`, mapped.companies.filter((c) => c.via.includes(x.id)).every((c) => c.far.includes(x.id) !== theirs.has(c.id)));
  }
  const wren = await company("jo", X.CO.wren);
  const viaPriya = wren.ways.find((x) => x.who.first === "Priya");
  const wrenAt = mapped.companies.find((c) => c.id === pub(X.CO.wren));
  check("Priya only knows Otis at Wrenfield: said so, the next person named by the way itself", viaPriya?.there === "knows Otis there" && K.knowsThere(viaPriya.there) === "Otis", wren.ways.map((x) => [x.who.first, x.there]));
  check("...and the map says it is no tie of Priya's own", !!wrenAt && wrenAt.far.includes(viaPriya!.who.id), wrenAt);
  check("a tie of their own has nobody in between; someone unnamed stays unnamed", ["decides there", "works there", "held a seat there"].every((x) => K.knowsThere(x) === null) && K.knowsThere("knows someone there") === "" && K.knowsThere("anything else") === "");
  const pine = await company("jo", X.CO.pine);
  check("who hides their name on their seat is never named on the way: knows someone there", pine.ways[0]?.there === "knows someone there" && !/Hana|Hidemade/.test(JSON.stringify(pine)), pine.ways.map((x) => x.there));
  for (const m of (await list("none", "meet")).meet ?? []) check(`${m.who.first} to meet: the count is their page's`, m.why === "stronger" || (await person("none", m.who.id)).n >= m.n);
  // A full map on a computer, at its shortest (warm2.css, 400px): nobody and nothing sits on anyone else.
  const ML = await import("../app/post/ui3/warm2/mapLayout.ts");
  let hits = 0;
  for (let r = 0; r < 140; r++) {
    const n = 2 + (r % 7);
    const c = Math.max(n + 3, K.W2_MAP_COS - (r % 5));
    const ps = Array.from({ length: n }, (_, i) => ({ id: `p${i}`, isNew: false }));
    const cs = Array.from({ length: c }, (_, i) => ({ id: `c${i}`, via: i >= c - 3 ? [] : [`p${i < n ? i : ((i * 7 + r * 3) % 97) % n}`] }));
    const k = 400 / ML.WIDE.H;
    const box = [...ML.layout({ people: ps, companies: cs } as never, ML.WIDE).at].map(([id, s]) => ({ x: s.x, y: s.y * k, w: id[0] === "p" ? 20 : 30, up: 17, dn: id[0] === "p" ? 34 : 52 }));
    box.forEach((a, i) => box.slice(i + 1).forEach((b) => (hits += Number(Math.abs(a.x - b.x) < a.w + b.w - 4 && a.y - a.up < b.y + b.dn - 3 && b.y - b.up < a.y + a.dn - 3))));
  }
  check("a full map on a computer: no name or face sits on another", hits === 0, hits);
  // A phone's map at every size it can have, with the names as drawn: nobody and nothing sits on anyone else, You included.
  const CSS = readFileSync("app/post/ui3/warm2/warm2.css", "utf8");
  const NAMES = ["Dana", "Marcus", "Renee", "Vera", "Uma", "Theo", "Priya", "Bartholomew", "Christopher", "Alexandrina", "Jo", "Bea", "Marie-Christophine", "Guadalupe"];
  const COMPANIES = ["Alderbrook Labs", "Birchwell Software", "Coppervale Health", "Dunmere Freight", "Harborline Data", "Juniper Field", "Kestrel Bio", null, "Mapleton Regional Logistics and Distribution Partners"];
  let sat = 0;
  let unsaid = 0;
  let maps = 0;
  for (let n = 1; n <= K.W2_MAP_PEOPLE; n++)
    for (let more = 0; more <= 3; more++)
      for (let c = Math.min(K.W2_MAP_COS, n + more); c <= K.W2_MAP_COS; c++) {
        const ps = [...Array.from({ length: n }, (_, i) => ({ id: `p${i}`, isNew: false, first: NAMES[(i * 5 + c) % NAMES.length] })), ...Array.from({ length: more }, (_, i) => ({ id: `n${i}`, isNew: true, first: NAMES[(i * 3 + n) % NAMES.length] }))];
        const cs = Array.from({ length: c }, (_, i) => ({ id: `c${i}`, name: COMPANIES[(i * 2 + n) % COMPANIES.length], via: i >= c - more ? [`n${i - c + more}`] : [`p${i % n}`, ...(i % 4 === 1 && n > 1 ? [`p${(i + 1) % n}`] : [])] }));
        const sh = ML.phoneShape({ people: ps, companies: cs } as never);
        const l = ML.layout({ people: ps, companies: cs } as never, sh);
        const at = (id: string) => l.at.get(id)!;
        maps++;
        if (l.left || l.people.length + l.fresh.length !== ps.length || l.cos.length !== c) unsaid++;
        const you = { l: sh.W / 2 - 27, r: sh.W / 2 + 27, t: sh.H / 2 - 35, b: sh.H / 2 + 19 };
        const box = [you, ...ps.map((p) => ML.boxOf(at(p.id), p.first, true, sh)), ...cs.map((x) => ML.boxOf(at(x.id), x.name ? K.shortCo(x.name) : "Locked", false, sh))];
        box.forEach((a, i) => box.slice(i + 1).forEach((b) => (sat += Number(ML.hit(a, b)))));
      }
  check("a phone's map of every size: no name or face sits on another, or on You", maps > 250 && sat === 0, { maps, sat });
  check("...and everyone sent is on it", unsaid === 0, unsaid);
  // Right after people were added the map holds more of them: on both drawings, each way they can share companies.
  let crowd = 0;
  let gone11 = 0;
  for (const wide of [true, false])
    for (let n = K.W2_MAP_PEOPLE + 1; n <= K.W2_MAP_JUST; n++)
      for (let c = 2; c <= K.W2_MAP_COS; c++)
        for (let homes = Math.min(c, n); homes >= 1; homes -= 2) {
          if (c + n - homes > K.W2_MAP_COS) continue;
          const ps = Array.from({ length: n }, (_, i) => ({ id: `p${i}`, isNew: false, first: NAMES[(i * 5 + c) % NAMES.length] }));
          const cs = Array.from({ length: c }, (_, i) => ({ id: `c${i}`, name: COMPANIES[(i * 2 + n) % COMPANIES.length], via: [`p${i % homes}`, ...ps.slice(homes).filter((_x, k) => (homes + k) % c === i).map((p) => p.id)] }));
          const sh = wide ? ML.WIDE : ML.phoneShape({ people: ps, companies: cs } as never);
          const l = ML.layout({ people: ps, companies: cs } as never, sh);
          gone11 += l.left + Number(l.people.length !== n);
          const box = [...ps.filter((p) => l.at.has(p.id)).map((p) => ML.boxOf(l.at.get(p.id)!, p.first, true, sh)), ...cs.map((x) => ML.boxOf(l.at.get(x.id)!, x.name ? K.shortCo(x.name) : "Locked", false, sh))];
          box.forEach((a, i) => box.slice(i + 1).forEach((b) => (crowd += Number(ML.hit(a, b)))));
        }
  check("eleven people just added: everyone has a place, and no name or face sits on another", crowd === 0 && gone11 === 0, { crowd, gone11 });
  check("its long drawing has the shape its styles give it", CSS.includes(`.w2-map-d { position: relative; width: 100%; aspect-ratio: ${ML.TALL.W} / ${ML.TALL.H};`) && CSS.includes(`.w2-map-d.full { aspect-ratio: ${ML.FULL.W} / ${ML.FULL.H}; }`));
  const hub = ML.layout({ people: [{ id: "a", isNew: false, first: "Marcus" }], companies: Array.from({ length: 12 }, (_, i) => ({ id: `c${i}`, name: "Kestrel Bio", via: ["a"] })) } as never, ML.FULL);
  check("someone with companies on both sides sits above or below You: none of their lines runs behind You", Math.abs(hub.at.get("a")!.y - (ML.FULL.H / 2 - 8)) >= 90, hub.at.get("a"));
  // Someone who is only the second way into a company: drawn beside it, or counted when the drawing is full. On a phone too.
  let lost = 0;
  let over = 0;
  for (const [sh, k] of [[ML.WIDE, 400 / ML.WIDE.H], [ML.TALL, 1]] as const)
    for (let n = 2; n <= 5; n++)
      for (let two = 1; two <= n; two++) {
        const ps = Array.from({ length: n + two }, (_, i) => ({ id: `p${i}`, isNew: false }));
        const cs = [...Array.from({ length: n }, (_, i) => ({ id: `c${i}`, via: i < two ? [`p${i}`, `p${n + i}`] : [`p${i}`] })), { id: "c90", via: [] }, { id: "c91", via: [] }];
        const l = ML.layout({ people: ps, companies: cs } as never, sh);
        if (l.people.length + l.left !== ps.length || l.people.some((p) => !l.at.has(p.id)) || l.left) lost++;
        const box = [...l.at].map(([id, s]) => ({ x: s.x, y: s.y * k, w: id[0] === "p" ? 20 : 30, up: 17, dn: id[0] === "p" ? 34 : 52 }));
        box.forEach((a, i) => box.slice(i + 1).forEach((b) => (over += Number(Math.abs(a.x - b.x) < a.w + b.w - 4 && a.y - a.up < b.y + b.dn - 3 && b.y - b.up < a.y + a.dn - 3))));
      }
  check("the second person into a company is on the map, never dropped unsaid", lost === 0, lost);
  check("...and sits on nobody and nothing", over === 0, over);
  const full = ML.layout({ people: [{ id: "a", isNew: false }, { id: "b", isNew: false }], companies: Array.from({ length: K.W2_MAP_COS }, (_, i) => ({ id: `c${i}`, via: ["a", "b"] })) } as never, ML.WIDE);
  check("...and when the map is full they are counted in 'and N more'", full.people.length === 1 && full.left === 1, full.left);
  // One number: the sidebar's is the page's headline.
  for (const k of ["jo", "li", "go", "free"]) check(`${k}: the sidebar says the page's number`, (await W.w2Now(X.TOK(k))) === (await home(k)).now);
  const findRow = jo.rows.find((r) => r.k === "find");
  if (findRow) check("no way in yet: 'hiring' only when every one of them is", (findRow.line === "Hiring, but you know nobody") === (await list("jo", "find")).cards.every((c) => /hiring/.test(c.co.need ?? "")), [findRow, (await list("jo", "find")).cards.map((c) => c.co)]);
  // Each person once, however many of the member's sources hold them; one avatar key each, on every screen.
  const seen = new Map<string, Set<string>>();
  const see = (w: { name: string; member: string | null } | undefined) => w && seen.set(w.name, (seen.get(w.name) ?? new Set()).add(w.member ?? "name"));
  for (const c of jo.cards) see(c.way?.who);
  for (const l of ["keep", "asked", "moved", "find"]) for (const c of (await list("jo", l)).cards) see(c.way?.who);
  for (const id of Object.values(X.CO)) for (const w of (await company("jo", id)).ways ?? []) see(w.who);
  for (const [n] of seen) see((await person("jo", (await search("jo", n)).people[0].id)).who);
  check("the same person has the same avatar on every screen", seen.size > 5 && [...seen.values()].every((v) => v.size === 1), [...seen].filter(([, v]) => v.size > 1).map(([n, v]) => [n, [...v]]));
  const li = await home("li");
  check("LinkedIn only: 'Your ways in', never warmest, and the file's own count", K.waysHead(li.has.google || li.has.signedOut) === "Your ways in" && /LinkedIn connections/.test(K.knownLine(li) ?? ""), K.knownLine(li));
  check("...and a company's list is not called warmest", !(await company("li", X.CO.halcyon)).closeness && !/warm/i.test(K.waysTitle(await company("li", X.CO.halcyon)) + K.companyHead(await company("li", X.CO.halcyon))));
  const go = await home("go");
  check("Google only", go.has.google && !go.has.linkedin && K.waysHead(true) === "Your warmest ways in" && /Google contact/.test(K.knownLine(go) ?? ""));
  const csv = await home("csv");
  check("a contacts file only", csv.has.csv && !csv.has.google && csv.now > 0 && /in your contacts file/.test(K.knownLine(csv) ?? ""), K.knownLine(csv));
  const out = await home("out");
  check("Google signed out: said, and what it had still shows", out.has.signedOut && !out.has.google && out.now > 0);
  const none = await home("none");
  check("nothing connected: how many fit, who already knows some, and no made-up number", none.lead === "none" && none.known === 0 && none.now === 0 && none.fits > 0 && none.meet.length > 0 && K.homeHead(none) === `${none.fits} companies fit you. See who can get you in.` && K.knownLine(none) === null, none);

  /* ---------- people ---------- */
  console.log("\nPeople");
  const idOf = async (k: string, q: string) => (await search(k, q)).people[0]?.id ?? "";
  const dana = await person("jo", await idOf("jo", "dana whit"));
  check("Dana: connected, the companies they can help with, and the ask's note names nobody's contacts", dana.who.rel === "connected" && dana.n >= 2 && dana.cos.every((c) => !!c.way.note), dana.cos.map((c) => c.co.name));
  const priya = await person("jo", await idOf("jo", "Priya"));
  check("Priya: on Merlin and known, not connected yet", priya.who.rel === "known" && K.personHead(priya) === "Connect with Priya first.", priya.who);
  const theo = await person("jo", await idOf("jo", "Theo"));
  check("Theo: never met, and what the member could do for them", theo.who.rel === "new" && !!theo.help && K.personHead(theo) === "Meet Theo before you ask.", theo.who);
  check("Theo: only the public title, never an address", theo.who.email === null);
  const pia = await person("jo", await idOf("jo", "Pia"));
  const coast = await company("jo", X.CO.calif);
  check("Pia: seats known only from public profiles in California tell nothing about them, on their page or the company's", pia.who?.first === "Pia" && !pia.n && !/Coastqa|Biotech/.test(names(pia)) && !/Pia/.test(names(coast)), [pia, coast]);
  const olga = await person("jo", await idOf("jo", "Olga"));
  check("Olga: gone quiet", olga.who.rel === "quiet" && K.personHead(olga) === "Catch up with Olga first.", olga.who);
  const marcus = await person("jo", await idOf("jo", "Marcus"));
  check("Marcus: congratulate first, on the company they joined", marcus.moved?.name === "Tidewell" && marcus.cos[0]?.co.name === "Tidewell" && K.personHead(marcus) === "Say congrats to Marcus first.", marcus);
  const waiting = await list("jo", "wait");
  check("Ravi: a request waits", waiting.waiting.some((x) => x.kind === "connect" && x.who?.first === "Ravi"), waiting.waiting);
  check("Cleo said not now: nowhere in what waits, and never told", !names(waiting).includes("Cleo"));

  /* ---------- companies ---------- */
  console.log("\nOne company");
  const hal = await company("jo", X.CO.halcyon);
  check("every way in, and who decides", hal.ways[0].who.first === "Dana" && hal.decider?.label === "Ruth Aldermade", hal);
  check("Dana holds a seat at Halcyon now: a catch-up, no ask, on every page", hal.ways[0].peer && !!hal.ways[0].note && !/introduc/i.test(hal.ways[0].note!.body) && card(jo, X.CO.halcyon)?.way?.peer === true && K.companyHead(hal) === "Dana works with Halcyon Freight now. Catch up first." && dana.peers === 1 && K.personHead(dana) === `Dana knows ${dana.n} companies that fit you.`, [hal.ways[0], K.companyHead(hal), K.personHead(dana)]);
  check("nobody the member knows decides there: a note straight to them is offered too", hal.direct?.first === "Ruth");
  const jun = await company("jo", X.CO.juniper);
  check("Juniper: Uma, who decides, before Dana, who used to work there", jun.ways[0].who.first === "Uma" && jun.ways.some((x) => x.who.first === "Dana") && jun.direct === null, jun.ways.map((x) => x.who.first));
  const bri = await company("jo", X.CO.brightline);
  check("a decision maker whose name isn't open yet is not named", bri.decider?.named === false && !names(bri).includes("Cobbmade"), bri.decider);
  check("no way in: meet the member who could open it", !bri.ways.length && bri.meet[0]?.who.first === "Theo" && K.companyHead(bri) === "Meet Theo, your best way into Brightline.");

  /* ---------- search ---------- */
  console.log("\nSearch");
  for (const q of ["halcyon", "ha.example", "https://www.ha.example/about", "HALCYON fre"]) check(`"${q}" finds Halcyon Freight`, (await search("jo", q)).companies.some((c) => c.co.id === pub(X.CO.halcyon)), await search("jo", q));
  check("a company says who gets the member in", (await search("jo", "halcyon")).companies[0]?.through === "Dana");
  check("a person by any word of their name", (await search("jo", "sale")).people.some((p) => p.name === "Noor Salemade"));
  check("nobody and nothing: the typed words come back to look into", (await search("jo", "Zzyx Unknownmade")).unknown === "Zzyx Unknownmade");

  /* ---------- privacy ---------- */
  console.log("\nPrivacy");
  const all = async (k: string) => [await home(k), ...(await Promise.all(["now", "keep", "find", "meet", "wait"].map((l) => list(k, l)))), await W.w2Map(X.TOK(k)), await company(k, X.CO.shut), await search(k, "Rex"), await search(k, "Hana"), await search(k, "Bea")];
  const joAll = names(await all("jo"));
  check("someone the member blocked is nowhere, though they are in the member's own file", !joAll.includes("Blockmade"));
  const bea = (await search("jo", "Bea")).people[0];
  const beaP = await person("jo", bea?.id ?? "");
  check("someone who blocked the member is only the member's own contact: no Merlin status, no way to message, no hint", beaP.who?.rel === "contact" && beaP.who.member === null && !/Merlin/.test(K.statusOf(beaP.who)) && !/Merlin|block/i.test(bea.status), beaP.who);
  check("someone who keeps out of the directory is nowhere for a member who does not know them", !names(await all("go")).includes("Hidemade") && !joAll.includes("Hidemade"));
  check("...and a person's page can't be opened by guessing their public id", names(await W.w2Person(X.TOK("jo"), `u${pub("mem_hana")}`)) === '{"none":true}' && names(await W.w2Person(X.TOK("jo"), `u${pub("mem_rex")}`)) === '{"none":true}' && names(await W.w2Person(X.TOK("jo"), `u${pub("mem_bea")}`)) === '{"none":true}');
  const hal1 = (await search("jo", "Hal Keep")).people[0];
  const halP = await person("jo", hal1?.id ?? "");
  check("...and in the member's own file they are only the member's own contact, with nothing of Merlin", ["contact", "quiet"].includes(halP.who?.rel) && halP.who.member === null && !/Merlin/.test(hal1.status), halP.who);
  check("another member's contacts are never in an answer", !names(await all("none")).includes("Salemade") && !names(await all("li")).includes("Quietmade"));
  const fr = await home("free");
  const lock = await company("free", X.CO.locked);
  const frAll = names(await all("free")) + names(lock) + names(await search("free", "Lock")) + names(await search("free", "lo.example"));
  check("a locked company is described, never named, and nobody on the way into it is", !frAll.includes("Secretqa") && !frAll.includes('"lo.example"') && lock.locked && !lock.ways.length && !lock.decider, lock);
  check("...its page is counted, not hidden", fr.locked > 0 && fr.lockedIds.length > 0);
  const lockP = (await search("free", "Friendmade")).people[0];
  check("...and the member's own contact there says no company", !!lockP && !names(await person("free", lockP.id)).includes("Secretqa"));
  check("no internal id leaves the server", !/"(c_[a-z]{2}|mem_[a-z]+|e_[a-z_]+)"/.test(joAll + frAll), /"(c_[a-z]{2}|mem_[a-z]+|e_[a-z_]+)"/.exec(joAll + frAll)?.[0]);
  check("nothing anywhere counts who gives and who gets", !/gave|given|owed|received|tally/i.test(joAll));

  /* ---------- asks ---------- */
  console.log("\nAsks that wait, and ones that can't");
  const ask = async (co: string, route: string) => {
    await Ways.wayAct(X.TOK("jo"), pub(co), { do: "go", route });
    await Ways.wayAct(X.TOK("jo"), pub(co), { do: "step", step: 1, answer: "sent", week: true });
  };
  await ask(X.CO.juniper, jun.ways.find((x) => x.who.first === "Dana")!.route);
  const jun2 = await company("jo", X.CO.juniper);
  check("asked: Dana reads Asked at Juniper", jun2.ways.find((x) => x.who.first === "Dana")?.asked === true, jun2.ways);
  const hal2 = await company("jo", X.CO.halcyon);
  check("...and at Halcyon the page knows Dana still has an open ask", hal2.ways[0].who.asked?.company === pub(X.CO.juniper) && !hal2.ways[0].asked);
  check("...and it waits in the list", (await list("jo", "wait")).waiting.some((x) => x.kind === "ask" && x.who?.first === "Dana"));
  await T.mutate((s) => {
    for (const p of Object.values((s as unknown as { routes: Record<string, Record<string, { log: { k: string; at: string }[] }>> }).routes.mem_jo)) for (const l of p.log) l.at = X.ago(9);
  });
  const quiet = (await list("jo", "wait")).waiting.find((x) => x.kind === "ask");
  check("nine days on: another way is the better next step", quiet?.quiet === true && (await company("jo", X.CO.juniper)).ways[0].who.first === "Uma", quiet);
  await ask(X.CO.halcyon, hal.ways[0].route);
  await Ways.wayAct(X.TOK("jo"), pub(X.CO.halcyon), { do: "step", step: 2, answer: "cant" });
  const hal3 = await company("jo", X.CO.halcyon);
  check("Dana can't help there: gone from the ways in, and nothing says so", !hal3.ways.some((x) => x.who.first === "Dana") && !/can't help|said no|declin/i.test(names(hal3)), hal3.ways);

  /* ---------- the map ---------- */
  console.log("\nThe map");
  const map = (await W.w2Map(X.TOK("jo"))) as MapV;
  check("within its limits, with how many more", map.people.filter((p) => !p.isNew).length <= K.W2_MAP_PEOPLE && map.companies.length <= K.W2_MAP_COS && map.more.companies >= 0);
  check("every line on it ends at someone on it", map.companies.every((c) => c.via.every((v) => map.people.some((p) => p.id === v))));

  /* ---------- Claude ---------- */
  console.log("\nWhat the member's own Claude found");
  const mem = (await t.memberForToken(X.TOK("jo")))!;
  const entry = (name: string, company: string, more: object = {}) => ({ company, person_name: name, person_title: "COO", relationship: "introduced you before", emails: 9, last_contact: X.ago(100).slice(0, 10), both_ways: true, ...more });
  const before = await P.pathsView(X.TOK("jo"));
  const direct = await G.saveFromClaude(mem, [entry("Direct Savemade", "lu.example")] as never);
  check("saved outside this flow: in at once, as before", !("waiting" in (direct as object)) && names((await loadS()).network?.mem_jo?.claude).includes("Direct Savemade"), direct);
  await W.w2Ask(X.TOK("jo"));
  const held = (await G.saveFromClaude(mem, [entry("Kit Foundmade", "no.example"), entry("Lee Foundmade", "ce.example"), entry("Sly Foundmade", "lo.example")] as never)) as { waiting?: number };
  check("asked from Warm paths: the people wait", held.waiting === 3, held);
  const h2 = await home("jo");
  check("...and count nowhere until kept", h2.found === 3 && !names((await loadS()).network?.mem_jo?.claude).includes("Foundmade") && !(await search("jo", "Foundmade")).people.length && names(await P.pathsView(X.TOK("jo"))).length >= names(before).length - 1 && !names(await P.pathsView(X.TOK("jo"))).includes("Foundmade"));
  const found = (await W.w2Found(X.TOK("jo"))) as { by: string | null; list: import("../lib/paths/warm2Core.ts").W2Found[] };
  check("...the list says who and how, and never names a locked company", found.list.length === 3 && found.list.some((x) => x.rel === "Introduced you before") && found.by === null && !names(found).includes("Secretqa"), found);
  check("a message's words are refused, waiting or not", await G.saveFromClaude(mem, [{ ...entry("Bo Foundmade", "no.example"), snippet: "Hi, thanks for the call" }] as never).then(() => false, () => true));
  check("nobody else can keep or see them", ((await W.w2Found(X.TOK("li"))) as { list: unknown[] }).list.length === 0 && (await W.w2Keep(X.TOK("li"), found.list.map((x) => x.id), found.list.map((x) => x.id))).kept === 0);
  const kept = await W.w2Keep(X.TOK("jo"), found.list.filter((x) => x.name.startsWith("Kit")).map((x) => x.id), found.list.map((x) => x.id));
  const after = await loadS();
  check("kept: Kit counts, the rest are gone and nothing of them stays", kept.kept === 1 && names(after.network?.mem_jo?.claude).includes("Kit Foundmade") && !names(after).includes("Lee Foundmade") && !names(after).includes("Sly Foundmade") && !after.network?.mem_jo?.waiting, kept);
  check("...and Kit is found by name", (await search("jo", "Kit Found")).people.length === 1);
  const later = await G.saveFromClaude(mem, [entry("Max Aftermade", "no.example")] as never);
  check("after the Keep, a save is in at once again", !("waiting" in (later as object)), later);

  /* ---------- who knows whom, and whose contact this is ---------- */
  console.log("\nOnly proven ties, and Is this your contact?");
  const bright = await company("jo", X.CO.brightline);
  check("a large employer is not a tie: Marcus works where Theo has a seat, and is no way into Theo's other clients", !bright.ways.some((w) => w.who.first === "Marcus") && bright.co.zone === "find", bright.ways);
  const everyCo = await Promise.all(Object.values(X.CO).map((id) => company("jo", id)));
  const said = everyCo.flatMap((c) => c.ways ?? []);
  check("each person the member knows is their own way in, once a company, and none is said to know another of them", said.length > 5 && said.every((w) => !said.some((o) => o.who.id !== w.who.id && w.there.includes(o.who.first))), said.map((w) => w.there));
  check("who is in the seat now is caught up with, in the one engine's note, never asked for an introduction", said.filter((w) => w.peer).length >= 3 && said.filter((w) => w.peer).every((w) => /[Hh]ow is it going/.test(w.note?.body ?? "") && !/introduc|who (decides|leads)|right person/i.test(w.note!.body)), said.filter((w) => w.peer).map((w) => w.note?.body));
  const asks = async () => ((await P.knownView(X.TOK("go"))) as { asks?: import("../lib/paths/types.ts").SameAsk[] }).asks ?? [];
  const q = (await asks()).find((a) => a.name === "Theo Marsmade");
  const theoOf = async () => (await search("go", "Theo Mars")).people[0];
  const t0 = await person("go", (await theoOf()).id);
  check("a contact with the same name only: asked about, and until then Theo is someone new with no email said", !!q && q.options.length === 1 && t0.who.rel === "new" && !t0.who.email, { q, who: t0.who });
  await P.setSame(X.TOK("go"), q!.seats[0], q!.options[0].token, false);
  check("...a page still open on them reads as the contact they are now", (await person("go", t0.who.id)).who.rel === "known");
  const t1 = await person("go", (await theoOf()).id);
  check("...yes: known, with the address, and the companies they open are the member's own ways in", t1.who.rel === "known" && t1.who.email === "theo.m@home.example" && !(await asks()).some((a) => a.name === "Theo Marsmade") && (await company("go", X.CO.brightline)).ways.some((w) => w.who.first === "Theo"), t1.who);

  /* ---------- a week, only from here ---------- */
  console.log("\nFollow up in a week, only for what went out from Warm paths");
  const Pipe = await import("../lib/pipeline.ts");
  const dueOf = async (k: string, id: string) => (await t.loadState()).pipeline?.[`mem_${k}`]?.entries.find((e: { companyId: string }) => e.companyId === id)?.due;
  const now = Date.now();
  const sent = (k: string, id: string, x: object) => t.perform(X.TOK(k), { type: "pipeline.sent", companyId: pub(id), from: "network", channel: "email", to: { name: "Noor Made" }, ...x } as never, "http://localhost");
  await sent("li", X.CO.fernhill, { week: true });
  await sent("li", X.CO.juniper, {});
  await sent("li", X.CO.cedarrow, { week: true, intro: true });
  check("from Warm paths: a week on", (await dueOf("li", X.CO.fernhill)) === Pipe.addBusinessDays(now, 5) && (await dueOf("li", X.CO.cedarrow)) === Pipe.addBusinessDays(now, 5), await dueOf("li", X.CO.fernhill));
  check("from anywhere else: 3 business days, as before", (await dueOf("li", X.CO.juniper)) === Pipe.addBusinessDays(now, 3), await dueOf("li", X.CO.juniper));

  const jt = (await t.loadState()) as unknown as { routes: Record<string, Record<string, { week?: true }>> };
  check("the plan at a company asked from here checks back in a week too", Object.values(jt.routes.mem_jo ?? {}).some((r) => r.week === true));

  /* ---------- what an audit of real companies found ---------- */
  console.log("\nThe audit's rules");
  const auAll = async () => names([await home("au"), ...(await Promise.all(["now", "keep", "find", "wait"].map((l) => list("au", l)))), await W.w2Map(X.TOK("au")), ...(await Promise.all(Object.values(X.CO).map((id) => company("au", id))))]);
  const au = await home("au");
  const auHal = await company("au", X.CO.halcyon);
  check("an unanswered invite is no way in: Ruth decides at Halcyon and is on none of its ways", auHal.ways.length === 1 && auHal.ways[0].who.first === "Dana" && !(await search("au", "Ruth")).people.length, auHal.ways.map((w) => w.who.name));
  const auTheo = (await search("au", "Theo Mars")).people[0];
  check("...nor an introducer: Theo is still someone new, and Brightline has no way in", (await person("au", auTheo.id)).who.rel === "new" && !(await company("au", X.CO.brightline)).ways.length, auTheo);
  check("...and neither is counted", au.known === 5, au.known);
  const fern = await company("au", X.CO.fernhill);
  const noor = fern.ways[0];
  check("a connection never in touch: shown with the year, greeted first, asked for nothing", noor.who.proof === "Connected since 2023" && !noor.who.met && noor.hello === true && K.wayStep(noor, true)?.label === "Say hello" && !/introduc|right person|who (decides|leads)/i.test(noor.note?.body ?? "x introduc"), noor);
  check("...and never called known or warm, on their page or the company's", !/know|warm/i.test(K.companyHead(fern) + K.waysTitle(fern) + K.personHead(await person("au", noor.who.id))), [K.companyHead(fern), K.waysTitle(fern), K.personHead(await person("au", noor.who.id))]);
  const auDana = await person("au", (await search("au", "dana whit")).people[0].id);
  const seatAt = Object.fromEntries(auDana.cos.map((c) => [c.co.name, c.way.there]));
  check("someone met with seats at several companies: their own path at each, and a past one is held a seat there", seatAt["Halcyon Freight"] === "works there" && seatAt["Juniper Grid"] === "held a seat there" && seatAt["Cedarrow"] === "held a seat there", seatAt);
  for (const id of [X.CO.juniper, X.CO.cedarrow]) check("...and the company's page says the same, with nobody in between", (await company("au", id)).ways.some((w) => w.who.first === "Dana" && w.there === "held a seat there"), (await company("au", id)).ways.map((w) => w.there));
  // Owner, Dec 23, 2026: a COO decides at a company of up to 200 people; a seat with no dates is past, and its holder still a peer.
  const salt = await company("au", X.CO.salt);
  const off = await company("au", X.CO.off);
  const at = (c: Co, f: string) => c.ways.find((w) => w.who.first === f);
  check("the COO decides at a company of 51 to 200", at(salt, "Cory")?.decides === true && at(salt, "Cory")?.there === "decides there", salt.ways.map((w) => [w.who.first, w.there]));
  check("...and not at one of 5,001 to 10,000", at(off, "Odell")?.decides === false && at(off, "Odell")?.there === "works there", off.ways.map((w) => [w.who.first, w.there]));
  const vera = at(salt, "Vera");
  check("a seat with no dates: held a seat there, never now", vera?.there === "held a seat there" && !/\bnow\b|works (there|with)/i.test(names([vera.there, vera.note, K.companyHead({ ...salt, ways: [vera] })])), vera);
  check("...and Vera is a peer: caught up with, never asked for an introduction", vera?.peer === true && K.wayStep(vera)?.kind === "catchup" && !!vera.note && !/introduc|right person|who (decides|leads)/i.test(vera.note.body), vera);
  const auMap = (await W.w2Map(X.TOK("au"))) as MapV;
  const saltAt = auMap.companies.find((c) => c.id === pub(X.CO.salt));
  check("...and on the map both have a tie of their own, a solid line", ["Cory", "Vera"].every((f) => saltAt?.via.includes(at(salt, f)!.who.id)) && !saltAt!.far.length, saltAt);
  await Ways.wayAct(X.TOK("au"), pub(X.CO.fernhill), { do: "go", route: noor.route });
  await Ways.wayAct(X.TOK("au"), pub(X.CO.fernhill), { do: "step", step: 1, answer: "sent", week: true });
  const auLog = (await t.loadState()).pipeline?.mem_au;
  check("a hello is kept as written to her, never as an ask for an introduction", auLog?.entries[0]?.to?.name === "Noor Salemade" && auLog.entries[0].stage === "sent" && !auLog.entries[0].introId && !auLog.intros.length, auLog);
  const wroteP = await person("au", noor.who.id);
  const wroteC = await company("au", X.CO.fernhill);
  check("a note sent: their page and the company's say follow up, never a first note", !!wroteP.who.wrote && /^You wrote to Noor/.test(K.personHead(wroteP)) && K.wayStep(wroteC.ways[0], true)?.label === "Sent" && !/say hello/i.test(K.personHead(wroteP) + K.companyHead(wroteC)), [wroteP.who.wrote, K.personHead(wroteP), K.companyHead(wroteC)]);
  check("...and what waits says they wrote, not asked", (await home("au")).rows.find((r) => r.k === "wait")?.line === "You wrote to Noor", (await home("au")).rows);
  check("...on the home page and the lists too", [...(await home("au")).cards, ...(await list("au", "keep")).cards].filter((c) => c.way?.who.first === "Noor").every((c) => K.wayStep(c.way!)?.label === "Sent"));
  await T.mutate((s) => {
    for (const p of Object.values((s as unknown as { routes: Record<string, Record<string, { log: { at: string }[] }>> }).routes.mem_au)) for (const l of p.log) l.at = X.ago(9);
  });
  check("...nine days on the company's page asks for the follow-up", K.wayStep((await company("au", X.CO.fernhill)).ways[0], true)?.kind === "follow", (await company("au", X.CO.fernhill)).ways[0]);
  // "No reply yet" said there: the step says a nudge is drafted, so it carries it, and the page offers the follow-up.
  const nr = await Ways.wayAct(X.TOK("au"), pub(X.CO.fernhill), { do: "step", step: 2, answer: "noreply" });
  const nrStep = nr.view.plan?.current?.steps.find((x) => x.n === 2);
  check("No reply yet: a nudge is said to be drafted only when the step carries one, and the page offers the follow-up", /^Merlin (drafted|reminds)/.test(nr.message) && !!nrStep && /drafted/i.test(nr.message + JSON.stringify(nr.view.plan!.log)) === !!nrStep.nudge?.body && K.wayStep((await company("au", X.CO.fernhill)).ways[0], true)?.kind === "follow", [nr.message, nrStep]);
  check("a page's heading saved as a person decides nothing: no decision maker is said, and no note to them is offered", fern.decider === null && fern.direct === null, [fern.decider, fern.direct]);
  check("...and is nowhere by name", !/Tool Catalog/.test((await auAll()) + joAll) && !(await search("au", "Tool Catalog")).people.length && !(await search("jo", "Tool Catalog")).people.length);

  /* ---------- which app found them, and what adding them opens ---------- */
  {
  console.log("\nWhich app found them, and what adding them opens");
  type Net = { asked?: string; waiting?: { by?: string; at: string; saves: string[]; companies: Record<string, unknown> }; claude?: { named: { id: string; at: string }[] } };
  const net = async (k: string) => ((await loadS()).network as unknown as Record<string, Net>)?.[`mem_${k}`];
  const li = (await t.memberForToken(X.TOK("li")))!;
  const nora = (name: string, company: string) => entry(name, company, { relationship: "client" });
  await W.w2Ask(X.TOK("li"));
  await G.saveFromClaude(li, [nora("Renee Oduya", "br.example")] as never, Date.now(), "chatgpt");
  const one = await home("li");
  check("ChatGPT found them: the card names it", one.found === 1 && one.foundBy === "chatgpt" && K.foundHead(one.found, one.foundBy) === "ChatGPT found 1 person you know." && names(one.foundNames) === '["Renee Oduya"]', [one.found, one.foundBy]);
  await G.saveFromClaude(li, [nora("Greta Lindmoor", "no-such-company.example")] as never, Date.now(), "claude");
  check("...a save by Claude that brought nobody changes nothing", (await home("li")).foundBy === "chatgpt");
  await G.saveFromClaude(li, [nora("Theo Grantham", "wr.example")] as never, Date.now(), "claude");
  const two = await home("li");
  check("both apps found some: neither is named", two.found === 2 && two.foundBy === null && K.foundHead(two.found, two.foundBy) === "2 people you know." && !(await net("li")).waiting?.by, two.foundBy);
  await G.saveFromClaude(li, [nora("Ines Farrowby", "pi.example")] as never, Date.now(), "chatgpt");
  check("...and never again until those are settled", (await home("li")).foundBy === null);
  await T.mutate((s) => void ((s.network as unknown as Record<string, Net>).mem_li.waiting = undefined));
  await G.saveFromClaude(li, [nora("Renee Oduya", "br.example"), nora("Theo Grantham", "wr.example"), nora("Colin Hartmere", "ha.example"), nora("Ines Farrowby", "pi.example")] as never, Date.now(), "claude");
  check("a fresh start: Claude is named", (await home("li")).foundBy === "claude");
  const all = Object.values(X.CO);
  const waysOf = async () => new Map(await Promise.all(all.map(async (id) => [id, ((await company("li", id)).ways ?? []).filter((w) => w.who.rel !== "new" && w.who.rel !== "requested").length] as const)));
  const [b0, z0] = [await waysOf(), (await home("li")).now];
  const four = ((await W.w2Found(X.TOK("li"))) as { list: { id: string; name: string }[] }).list;
  const added = await W.w2Keep(X.TOK("li"), four.map((x) => x.id), four.map((x) => x.id));
  const a0 = await waysOf();
  const opened = all.filter((id) => !b0.get(id) && a0.get(id));
  check("the number is a true before and after: Halcyon had a way in already and is not counted", b0.get(X.CO.halcyon)! > 0 && added.kept === 4 && added.n === opened.length && added.n >= 1 && added.cos.slice().sort().join() === opened.map(pub).sort().join(), { n: added.n, opened, cos: added.cos });
  const newMap = (await W.w2Map(X.TOK("li"), undefined, { people: added.people, cos: added.cos })) as MapV;
  check("Explore network goes to the map: all four and every company they opened are on it, and stand out", added.show === "map" && four.every((x) => newMap.people.some((p) => p.name === x.name && newMap.lit!.people.includes(p.id))) && newMap.lit!.companies.slice().sort().join() === added.cos.slice().sort().join() && added.cos.every((id) => !!newMap.companies.find((c) => c.id === id)?.name), [added, newMap.lit]);
  check("...the usual map marks nobody", ((await W.w2Map(X.TOK("li"))) as MapV).lit === undefined);
  const others = (await W.w2Map(X.TOK("jo"), undefined, { people: added.people, cos: [pub(X.CO.locked), "x"] })) as MapV;
  check("...and another member's ids put nobody on a map, and name nothing", !four.some((x) => names(others).includes(x.name)) && !names(await W.w2Map(X.TOK("free"), undefined, { people: added.people, cos: Object.values(X.CO).map(pub) })).includes("Secretqa"), others.lit);
  check("...and the list has them too", (await home("li")).now === z0 + newMap.companies.filter((c) => c.zone === "go" && added.cos.includes(c.id)).length, z0);
  check("...in the owner's words", K.addedHead(added) === `You can reach ${added.n} more ${added.n === 1 ? "company" : "companies"}.` && !/keep|kept|check|warm path/i.test(K.addedHead(added) + added.message + K.foundTab(4, "claude") + K.foundHead(4, "claude")));
  const redo = await W.w2Keep(X.TOK("li"), four.map((x) => x.id), []);
  check("a second tap adds nobody twice and claims nothing", redo.kept === 0 && redo.n === 0 && redo.message === "Nobody was added.", redo);
  await W.w2Ask(X.TOK("li"));
  await G.saveFromClaude(li, [nora("Hugo Palmerly", "ma.example"), nora("Leah Novakel", "ti.example")] as never, Date.now(), "claude");
  const onIt = async () => ((await W.w2Found(X.TOK("li"))) as { list: { id: string; name: string }[] }).list;
  // The sheet is open with two on it; their Claude saves two more; then they tap.
  const open2 = await onIt();
  await G.saveFromClaude(li, [nora("Greta Lindmoor", "ma.example"), nora("Tomas Reedham", "ha.example")] as never, Date.now(), "claude");
  const part = await W.w2Keep(X.TOK("li"), open2.filter((x) => x.name.startsWith("Hugo")).map((x) => x.id), open2.map((x) => x.id));
  const wait2 = await onIt();
  check("saved while the sheet was open: nobody is dropped unseen, and the card comes back for them", part.kept === 1 && part.left === 0 && wait2.map((x) => x.name).sort().join() === "Greta Lindmoor,Tomas Reedham" && (await home("li")).found === 2 && (await home("li")).foundBy === "claude" && !names(await loadS()).includes("Novakel"), [part, wait2]);
  await G.saveFromClaude(li, [nora("Owen Blakemoor", "ti.example")] as never, Date.now(), "claude");
  check("...and what their app still finds waits too", (await onIt()).length === 3);
  const old = await W.w2Keep(X.TOK("li"), [], undefined);
  check("...a page opened before this says only who to add: nobody else is dropped", old.kept === 0 && (await onIt()).length === 3);
  const gone = await W.w2Keep(X.TOK("li"), [], (await onIt()).map((x) => x.id));
  check("all removed: nobody is added and nothing of them stays", gone.kept === 0 && gone.n === 0 && gone.message === "Nobody was added." && !/Lindmoor|Reedham|Blakemoor/.test(names(await loadS())) && !(await net("li")).waiting, gone);
  await W.w2Ask(X.TOK("li"));
  await G.saveFromClaude(li, [nora("Silas Wexcombe", "ti.example"), nora("Leah Novakel", "br.example")] as never, Date.now(), "claude");
  const { CLAUDE_NEW_DAILY } = await import("../lib/google/types.ts");
  const was = (await net("li")).claude!.named;
  await T.mutate((s) => void ((s.network as unknown as Record<string, Net>).mem_li.claude!.named = Array.from({ length: CLAUDE_NEW_DAILY }, (_, k) => ({ id: was[k]?.id ?? `c_x${k}`, at: new Date().toISOString() }))));
  const over = await W.w2Keep(X.TOK("li"), ((await W.w2Found(X.TOK("li"))) as { list: { id: string }[] }).list.map((x) => x.id), []);
  check("past the day's limit: one waits for tomorrow, and still under Claude's name", over.kept === 1 && over.left === 1 && over.message === "Added 1 person. The other 1 can be added tomorrow." && (await home("li")).found === 1 && (await home("li")).foundBy === "claude", over);
  const free = (await t.memberForToken(X.TOK("free")))!;
  await W.w2Ask(X.TOK("free"));
  await G.saveFromClaude(free, [nora("Sly Foundmade", "lo.example"), nora("Maya Chenowell", "br.example")] as never, Date.now(), "claude");
  const sly = ((await W.w2Found(X.TOK("free"))) as { list: { id: string; company: string | null }[] }).list;
  const shut = await W.w2Keep(X.TOK("free"), sly.map((x) => x.id), sly.map((x) => x.id));
  const shutMap = (await W.w2Map(X.TOK("free"), undefined, { people: shut.people, cos: shut.cos })) as MapV;
  const on = shutMap.companies.filter((c) => shut.cos.includes(c.id));
  const named = on.filter((c) => c.name).map((c) => c.name);
  const dark = on.filter((c) => !c.name);
  const dim = all.filter((id) => dark.some((c) => c.id === pub(id))).map((id) => X.seed.companies.find((c) => c.id === id)!.fields.name);
  check("Free: a company that had a way in held back is not counted again, one still locked is counted and never named, with nobody drawn to it", sly.every((x) => x.company === null) && shut.show === "map" && shut.n === 2 && dark.length === 1 && dark[0].via.length === 0 && !new RegExp(["Secretqa", "Sly", ...dim].join("|")).test(names(shut)) && !names(shutMap).includes(dim[0] ?? "") && dim.length === 1, [shut, shutMap.companies, shutMap.people, dim]);
  }

  /* ---------- nothing of it reaches a pod or a message ---------- */
  const { readdirSync, statSync } = await import("node:fs");
  const files = (d: string): string[] => readdirSync(d).flatMap((f) => ((p) => (statSync(p).isDirectory() ? files(p) : [p]))(path.join(d, f)));
  const users = files("lib").concat(files("app")).filter((f) => /\.tsx?$/.test(f) && /paths\/warm2"/.test(readFileSync(f, "utf8")));
  check("only Warm paths' own route reads it: never an email, Slack, a webhook, the connector or a pod", users.join() === "app/api/paths/route.ts", users);
  const src = ["lib/paths/warm2.ts", "app/post/ui3/warm2/data.ts", "app/post/ui3/warm2/Warm2.tsx", "app/post/ui3/warm2/Notes.tsx"].map((f) => readFileSync(f, "utf8")).join("\n");
  check("nothing it reads is written to a log", !/console\./.test(src));

  async function loadS() {
    return t.loadState();
  }
}
main()
  .catch((e) => (failed++, console.error(e)))
  .finally(() => {
    rmSync(dir, { recursive: true, force: true });
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  });
