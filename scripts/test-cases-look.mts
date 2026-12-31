/**
 * What the owner saw on Dec 31, 2026, on case studies made before the two-page look, and what came of it (RN_CASES, RN_CASE_TALK).
 *
 *   npx tsx scripts/test-cases-look.mts        LOOK_PORT for the served part, SHOTS_DIR for pictures, LOOK_SKIP_SERVED=1 without it
 *
 *  1. A quarter, a month, a year or a week is when, never a number before and after.
 *  2. A blank in brackets: not ready, on no link, PDF or card, and Merlin names the line.
 *  3. The title under the member's name never says who else held the seat.
 *  4. Short labels and their sentences are a list; every word is kept.
 *  5. Approve it, with Undo; a link approves; an unfinished page can't be approved.
 *  6. The member's own visit is noted and not counted; a private window is a reader.
 *  7. The form behind Talk to them: kept as a lead, tied to its link and their deal, told once.
 *  8. The admin-only count of what ran before its day.
 *  9. Words in square brackets are the member's unless Merlin asked for them, and a blank never closes a link already sent.
 * 10. A hidden client: every name the case ever had is out of its words, on every page and link. Shown, nothing is rewritten.
 * 11. Two names are one client only by the same website or the same company record.
 * 12. A number beside one date is never called what it came to.
 * Nothing saved is rewritten by reading it. Every name here is made up.
 */
import fs from "node:fs";
import path from "node:path";
import { LABELS, OLD_CASES } from "./caseRig.mts";
import { DAY, WEB, catchLog, check, count, findPlaywright, newDir, ownEnv, refused, say, shotsDir, startApp, tok, writeData } from "./pulseRig.mts";

const VERA = "mem_vera";
const V = tok("vera");
const NOW = Date.now();
const iso = (ms: number) => new Date(ms).toISOString();
const id = (part: string) => OLD_CASES.find((c) => c.id.startsWith(`ec_${part}`))!.id;
const DEAL = { id: "pe_copper", companyId: "c_copper", stage: "sent", channel: "email", to: { name: "Marcus Bell" }, source: "app", dates: { sent: iso(NOW - 3 * DAY) }, via: { sent: "hand" }, due: null, follow: 0, lastOut: iso(NOW - 3 * DAY), seen: {}, notes: [], log: [], createdAt: iso(NOW - 3 * DAY), updatedAt: iso(NOW - 3 * DAY) };
const more = (who: string) => ({ evidence: { [who]: structuredClone(OLD_CASES) }, pipeline: { [who]: { entries: [structuredClone(DEAL)], intros: [] } } });
const text = (x: unknown) => JSON.stringify(x);

async function inProcess() {
  const dir = newDir("cases-look");
  writeData(dir, more(VERA));
  ownEnv(dir);
  Object.assign(process.env, { RN_CASES: "1", RN_CASE_TALK: "1" });
  catchLog();
  const T = await import("../lib/table");
  const S = await import("../lib/cases/store");
  const P = await import("../lib/cases/paper");
  const CS = await import("../lib/caseShare/store");
  const saved = () => (JSON.parse(fs.readFileSync(path.join(dir, "intel.json"), "utf8")) as { evidence: Record<string, unknown[]> }).evidence[VERA];
  const me = { name: "Vera Tran", email: "vera.pulserig@example.com" };
  const row = async (part: string) => (await S.listCases(V)).cases.find((c) => c.id === id(part))!;
  const doc = async (part: string) => P.paperOf((await row(part)).c, { me, named: (await row(part)).c.clientNamed } as never);

  say("\n1. When, and how much");
  const one = await doc("one");
  check("the headline is the change alone", /^Quarterly sales value up 33\.5%$/.test(one.head), one.head);
  check("  its box: the change, and Q1 to Q3 2026 as the time", one.nums.length === 1 && /33\.5%/.test(text(one.nums[0])) && !one.nums[0].before && !/^Q[1-4]/.test(one.nums[0].after) && one.nums[0].when === "Q1 to Q3 2026", one.nums);
  const dated = await doc("dated");
  check("dated money: the big number is the value alone, the dates beside it", dated.nums[0].before === "$8.28M" && dated.nums[0].after === "$11.93M" && dated.nums[0].was === "in late June" && dated.nums[0].when === "by Nov 28, 2022", dated.nums[0]);
  check("  “a $34.0M peak in late August” is $34.0M", dated.nums[1].before === "$12.1M" && dated.nums[1].after === "$34.0M", dated.nums[1]);
  const D = await import("../lib/evidence/draft");
  const F = P.paperOf;
  for (const [t, want] of [
    ["Revenue grew 40% from 2024 to 2025", ["", "", "2024 to 2025"]], ["Bookings up 20% from week 1 to week 6", ["", "", "week 1 to week 6"]], ["Pipeline up $2M from Jan 5 to Mar 30", ["", "", "Jan 5 to Mar 30"]], ["Leads doubled from H1 to H2 2025", ["", "", "H1 to H2 2025"]],
    ["Closed $4.2M from March 2025 to Sept 2025", ["", "", "March 2025 to Sept 2025"]], ["Revenue went from $40K to $95K", ["$40K", "$95K", undefined]], ["Win rate went from 12% to 31%", ["12%", "31%", undefined]], ["Sales cycle went from 6 months to 3 weeks", ["6 months", "3 weeks", undefined]],
    ["Revenue grew from $1.2M in 2023 to $2.4M in 2025", ["$1.2M", "$2.4M", "in 2025"]], ["Team from 2 reps to 9 reps in 6 months", ["2 reps", "9 reps", "in 6 months"]],
  ] as const) {
    const o = D.parseOutcomes(t).outcomes;
    const n = F({ ...OLD_CASES[5], outcomes: o } as never, { me, named: true } as never).nums[0];
    check(`  “${t}”`, n && text([n.before ?? "", n.change ? "" : n.after, n.when]) === text(want), n);
  }
  const none = await doc("none");
  check("no number: the headline says what was done, not the title twice", /sales process/i.test(none.head) && !/^Fractional/.test(none.head), none.head);

  say("\n2. A blank in brackets");
  const b = await row("blank");
  check("not ready, and Merlin names the line and its blank", b.at === "check" && b.blank?.part === "built" && b.blank.text === "[add your own part]", b);
  check("  no link", !!(await refused(CS.createLink(V, { caseId: b.id, to: { name: "Marcus Bell" }, name: "Marcus Bell" }))));
  check("  no PDF", !!(await refused(S.pdfOf(V, b.id))));
  check("  not approved", !!(await refused(S.approveStudy(V, b.id, true))));
  const { proofItem } = (await import("../lib/evidence/store")) as unknown as { proofItem?: unknown };
  void proofItem;
  const done = await S.saveStudy(V, { id: b.id, built: "Wrote the sales process. Hired the first rep. Ran the Tuesday deal review." });
  check("  filled in: nothing is left to finish, and one tap makes it ready", !done.blank && (done.at === "ready" || (await S.readyStudy(V, b.id)).at === "ready"), done);

  say("\n3. The title, and 4. the list");
  check("who else held the seat is not on the page", one.role === "Placed the Fractional Sales Director" && !/Whitfield|held by/.test(text(one)), one.role);
  const list = [...(one.list ?? []), ...(one.more ?? [])];
  check("six labels on page one, the rest on page two, every word there", one.list?.length === 6 && one.more?.length === 2 && one.pages === 2 && list.map((x) => `${x.name}. ${x.detail}`).join(" ") === LABELS.join(" "), { list: one.list, more: one.more });
  check("sentences stay sentences", !(await doc("none")).list?.length && !(await doc("long")).list?.length);
  check("reading rewrites nothing", text(saved().filter((c) => (c as { id: string }).id !== b.id)) === text(OLD_CASES.filter((c) => c.id !== b.id)));

  say("\n   What the member approves is what a buyer reads");
  const buyer = async (part: string) => ((seed, s) => S.paperFor(seed, s, (seed.members.find((m) => m.id === VERA) ?? s.members.find((m) => m.id === VERA))!, s.evidence![VERA].find((c) => c.id === id(part))!))(await T.loadSeed(), await T.loadState());
  const page1 = (d: Awaited<ReturnType<typeof doc>>) => text([d.head, d.role, d.nums, d.sit, d.built, d.list, d.quote]);
  for (const c of OLD_CASES.filter((x) => x.id !== b.id)) {
    const part = c.id.split("_")[1].replace(/0+\d*$/, "");
    check(`  ${part}: the same page on both sides`, page1(await doc(part)) === page1(await buyer(part)), [(await doc(part)).head, (await buyer(part)).head]);
  }
  check("  a page with a number leads with it", /went from \$8\.28M to \$11\.93M$/.test(dated.head), dated.head);
  const old = (more: object) => P.paperOf({ ...OLD_CASES[2], ...more } as never, { me, named: true } as never).head;
  check("  with none, the title they gave it leads, and one that is only their role never does", old({ title: "A sales team with a plan" }) === "A sales team with a plan" && old({}) === "Wrote the sales process", [old({ title: "A sales team with a plan" }), old({})]);
  await S.nameClient(V, id("dated"), true);
  await S.readyStudy(V, id("dated"));
  const kept = saved().find((c) => (c as { id: string }).id === id("dated")) as { title: string };
  check("  read again and confirmed: the same page, and the title on file is theirs", (await doc("dated")).head === dated.head && (await buyer("dated")).head === dated.head && kept.title === "A sales team with a plan", [(await doc("dated")).head, kept.title]);

  say("\n5. Approve it");
  check("not approved until the member says so", !(await row("quiet")).approved);
  check("  one tap, kept", (await S.approveStudy(V, id("quiet"), true)).approved && (await row("quiet")).approved);
  check("  a change after it keeps it approved", (await S.saveStudy(V, { id: id("quiet"), role: "Fractional CRO", titled: true })).approved);
  check("  Undo", !(await S.approveStudy(V, id("quiet"), false)).approved);
  await T.tableInternals.mutate((s) => void (s.evidence![VERA].find((c) => c.id === id("long"))!.clientSite = "larkfield.example"));
  const late = S.nameClient(V, id("long"), true);
  while (!(await T.loadState()).evidence![VERA].find((c) => c.id === id("long"))!.page?.asked) await new Promise((r) => setImmediate(r));
  const [quick, slow] = [await S.approveStudy(V, id("long"), true), await late];
  check("  approved while Merlin reads the client's website: the late answer still says approved", quick.approved && slow.approved, [quick.approved, slow.approved]);
  const link = await CS.createLink(V, { caseId: id("dated"), name: "Marcus Bell", email: "marcus@coppervale.example", company: "Coppervale Health" }, { origin: "https://post.example.com" });
  check("  a link approves it", (await row("dated")).approved);

  say("\n6. Whose visit counts");
  const token = link.url!.split("/c/")[1];
  const open = (o: { memberToken?: string; own?: string; cookie?: string }, at = NOW) => CS.recordBeacon({ token, events: [{ t: "open" }], cookie: null, memberToken: null, ua: WEB, ...o } as never, at);
  const mine = await open({ memberToken: V });
  const seen = (await CS.listLinks(V, id("dated"))).links[0];
  check("the member's own visit: not counted, and the row knows", text(mine.body).includes('"own":true') && seen.opens === 0 && !!seen.ownAt, seen);
  await open({ own: mine.own }, NOW + 1000);
  check("  signed out in that browser: the same", (await CS.listLinks(V, id("dated"))).links[0].opens === 0);
  await open({}, NOW + 2000);
  const inbox = async () => (await T.loadState()).inbox?.[VERA] ?? [];
  check("  a private window is a reader, and the bell says so at once", (await CS.listLinks(V, id("dated"))).links[0].opens === 1 && text(await inbox()).includes("Marcus Bell opened your case study"), await inbox());

  say("\n7. Talk to Vera");
  const page = await CS.casePage(token);
  check("the page has Merlin's own form, and nothing the member typed for the reader", !!page.form?.stamp && !/marcus@coppervale|"(name|email)":"Marcus/i.test(JSON.stringify({ ...page, paper: { ...page.paper, quote: null, quotes: null } })), page);
  const { settleLead } = await import("../lib/proof/leads");
  const no = () => false;
  const send = (x: object, who: object = {}) => CS.takeTalk({ token, sent: { name: "Marcus Bell", email: "marcus.bell@gmail.com", note: "Can we talk this week?", web: "", t: page.form!.stamp, ...x } as never, memberToken: null, ...who }, no, no, NOW + 60_000);
  const book = async () => (await T.loadState()).proof?.by[VERA];
  check("their own try is kept nowhere", (await send({}, { memberToken: V })).is === "own" && (await send({}, { own: mine.own })).is === "own" && !(await book())?.leads?.length);
  check("a bad email is said", (await send({ email: "marcus" })).is === "again");
  const got = (await send({})) as { is: string; lead?: string; member?: string };
  await settleLead(got.member!, got.lead!, NOW + 61_000);
  const lead = (await book())?.leads?.[0];
  check("a lead: who, their words, the link", got.is === "sent" && lead?.name === "Marcus Bell" && lead.note === "Can we talk this week?" && lead.linkId === link.id && lead.caseId === id("dated"), lead);
  const deal = (await T.loadState()).pipeline![VERA].entries;
  check("  the deal it was made for moves to Replied, and no second one is made", deal.length === 1 && deal[0].stage === "replied" && lead?.entry === "pe_copper", { deal, lead });
  // Told beside the work, never waited for.
  for (let i = 0; i < 40 && (await inbox()).every((x) => x.kind === "case"); i++) await new Promise((r) => setTimeout(r, 50));
  check("  Home says it once, on their deal", !CS.movesIn(await T.loadState(), VERA, NOW + 62_000).some((m) => m.linkId === link.id));
  check("  the bell tells it", /Marcus Bell/.test(text((await inbox()).filter((x) => x.kind !== "case"))), await inbox());
  check("  the link's row has the message", (await CS.listLinks(V, id("dated"))).links[0].wrote?.note === "Can we talk this week?");
  await send({});
  check("  sent twice is one lead", (await book())?.leads?.length === 1);
  delete process.env.RN_CASE_TALK;
  check("the switch off: no form, and nothing is taken", !(await CS.casePage(token)).form && (await send({ note: "again" })).is === "gone");
  process.env.RN_CASE_TALK = "1";

  say("\n9. Square brackets in a quote");
  const quoted = "They [the sales team] doubled the number of deals we close.";
  const sent = await CS.createLink(V, { caseId: id("quiet"), name: "Renee Oduya" }, {}, NOW);
  const opens = async (url: string) => CS.casePage(url.split("/c/")[1], NOW);
  check("a link sent, and open", (await opens(sent.url)).status === "ok");
  const put = async (words: string) => T.tableInternals.mutate((s) => void (s.evidence![VERA].find((c) => c.id === id("quiet"))!.quote = { text: words, by: "Marcus Bell", title: "CEO", where: "Austin, TX" }));
  await put(quoted);
  check("words the member put in brackets are no blank: ready, and the link stays open", (await row("quiet")).at === "ready" && !(await row("quiet")).blank && (await opens(sent.url)).status === "ok", await row("quiet"));
  check("  and a new link can be made", !(await refused(CS.createLink(V, { caseId: id("quiet"), name: "Marcus Bell" }, {}, NOW))));
  await put("The team [add how many deals] deals ahead.");
  check("Merlin's own blank: no new link", (await row("quiet")).blank?.text === "[add how many deals]" && !!(await refused(CS.createLink(V, { caseId: id("quiet"), name: "Priya Shah" }, {}, NOW))));
  check("  and the link already sent stays open, and still counts its reader", (await opens(sent.url)).status === "ok" && (await CS.recordBeacon({ token: sent.url.split("/c/")[1], events: [{ t: "open" }], cookie: null, memberToken: null, ua: WEB }, NOW)).status === 200);
  check("  and Home still says it was opened", CS.movesIn(await T.loadState(), VERA, NOW + 1000).some((m) => m.linkId === sent.id));
  await put(quoted);
  const E9 = await import("../lib/evidence/store");
  await T.tableInternals.mutate((s) => void Object.assign(s.evidence![VERA].find((c) => c.id === id("quiet"))!, { text: `The founder said: ${quoted} The rest is in my own words here.`, textBy: "member" }));
  const [seed9, s9] = [await T.loadSeed(), await T.loadState()];
  check("  a proposal keeps the member's own words, brackets and all", text(E9.proofItem(seed9, s9, s9.evidence![VERA].find((c) => c.id === id("quiet"))!).text).includes("[the sales team]"));

  say("\n10. A hidden client, by every name it had");
  const E = await import("../lib/evidence/store");
  const told = "Birchwel had no forecast. Every deal waited for the founder of Birchwel.";
  const made = async (via: "new" | "old") => {
    const c = await S.saveStudy(V, { client: { name: "Birchwel", site: "birchwell.example" }, role: "Fractional VP Sales", fn: "Sales", start: "2025-01", end: "2025-09", sit: told, built: "Wrote the sales process for Birchwel. Hired two reps and coached them.", nums: [{ k: "Birchwel win rate", before: "18%", after: "31%", src: { kind: "crm" } }], quote: { text: "Birchwel would not have made it without this work.", by: "Dana Reyes", title: "COO" }, still: ["The Birchwel forecast"] } as never, {}, NOW);
    await T.tableInternals.mutate((s) => void (s.evidence![VERA].find((x) => x.id === c.id)!.page!.asked = true));
    await S.readyStudy(V, c.id, {}, NOW);
    const l = await CS.createLink(V, { caseId: c.id, name: "Marcus Bell" }, {}, NOW);
    if (via === "new") await S.saveStudy(V, { id: c.id, client: { name: "Birchwell", site: "birchwell.example" } } as never, {}, NOW);
    else await E.saveCase(V, { id: c.id, clientName: "Birchwell", sameClient: true }, {}, NOW);
    return { id: c.id, l };
  };
  for (const via of ["new", "old"] as const) {
    const { id: cid, l } = await made(via);
    const now = async () => (await CS.listLinks(V, cid, {}, NOW)).links.find((x) => x.id === l.id)!;
    const token32 = (await T.loadState()).caseShare![VERA].find((x) => x.id === l.id)!.token;
    const shown = await opens((await now()).url);
    check(`corrected ${via === "new" ? "here" : "in the older form"}: while the client shows, the member's own words stay as written`, shown.status === "ok" && shown.paper?.client === "Birchwell" && text(shown.paper).includes("Birchwel had no forecast"), shown.paper);
    if (via === "new") await S.nameClient(V, cid, false, {}, NOW);
    else await E.saveCase(V, { id: cid, clientNamed: false }, {}, NOW);
    for (const [where, url] of [["its address now", (await now()).url], ["its first address", `/c/${token32}`]] as const) {
      const p = await opens(url);
      check(`  hidden, ${where}: no name it ever had, in any of its words`, p.status === "ok" && !/birchwel/i.test(text(p)) && !/birchwel/i.test(url), p.paper);
    }
    const [sd, st] = [await T.loadSeed(), await T.loadState()];
    const at = st.evidence![VERA].find((c) => c.id === cid)!;
    check("  nor in a proposal, the connector or the outreach list", !/birchwel/i.test(text([E.proofItem(sd, st, at), E.safeText(at, told), S.blockFor(sd, st, VERA, cid)])), E.proofItem(sd, st, at));
    check("  what the member wrote is kept as it is", at.answers.problem === told);
    await T.tableInternals.mutate((s) => void (s.evidence![VERA].find((c) => c.id === cid)!.clientWas = [{ name: "A client company" }]));
    check("  an earlier name never stops a plain label from being saved", !(await refused(E.saveCase(V, { id: cid, clientLabel: "A client company" }, {}, NOW))));
    const { docAsPrinted } = await import("../lib/evidence/printed");
    const gone = docAsPrinted(sd, st, VERA, { blocks: [{ kind: "proof", title: "Proof", text: "Birchwel: win rate went from 18% to 31%.\nBirchwel had no forecast." }, { kind: "", title: "Why me", text: "I did this at Birchwel." }] } as never, { name: "Larkfield Energy" });
    check("  a proposal sent under the first spelling loses it too", !/birchwel/i.test(text(gone)), gone);
  }

  say("\n10b. A hidden client, by a near spelling nobody kept");
  {
    const { scrubClient, clientSpellings } = await import("../lib/evidence/scrub");
    const near = (name: string, x: string, site?: string) => scrubClient(x, clientSpellings(name, site));
    const gone = (name: string, x: string, no: RegExp) => check(`${name}: "${x}"`, !no.test(near(name, x)), near(name, x));
    gone("Birchwell", "Birchwel had no forecast, so I helped Birchwel's team.", /birchwel/i);
    gone("Birchwel", "We rebuilt sales at Birchwell and Birch Well.", /birch/i);
    gone("McGregor", "Mc Gregor hired me in May.", /gregor/i);
    gone("Mc Gregor", "McGregor hired me. MCGREGOR grew.", /gregor/i);
    gone("Larkfield Energy", "At Larkfeild Energy I hired two reps.", /larkf/i);
    check("  what was the name of a line before the colon goes with it", near("Birchwell", "Birchwel: win rate up 13 points") === "Win rate up 13 points", near("Birchwell", "Birchwel: win rate up 13 points"));
    check("  the possessive stays", near("Birchwell", "I helped Birchwel's team.") === "I helped the client's team.", near("Birchwell", "I helped Birchwel's team."));
    for (const [name, x] of [["Summit", "We ran the summit in May and an annual summit in June."], ["Birchwell", "Benchmarks for Marcus, in March, were birchwood."], ["Notion", "Motion matters. A notion of growth."], ["Mercer", "The merger closed in March."], ["Orbit", "Every rep had one goal."]] as const) check(`${name}: "${x}" stays`, near(name, x) === x, near(name, x));
    check("  with its website too", near("Summit", "We ran the summit in May.", "summit.example") === "We ran the summit in May." && near("summit", "summit grew. I worked at summit.", "summit.example") === "The client grew. I worked at the client.", [near("Summit", "We ran the summit in May.", "summit.example"), near("summit", "summit grew. I worked at summit.", "summit.example")]);
    for (const [name, x] of [["Closer", "Closed 14 deals. Closing got a playbook. A closer joined."], ["Processia", "Process fixed. Processes written down."], ["Forecasta", "Forecast calls every Monday."], ["Quotas", "Quota was missed four quarters in a row."], ["Insight", "In sight of the goal by June."], ["Pipelines", "Pipeline doubled."]] as const) check(`${name}: "${x}" stays`, near(name, x) === x, near(name, x));
    const kept = (name: string, x: string, o: object) => scrubClient(x, clientSpellings(name), "the client", o as never);
    check("  a person in the case keeps their name", kept("Marcum", "Marcus Bell signed it. Marcum grew.", { people: ["Marcus Bell"] }) === "Marcus Bell signed it. The client grew.", kept("Marcum", "Marcus Bell signed it. Marcum grew.", { people: ["Marcus Bell"] }));
    check("  a kept company keeps its name, and the hidden one still goes", kept("Acme Health", "Acme Wealth can do what Acme Health did.", { keep: ["Acme Wealth"] }) === "Acme Wealth can do what the client did.", kept("Acme Health", "Acme Wealth can do what Acme Health did.", { keep: ["Acme Wealth"] }));
    check("  the name itself still goes", near("Summit", "Summit asked me back. I worked at Summit.") === "The client asked me back. I worked at the client.", near("Summit", "Summit asked me back. I worked at Summit."));
    const old = await S.saveStudy(V, { client: { name: "Birchwell" }, role: "Fractional VP Sales", fn: "Sales", start: "2025-01", end: "2025-09", sit: told, built: "Wrote the sales process for Birchwel. Hired two reps.", now: "Birchwel closes without the founder" } as never, {}, NOW);
    await T.tableInternals.mutate((s) => void ((x) => ((x.page!.asked = true), delete x.clientWas))(s.evidence![VERA].find((c) => c.id === old.id)!));
    await S.readyStudy(V, old.id, {}, NOW);
    const oldLink = await CS.createLink(V, { caseId: old.id, name: "Marcus Bell" }, {}, NOW);
    const readNow = await opens(oldLink.url);
    check("while the client shows, its page keeps the member's spelling", readNow.status === "ok" && text(readNow.paper).includes("Birchwel had no forecast"));
    await S.nameClient(V, old.id, false, {}, NOW);
    const later = await opens((await CS.listLinks(V, old.id, {}, NOW)).links[0].url);
    const saved = (await T.loadState()).evidence![VERA].find((c) => c.id === old.id)!;
    check("corrected before this was kept, then hidden: the page a buyer reads has neither spelling", later.status === "ok" && !/birchwel/i.test(text(later)), later.paper);
    check("  and the member's saved words are as they typed them", text(saved).includes("Birchwel had no forecast"));
    {
      const { docAsPrinted } = await import("../lib/evidence/printed");
      const doc = { blocks: [{ kind: "proof", title: "Proof", text: "Birchwel had no forecast." }, { kind: "", title: "Why me", text: "I did this at Birchwel, and Birchwall can too." }] };
      const out = text(docAsPrinted(await T.loadSeed(), await T.loadState(), VERA, doc as never, { name: "Birchwall" }));
      check("  a proposal too, and never the name of who it is to", !/birchwel\b/i.test(out) && out.includes("Birchwall can too"), out);
    }
    const { caseSlug } = await import("../lib/proof/address");
    check("  nor a public page's address", caseSlug({ client: null, measure: "Birchwel win rate", hide: { name: "Birchwell" } }, () => true) === "case-study");
  }

  say("\n10c. Names that show, on the pages a buyer reads");
  {
    const c = await S.saveStudy(V, { client: { name: "Marcum" }, role: "Fractional VP Sales", fn: "Sales", start: "2025-01", end: "2025-09", sit: "Marcus Bell closed every deal at Marcum.", built: "Closed 14 deals with Marcus Bell. Vera wrote the process.", now: "The team closes without the founder", quote: { text: "Vera Tran fixed how we sell.", by: "Marcus Bell", title: "CEO" } } as never, {}, NOW);
    await T.tableInternals.mutate((s) => void (s.evidence![VERA].find((x) => x.id === c.id)!.page!.asked = true));
    await S.readyStudy(V, c.id, {}, NOW);
    const l = await CS.createLink(V, { caseId: c.id, name: "Renee Oduya" }, {}, NOW);
    await S.nameClient(V, c.id, false, {}, NOW);
    const p = await opens((await CS.listLinks(V, c.id, {}, NOW)).links.find((x) => x.id === l.id)!.url);
    check("a person in the case keeps their name on the page", p.status === "ok" && text(p.paper).includes("Marcus Bell closed every deal at the client") && !/marcum/i.test(text(p.paper)), p.paper);
    await T.tableInternals.mutate((s) => void (s.evidence![VERA].find((x) => x.id === c.id)!.clientName = "Verra"));
    const q = await opens((await CS.listLinks(V, c.id, {}, NOW)).links.find((x) => x.id === l.id)!.url);
    check("  and so does the member", q.status === "ok" && text(q.paper).includes("Vera Tran fixed how we sell"), q.paper);
    const at = (await T.loadState()).evidence![VERA].find((x) => x.id === c.id)!;
    check("  in a proposal too", text(E.proofItem(await T.loadSeed(), await T.loadState(), at)).includes("Vera Tran fixed how we sell"), E.proofItem(await T.loadSeed(), await T.loadState(), at));
    await T.tableInternals.mutate((s) => void (s.evidence![VERA].find((x) => x.id === c.id)!.clientName = "Acme Health"));
    const { docAsPrinted } = await import("../lib/evidence/printed");
    const doc = { blocks: [{ kind: "", title: "Why me", text: "Acme Wealth can do what Acme Health did. Vera Tran and Marcus Bell say so." }] };
    const out = docAsPrinted(await T.loadSeed(), await T.loadState(), VERA, doc as never, { name: "Acme Wealth" }).blocks[0].text;
    check("  a proposal to a company with a word of the hidden client's name keeps its reader's name", out === "Acme Wealth can do what the client did. Vera Tran and Marcus Bell say so.", out);
    await S.removeStudy(V, c.id);
  }

  say("\n11. One client, or two");
  const { sameClient } = await import("../lib/cases/same");
  const two = (a: object, b: object) => sameClient(a as never, b as never);
  check("a changed letter is two companies", !two({ clientName: "Notion" }, { clientName: "Motion" }) && !two({ clientName: "Acme Health" }, { clientName: "Acme Wealth" }) && !two({ clientName: "Larkfield" }, { clientName: "Larkfield Energy" }) && !two({ clientName: "Marlow" }, { clientName: "Marrow" }));
  check("  one letter added, missing or swapped, after the same first letter, is a typo", two({ clientName: "Birchwel" }, { clientName: "Birchwell" }) && two({ clientName: "Birchwell" }, { clientName: "Birchwel" }) && two({ clientName: "Larkfeild Energy" }, { clientName: "Larkfield Energy" }) && !two({ clientName: "Rover" }, { clientName: "Drover" }));
  check("  another number is another client", !two({ clientName: "Client 1" }, { clientName: "Client 12" }) && !two({ clientName: "Studio 24" }, { clientName: "Studio 42" }) && two({ clientName: "Studo 24" }, { clientName: "Studio 24" }));
  check("  a very short name has no room for a typo", !two({ clientName: "Ion" }, { clientName: "Iron" }));
  check("  a website settles it first", !two({ clientName: "Birchwel", clientSite: "birchwel.example" }, { clientName: "Birchwell", clientSite: "birchwell.example" }));
  check("  the same website or the same record makes them one", two({ clientName: "Birchwel", clientSite: "birchwell.example" }, { clientName: "Birchwell", clientSite: "www.birchwell.example" }) && two({ clientName: "Birchwel", companyId: "c_1" }, { clientName: "Birchwell", companyId: "c_1" }));
  check("  another website or record keeps them two", !two({ clientName: "Acme", clientSite: "acme.example" }, { clientName: "Acme", clientSite: "acme-health.example" }) && !two({ clientName: "Acme", companyId: "c_1" }, { clientName: "Acme", companyId: "c_2" }));
  check("  a page on a site anyone can have one on is no website of theirs", !two({ clientName: "Acme Health", clientSite: "linkedin.com" }, { clientName: "Acme Wealth", clientSite: "linkedin.com" }));
  const other = async (site: string | undefined, go: (cid: string) => Promise<unknown>) => {
    const c = await S.saveStudy(V, { client: { name: "Acme Health", ...(site ? { site } : {}) }, role: "Fractional VP Sales", fn: "Sales", start: "2025-01", end: "2025-09", sit: "The founder closed every deal.", built: "Wrote the sales process and hired two reps.", now: "The team closes without the founder" } as never, {}, NOW);
    await T.tableInternals.mutate((s) => void (s.evidence![VERA].find((x) => x.id === c.id)!.page!.asked = true));
    await S.readyStudy(V, c.id, {}, NOW);
    const l = await CS.createLink(V, { caseId: c.id, name: "Marcus Bell" }, {}, NOW);
    await go(c.id);
    return { was: await opens(l.url), url: l.url };
  };
  const typed = await other(undefined, (cid) => S.saveStudy(V, { id: cid, client: { name: "Acme Wealth" }, sameClient: false } as never, {}, NOW));
  const older = await other("acmehealth.example", (cid) => E.saveCase(V, { id: cid, clientName: "Acme Wealth", sameClient: false }, {}, NOW));
  const { clientChanged } = CS;
  const legacy = { caseShare: { m: [{ caseId: "c", short: "abcdefghjkmn", token: "t", to: { name: "Marcus Bell" }, hideClient: false }] }, proposals: [] };
  clientChanged(legacy as never, "m", { id: "c", clientNamed: true, clientName: "Notion" } as never, { id: "c", clientNamed: true, clientName: "Motion" } as never, NOW);
  check("  a link from before the two pages: a new address, and it still names its client", legacy.caseShare.m[0].short !== "abcdefghjkmn" && !legacy.caseShare.m[0].hideClient, legacy.caseShare.m[0]);
  check("an address that says Acme Health never opens Acme Wealth's case study", typed.was.status === "off" && older.was.status === "off", [typed, older]);

  say("\n11b. Is this the same company?");
  {
    const asks = async (go: Promise<unknown>) => go.then(() => null, (e) => (e as { ask?: { was: string; now: string; links: number; page: boolean } }).ask ?? `no question: ${(e as Error).message}`);
    const fresh = async (site?: string) => {
      const c = await S.saveStudy(V, { client: { name: "Juniperfell", ...(site ? { site } : {}) }, role: "Fractional VP Sales", fn: "Sales", start: "2025-01", end: "2025-09", sit: "Juniperfell had no forecast.", built: "Wrote the sales process and hired two reps.", now: "The team closes without the founder" } as never, {}, NOW);
      await T.tableInternals.mutate((s) => void (s.evidence![VERA].find((x) => x.id === c.id)!.page!.asked = true));
      await S.readyStudy(V, c.id, {}, NOW);
      return c.id;
    };
    const rename = (cid: string, f: object = {}, client: object = { name: "Copperfield" }) => S.saveStudy(V, { id: cid, client, ...f } as never, {}, NOW);
    const byId = async (cid: string) => (await S.listCases(V, {}, NOW)).cases.find((x) => x.id === cid)!;
    const none = await fresh();
    check("nothing was sent: no question", (await asks(rename(none))) === null);
    for (const via of ["here", "by their app"] as const) {
      const change = (cid: string, f: object = {}) => (via === "here" ? rename(cid, f) : E.saveCase(V, { id: cid, clientName: "Copperfield", ...f }, { agent: "Claude" }, NOW));
      const same = await fresh();
      const l = await CS.createLink(V, { caseId: same, name: "Marcus Bell" }, {}, NOW);
      const q = await asks(change(same));
      check(`a new name ${via} with a link out: asked first, and nothing is saved`, text(q) === text({ was: "Juniperfell", now: "Copperfield", links: 1, page: false }) && (await byId(same)).c.clientName === "Juniperfell" && (await opens(l.url)).status === "ok", q);
      await change(same, { sameClient: true });
      if (via === "by their app") await S.readyStudy(V, same, {}, NOW);
      const after = await opens(l.url);
      check("  Same company: the name is saved and the link opens", (await byId(same)).c.clientName === "Copperfield" && after.status === "ok" && after.paper?.client === "Copperfield", after.status);
      const other = await fresh();
      const m = await CS.createLink(V, { caseId: other, name: "Marcus Bell" }, {}, NOW);
      await change(other, { sameClient: false });
      check("  Different company: the name is saved and the link ends", (await byId(other)).c.clientName === "Copperfield" && (await opens(m.url)).status === "off");
    }
    const kept = await fresh("juniperfell.example");
    const k = await CS.createLink(V, { caseId: kept, name: "Marcus Bell" }, {}, NOW);
    await rename(kept, { sameClient: true });
    check("Same company keeps the website on file", (await byId(kept)).c.clientSite === "juniperfell.example");
    check("the same website settles it: no question, and the link opens", (await asks(rename(kept, {}, { name: "Juniper Fell Group", site: "juniperfell.example" }))) === null && (await opens(k.url)).status === "ok");
    check("  another website settles it too", (await asks(rename(kept, {}, { name: "Copperfield", site: "copperfield.example" }))) === null && (await opens(k.url)).status === "off");
    const off = await fresh();
    const o = await CS.createLink(V, { caseId: off, name: "Marcus Bell" }, {}, NOW);
    await CS.changeLink(V, o.id, { on: false }, {}, NOW);
    check("a link the member turned off asks nothing", (await asks(rename(off))) === null);
  }

  say("\n12. A number beside one date");
  const one1 = (k: string, before: string, after: string) => F({ ...OLD_CASES[5], title: "", outcomes: [{ k, before, after }], answers: { ...OLD_CASES[5].answers, numbers: "" } } as never, { me, named: true } as never);
  const up = one1("Revenue up", "2024", "45%");
  check("Revenue up, 2024, 45% is up 45%", up.nums[0]?.change === "up 45%" && /revenue up 45%/i.test(up.head) && !/came to|from 2024 to|to 45%/.test(text(up)), [up.head, up.nums]);
  const back = one1("Revenue up", "45%", "2024");
  check("  the same the other way round", back.nums[0]?.change === "up 45%" && !/came to/.test(text(back)), [back.head, back.nums]);
  const bare = one1("Revenue", "2024", "45%");
  check("  with no word for which way: no headline is made of it", !/came to|45%/.test(bare.head) && !/came to/.test(text(bare)), [bare.head, bare.nums]);
  const { resultSentence, resultOf, wentWords } = await import("../lib/cases/read");
  const lines = [["Revenue up", "2024", "45%"], ["Revenue", "2024", "45%"], ["Revenue up", "45%", "2024"]].flatMap(([k, before, after]) => [resultSentence(resultOf({ k, before, after })!), wentWords({ k, before, after }), D.outcomeSentence({ k, before, after } as never)]);
  check("  nor said so in any sentence", lines.every((x) => !/came to|went from|from 2024 to|to 45%|from from|45% to 2024/.test(x)), lines);

  say("\n8. The admin's count");
  const { earlyCases } = await import("../lib/cases/early");
  const day = "2026-12-31T16:00:00.000Z";
  const was = { grow: { agreed: { a: { v: "1.8", how: "bar", at: "2026-10-01T00:00:00.000Z" } } }, evidence: { a: [{ ...OLD_CASES[5], clientName: "Newco Labs" }] }, companies: [{ id: "c_1", name: "Newco Labs", by: T.UNNAMED_MEMBER, at: "2026-12-31T00:00:00.000Z" }, { id: "c_2", name: "Other Co", by: T.UNNAMED_MEMBER, at: "2026-12-31T00:00:00.000Z" }], caseShare: { a: [{ parts: { sit: 30.4, built: 9.8 }, opens: [{ at: day, r: 0 }] }, { parts: { sit: 5 }, opens: [{ at: "2026-12-30T10:00:00.000Z", r: 0 }] }] } };
  check("links, seconds and companies, numbers alone", text(earlyCases(was as never, new Set(), T.UNNAMED_MEMBER)) === text({ links: 1, seconds: 40, companies: 1 }), earlyCases(was as never, new Set(), T.UNNAMED_MEMBER));
  check("  an admin's own are not in it", text(earlyCases(was as never, new Set(["a"]), T.UNNAMED_MEMBER)) === text({ links: 0, seconds: 0, companies: 0 }));
}

/** The walk as an admin with old cases, as it is live: RN_CASES=1, RN_SOON=evidence, no public pages. */
async function served() {
  const pw = findPlaywright();
  if (!pw) return check("a browser to look with", !!process.env.LOOK_NO_BROWSER);
  const shots = shotsDir();
  const port = Number(process.env.LOOK_PORT ?? 4870);
  const A = tok("admin");
  for (const talk of ["", "1"]) {
    const dir = newDir("cases-look-served");
    const early = "2026-12-31T16:00:00.000Z";
    const before = {
      grow: { agreed: { [VERA]: { v: "1.8", how: "bar", at: "2026-10-01T00:00:00.000Z" } } },
      companies: [{ id: "c_newco", name: "Newco Labs", by: "m_unnamed", at: "2026-12-31T00:00:00.000Z" }],
      caseShare: { [VERA]: [{ id: "cs_early", token: "e".repeat(43), caseId: "ec_early", to: { name: "Marcus Bell" }, hideClient: false, on: true, createdAt: early, opens: [{ at: early, r: 0 }], readers: [], secs: 42, reached: [], parts: { sit: 30, built: 12 } }] },
    };
    const mine = more("mem_admin");
    writeData(dir, { ...mine, ...before, evidence: { ...mine.evidence, [VERA]: [{ ...structuredClone(OLD_CASES[5]), id: "ec_early", clientName: "Newco Labs" }] } });
    const app = await startApp(port, dir, 0, { RN_CASES: "1", RN_SOON: "evidence", RN_PROPOSALS3: "on", RN_ADMIN3: "1", ...(talk ? { RN_CASE_TALK: talk } : {}) });
    const browser = await pw.chromium.launch();
    const errs: string[] = [];
    try {
      const c = await browser.newContext({ viewport: { width: 1440, height: 1000 }, userAgent: WEB, permissions: ["clipboard-read", "clipboard-write"] });
      await c.addCookies([{ name: "rn_table", value: A, url: app.base }]);
      const g = await c.newPage();
      g.on("pageerror", (e) => errs.push(String(e)));
      const shot = async (p: typeof g, name: string, full = true) => {
        for (const width of [1440, 2000]) {
          await p.setViewportSize({ width, height: 1000 });
          await p.waitForTimeout(350);
          check(`${name} at ${width}: no sideways scroll`, await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
          if (shots) await p.screenshot({ path: path.join(shots, `${name}-${width}.png`), fullPage: full });
        }
        await p.setViewportSize({ width: 1440, height: 1000 });
      };
      const bank = async () => {
        await g.goto(`${app.base}/?p=evidence`);
        // Merlin opens where the member was: back to the bank from there.
        for (let i = 0; i < 5; i++) {
          await g.locator("[data-bank], .cst-back").first().waitFor({ timeout: 40_000 });
          if (await g.locator("[data-bank]").count()) return;
          await g.locator(".cst-back").first().click();
        }
      };
      const tile = (name: string) => g.locator(`[data-case="${name}"]`).first();
      await bank();
      if (!talk) {
        check("the menu has Evidence Bank", (await g.locator('.m-nav [data-nav="evidence"]').count()) === 1);
        await shot(g, "bank");
        const all = await g.locator("[data-bank]").innerText();
        check("the bank: values without their dates, nobody else named, one line to finish", !/\$11\.93M by|a \$34|Whitfield/.test(all) && /Finish this line/.test(all) && /Approve it/.test(all) && !/Use it/.test(all), all);
        // Every kind of old case, on its ready page.
        const cards = g.locator("[data-bank] [data-case]");
        const n = await cards.count();
        for (let i = 0; i < n; i++) {
          await bank();
          const t = cards.nth(i);
          if (await t.getByRole("button", { name: "Finish this line" }).count()) continue;
          await t.locator("button").first().click();
          await g.locator("[data-ready]").waitFor({ timeout: 20_000 });
          const head = await g.locator("[data-ready] .pp-doc h1").first().innerText();
          check(`ready: “${head.slice(0, 60)}”`, !/\[|Whitfield|went from Q/.test(await g.locator("[data-ready] .pp-doc").first().innerText()));
          await shot(g, `ready-${i + 1}`);
        }
        await bank();
        await tile("Juniper Field").getByRole("button", { name: "Finish this line" }).click();
        await g.locator("[data-check]").waitFor();
        check("straight to the line, its blank selected", (await g.evaluate(() => { const x = document.activeElement as HTMLTextAreaElement; return x.value?.slice(x.selectionStart, x.selectionEnd); })) === "[add your own part]");
        await shot(g, "finish-line");
        await bank();
      }
      await tile("Coppervale Health").getByRole("button", { name: "Approve it" }).click();
      await tile("Coppervale Health").getByRole("button", { name: "Share" }).waitFor();
      if (!talk) await shot(g, "approved", false);
      await tile("Coppervale Health").getByRole("button", { name: "Share" }).click();
      await g.locator("[data-useit]").waitFor();
      if (!talk) await shot(g, "share");
      await g.locator('[data-usein="link"] button').click();
      await g.getByLabel("Their name").fill("Marcus Bell");
      await g.getByLabel("Their company").fill("Coppervale Health");
      await g.getByRole("button", { name: "Create the link" }).click();
      await g.locator("[data-made]").waitFor();
      check("under a new link: how to test it", /Open it in a private window to test it\./.test(await g.locator("[data-made]").innerText()));
      const url = `${app.base}/c/${(await g.evaluate(() => navigator.clipboard.readText())).split("/c/")[1]}`;
      const hide = 'Object.defineProperty(Navigator.prototype, "webdriver", { get() { return false; } })';
      // The member opens it themselves, in this browser.
      await c.addInitScript({ content: hide });
      const own = await c.newPage();
      await own.goto(url);
      await own.waitForTimeout(3500);
      await own.close();
      await g.reload();
      await bank();
      await tile("Coppervale Health").getByRole("button", { name: "Share" }).click();
      await g.locator('[data-usein="link"] button').click();
      await g.locator("[data-own]").waitFor({ timeout: 15_000 });
      check("the row says the member's own visits don't count", /You opened this one\. Your own visits don’t count\./.test(await g.locator("[data-own]").innerText()));
      if (!talk) await shot(g, "own-visit");
      // A private window: no cookie of theirs.
      const pc = await browser.newContext({ viewport: { width: 1440, height: 1000 }, userAgent: WEB });
      await pc.addInitScript({ content: hide });
      const p = await pc.newPage();
      p.on("pageerror", (e) => errs.push(String(e)));
      await p.goto(url);
      const t0 = Date.now();
      let bell = false;
      while (!bell && Date.now() - t0 < 15_000) {
        await p.waitForTimeout(400);
        bell = /Marcus Bell opened your case study/.test(fs.readFileSync(path.join(dir, "intel.json"), "utf8"));
      }
      check("the private window counts: the bell has it", bell);
      say(`     kept for the bell ${((Date.now() - t0) / 1000).toFixed(1)} s after the page loaded`);
      const body = await p.locator("main").innerText();
      check("the buyer's headline is the one the member approved", (await p.locator(".pp-doc h1").first().innerText()).replace(/\s+/g, " ").includes("went from $8.28M to $11.93M"));
      check("the buyer's page: values alone, nothing of Merlin's workings", /\$11\.93M/.test(body) && !/\$11\.93M by/.test(body) && !/\[|Whitfield/.test(body), body.slice(0, 600));
      if (!talk) await shot(p, "buyer");
      if (talk) {
        await p.getByRole("button", { name: "Talk to Ada" }).first().click();
        await p.locator("dialog.ppt[open]").waitFor();
        check("the form starts empty", (await p.getByLabel("Your name").inputValue()) === "" && (await p.getByLabel("Your work email").inputValue()) === "");
        const off = await p.locator("dialog.ppt[open]").evaluate((x) => { const r = x.getBoundingClientRect(); return [r.left + r.width / 2 - innerWidth / 2, r.top + r.height / 2 - innerHeight / 2].map(Math.abs); });
        check("the form opens in the middle of the screen", off.every((x) => x <= 10), off);
        await shot(p, "talk-form", false);
        await p.getByLabel("Your name").fill("Marcus Bell");
        await p.getByLabel("Your work email").fill("marcus@coppervale.example");
        await p.getByLabel(/What you need help with/).fill("Our forecast is a guess. Can we talk this week?");
        await p.getByRole("button", { name: "Send", exact: true }).click();
        await p.locator('[data-sent="sent"]').waitFor({ timeout: 15_000 });
        await shot(p, "talk-sent", false);
        await p.waitForTimeout(2500);
        await g.reload();
        await bank();
        await tile("Coppervale Health").getByRole("button", { name: "Share" }).click();
        await g.locator('[data-usein="link"] button').click();
        await g.locator("[data-wrote]").waitFor({ timeout: 15_000 });
        check("the row: who wrote, their words, Reply", /Marcus Bell wants to talk/.test(await g.locator("[data-links], main").first().innerText()) && (await g.getByRole("link", { name: "Reply to Marcus" }).count()) === 1);
        await shot(g, "talk-row");
      }
      await g.goto(`${app.base}/`);
      await g.waitForTimeout(4000);
      await shot(g, talk ? "home-lead" : "home-open", false);
      const b = g.locator('[data-bell], button[aria-label*="lert" i], button[aria-label*="otification" i]').first();
      if (await b.count()) {
        await b.click();
        await g.waitForTimeout(800);
        await shot(g, talk ? "bell-lead" : "bell-open", false);
      }
      if (!talk) {
        // One earlier member's links and client from before their day (lib/cases/early.ts), as the admin finds them.
        await g.goto(`${app.base}/?p=metrics#/c/health`);
        const card = g.locator('[data-ap-card="early-cases"]');
        await card.waitFor({ timeout: 40_000 });
        const said = (await card.innerText()).replace(/\s+/g, " ");
        check("the admin's count: links, seconds, companies", /kept 1 .*kept 42 .*at most 1\b/.test(said) && !/Vera|Newco/.test(said), said);
        await card.scrollIntoViewIfNeeded();
        await shot(g, "admin-early", false);
      }
      if (!talk && shots) {
        for (const part of ["one", "dated", "none", "long", "quiet"]) {
          const r = await g.evaluate(async (id) => { const a = await fetch("/api/cases/pdf", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) }); return { s: a.status, b: a.ok ? [...new Uint8Array(await a.arrayBuffer())] : [] }; }, id(part));
          check(`the PDF: ${part}`, r.s === 200, r.s);
          if (r.s === 200) fs.writeFileSync(path.join(shots, `pdf-${part}.pdf`), Buffer.from(r.b));
        }
      }
      check("no page threw", !errs.length, errs);
    } catch (e) {
      check("the walk ran to its end", false, (e as Error).stack);
    } finally {
      await browser.close();
      await app.stop();
    }
  }
}

if (!process.env.LOOK_SERVED_ONLY) await inProcess().catch((e: Error) => check("the part in process ran to its end", false, e.stack));
if (!process.env.LOOK_SKIP_SERVED) await served();
say(`\n${count.passes} passed, ${count.failures} failed`);
process.exit(count.failures ? 1 : 0);
