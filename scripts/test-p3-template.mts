/**
 * A template from a proposal that already won (RN_P3_TEMPLATES, lib/proposals/reader and lib/proposals/p3/fromFile.ts).
 *
 *   npx tsx scripts/test-p3-template.mts
 *
 * In process on a made-up world: Vera Tran, a fractional CFO, and files made here for made-up clients. No service is
 * called and nothing leaves the machine.
 *
 *  1. The switch off: the route, the list and the library answer exactly as before.
 *  2. A Word file with a client in it: their name, people, prices and dates come out, the member's own words stay.
 *  3. Saved: the template, its price, the stories as private drafts, the upload gone.
 *  4. A page started from it: the next client's name in the member's words, the fee, and no page shared with a blank left.
 *     Blanks that stood for the same words are one question, and one answer fills them all.
 *  5. The price: asked when the file leaves it open, never guessed, and never saved without an answer. Packages stay packages, a first
 *     month at its own price is month 1, and the rules on paying stay with their amounts.
 *  6. Changes with a tap: a line put back or taken out, a part written new each time, a part left out. The old client never comes back.
 *  7. "Who was this for?": what was read waits in memory only, 5 minutes at most, for the member who sent it and one answer.
 *  8. Merlin's own six kinds: every line of them read, and one started and saved.
 *  9. An upload nobody finished goes after 7 days, a closed account takes everything with it.
 * 10. Files made to do harm: refused in plain words, and never at the cost of the server.
 */
import { mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { crc32, deflateRawSync } from "node:zlib";

const dir = mkdtempSync(path.join(tmpdir(), "rn-p3tpl-"));
const DAY = 86_400_000;
const t0 = Date.now();
const iso = (ms: number) => new Date(t0 + ms).toISOString();
const members = [
  { id: "mem_vera", name: "Vera Tran", email: "vera@tranadvisory.example", title: "Founder, Tran Advisory", token: "tok-vera-tpl" },
  { id: "mem_sam", name: "Sam Okafor", email: "sam.tpl@example.com", title: "Fractional CFO", token: "tok-sam-tpl" },
];
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify({ builtAt: iso(-60 * DAY), members, companies: [{ id: "c_nd", fields: { name: "Norwood Dental", website: "norwooddental.example", industry: "Healthcare", employees: "51–200", revenue: "$5M–$10M", hq: "Columbus, OH" } }], engagements: [], contacts: [] }));
const bill = { trialStartedAt: iso(-5 * DAY), trialEndsAt: iso(400 * DAY) };
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {},
    unlocks: { "c_nd.identity": ["mem_vera", "mem_sam"] },
    seen: Object.fromEntries(members.map((m) => [m.id, iso(-DAY)])),
    profiles: { mem_vera: { function: "Finance", title: "Founder, Tran Advisory", onboarded: true }, mem_sam: { function: "Finance", title: "Fractional CFO", onboarded: true } },
    billing: { members: { mem_vera: bill, mem_sam: bill }, events: [], payments: [], ended: [] },
  }),
);
Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_INTEL_SEED_KEY: Buffer.alloc(32, 7).toString("base64"),
  RN_ID_SECRET: "test-id-secret-p3tpl",
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RN_BRAND_LOOKUP: "off",
  RN_SCAN_TEST: "1",
  RN_FREE_COMPANY: "off",
  RN_DIGEST: "0",
  RN_BILLING: "1",
  STRIPE_SECRET_KEY: "sk_test_p3tpl",
  STRIPE_WEBHOOK_SECRET: "whsec_test_p3tpl",
  STRIPE_PRICE_MONTH: "price_month_p3tpl",
  STRIPE_PRICE_YEAR: "price_year_p3tpl",
  RN_UI2: "on",
  RN_PROPOSALS: "on",
  RN_PROPOSALS3: "on",
  RN_EVIDENCE: "on",
});
for (const k of ["RN_ULTRA", "RN_SCAN", "RN_REQUIRE_SEED", "RN_RADAR", "RN_GOOGLE", "RN_GRANOLA", "RN_P3_TEMPLATES", "RN_ADMIN_EMAILS", "RN_SEND", "ANTHROPIC_API_KEY", "RN_AI_DRAFTS"]) delete process.env[k];

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)?.slice(0, 1200)}`}`);
};
const refused = async (p: Promise<unknown>) => p.then(() => null, (e: Error & { status?: number }) => `${e.status ?? ""} ${e.message}`.trim());

/* ---------- files, made here ---------- */
const zip = (files: Record<string, string | Buffer>) => {
  const locals: Buffer[] = [];
  const central: Buffer[] = [];
  let off = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = Buffer.isBuffer(text) ? text : Buffer.from(text, "utf8");
    const data = deflateRawSync(raw);
    const n = Buffer.from(name);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0), lh.writeUInt16LE(20, 4), lh.writeUInt16LE(8, 8), lh.writeUInt32LE(crc32(raw), 14), lh.writeUInt32LE(data.length, 18), lh.writeUInt32LE(raw.length, 22), lh.writeUInt16LE(n.length, 26);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0), ch.writeUInt16LE(20, 4), ch.writeUInt16LE(20, 6), ch.writeUInt16LE(8, 10), ch.writeUInt32LE(crc32(raw), 16), ch.writeUInt32LE(data.length, 20), ch.writeUInt32LE(raw.length, 24), ch.writeUInt16LE(n.length, 28), ch.writeUInt32LE(off, 42);
    locals.push(lh, n, data);
    central.push(ch, n);
    off += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0), end.writeUInt16LE(Object.keys(files).length, 8), end.writeUInt16LE(Object.keys(files).length, 10), end.writeUInt32LE(cd.length, 12), end.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cd, end]);
};
const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;");
/** "# " a heading, "- " a list line, "**" around bold words, anything else a paragraph. */
const docx = (lines: string[]) =>
  zip({
    "[Content_Types].xml": "<Types/>",
    "word/styles.xml": `<w:styles xmlns:w="w"><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/></w:style><w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/></w:style></w:styles>`,
    "word/document.xml": `<?xml version="1.0"?><w:document xmlns:w="w"><w:body>${lines
      .map((l) => {
        const h = l.match(/^(#{1,2}) /)?.[1].length;
        const list = l.startsWith("- ");
        return `<w:p>${h || list ? `<w:pPr>${h ? `<w:pStyle w:val="Heading${h}"/>` : `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>`}</w:pPr>` : ""}${l.replace(/^(?:#{1,2} |- )/, "").split("**").map((x, i) => (x ? `<w:r>${i % 2 ? "<w:rPr><w:b/></w:rPr>" : ""}<w:t xml:space="preserve">${esc(x)}</w:t></w:r>` : "")).join("")}</w:p>`;
      })
      .join("")}</w:body></w:document>`,
  });
/** A proposal Vera won at Larkfield Energy: every fact in it is made up. */
const WON = [
  "# Tran Advisory SOW - Larkfield Energy Fractional CFO (September 2026)",
  "Prepared for Marcus Bell, CEO, Larkfield Energy",
  "Prepared by Vera Tran, Tran Advisory",
  "September 8, 2026",
  "# What we heard",
  "Larkfield Energy sends its invoices late, and one in nine reaches the wrong buyer. Marcus wants to close the books by day five.",
  "Renee Oduya keeps the ledger alone.",
  "# The first 90 days",
  "- Read a year of bills and list what is late",
  "- Sit with the desk for two mornings",
  "- A call each Friday with Marcus",
  "- Set up a rolling ten week view of cash",
  "- Teach one person to run it without me",
  "# How we work together",
  "You get a short note every Friday: what moved, what is stuck, what I need from you.",
  "We bring in Quill Ledger for the tax return. I answer within one working day.",
  "# Where this has worked",
  "## Harborline Data",
  "Their month end took 19 days. I rebuilt the close and moved the ledger, and it takes 6 days now.",
  "# Fees",
  "The fee is $9,000 per month for 6 months.",
  "Bills are due within 15 days. Extra hours are agreed in writing first.",
  "# Terms",
  "- Either side can stop with 30 days of notice",
  "- What I make for you is yours once it is paid for",
  "- What you tell me stays private",
  "# Next steps",
  "Marcus signs by September 15, 2026 and we start the week after.",
];

const T = await import("../lib/table.ts");
const F = await import("../lib/proposals/p3/fromFile.ts");
const P3 = await import("../lib/proposals/p3/server.ts");
const TP = await import("../lib/proposals/p3/tpl.ts");
const RD = await import("../lib/proposals/p3/ready.ts");
const M = await import("../lib/proposals/p3/money.ts");
const { NextRequest } = await import("next/server");
const ROUTE = await import("../app/api/proposals3/route.ts");
const VERA = members[0].token;
const SAM = members[1].token;
const O = "https://post.example.com";
const post = (body: unknown, cookie = VERA) => ROUTE.POST(new NextRequest(`${O}/api/proposals3`, { method: "POST", headers: { "content-type": "application/json", cookie: `rn_table=${cookie}` }, body: JSON.stringify(body) })).then(async (r) => ({ status: r.status, j: await r.json() }));
const up = (name: string, buf: Buffer, more = "", cookie = VERA) => ROUTE.POST(new NextRequest(`${O}/api/proposals3?op=template&name=${encodeURIComponent(name)}${more}`, { method: "POST", headers: { "content-type": "application/octet-stream", cookie: `rn_table=${cookie}` }, body: new Uint8Array(buf) })).then(async (r) => ({ status: r.status, j: await r.json() }));
const lib = async (id = "mem_vera") => (await T.loadState()).p3lib?.[id];
const OLD = /Larkfield|Marcus|Bell\b|Renee|Oduya/;
type Check = Awaited<ReturnType<typeof F.readTemplate3>>;
/** Everything Merlin wrote down, in memory and in its files. */
const onFile = async (): Promise<string> => {
  const files = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(path.join(d, n)).isDirectory() ? files(path.join(d, n)) : [path.join(d, n)]));
  return JSON.stringify(await T.loadState()) + files(dir).filter((f) => !f.endsWith("intel-seed.json")).map((f) => readFileSync(f, "latin1")).join("");
};
/** A second proposal of Vera's, for Coppervale Health, with the fees and the sections a check needs. */
const paper = (fees: string[], more: string[] = []) =>
  docx([
    "# Fractional CFO for Coppervale Health",
    "Prepared for Dana Whitfield, COO, Coppervale Health",
    "Prepared by Vera Tran, Tran Advisory",
    "# What we heard",
    "Coppervale Health closes its books three weeks late, and Dana wants that down to five days.",
    "# The first 90 days",
    "- Read a year of bills and list what is late",
    "- Set up a ten week view of cash",
    "- Teach one person to run it without me",
    ...more,
    ...(fees.length ? ["# Fees", ...fees] : []),
    "# Terms",
    "- Either side can stop with 30 days of notice",
    "- What you tell me stays private",
  ]);
const read = (fees: string[], more: string[] = []): Promise<Check> => F.readTemplate3(VERA, "Coppervale SOW.docx", paper(fees, more));
const THEIRS = /Coppervale|Dana|Whitfield/;

const run = async () => {
  /* ================= 1. the switch off ================= */
  console.log("\nthe switch off");
  const file = docx(WON);
  const offUp = await up("Larkfield SOW.docx", file);
  check("a file sent as a template is read as a call's text, as before", offUp.status === 200 && typeof offUp.j.text === "string" && !("rows" in offUp.j), [offUp.status, Object.keys(offUp.j)]);
  for (const op of ["startKind", "keepTemplate", "sell"]) {
    const r = await post({ op, kind: "retainer", id: "x" });
    check(`"${op}" answers as any unknown op does`, r.status === 400 && r.j.error === (await post({ op: "nothing" })).j.error, r);
  }
  const offList = await post({ op: "list" });
  check("the list says nothing of it", offList.status === 200 && JSON.stringify(Object.keys(offList.j)) === '["rows","library"]', Object.keys(offList.j));
  check("the server functions refuse", /404/.test((await refused(F.readTemplate3(VERA, "a.docx", file))) ?? "") && /404/.test((await refused(F.startKind3(VERA, "retainer"))) ?? "") && /404/.test((await refused(F.keepTemplate3(VERA, { id: "x" }))) ?? ""));

  process.env.RN_P3_TEMPLATES = "1";
  /* ================= 2. a won proposal, read ================= */
  console.log("\na proposal that won");
  const r1 = await up("Larkfield SOW.docx", file);
  const c = r1.j as Awaited<ReturnType<typeof F.readTemplate3>>;
  check("read and shown back", r1.status === 200 && !!c.id && c.rows.length >= 7, r1);
  if (process.env.SHOW) console.log(JSON.stringify(c, null, 1));
  const kept = c.rows.map((r) => `${r.title}\n${r.body}`).join("\n");
  check("the old client, their people, the price and the dates are in none of the words that stay", !OLD.test(kept) && !/\$9,000|2026|September/.test(kept), kept);
  check("the member's own words stay", ["Read a year of bills and list what is late", "Teach one person to run it without me", "You get a short note every Friday", "What you tell me stays private"].every((x) => kept.includes(x)), kept);
  check("the price, as they sell it", c.priceSay === "$9,000 a month for 6 months" && c.sells === "retainer", [c.price, c.priceSay]);
  check("the story is found, and is not a part of the words", c.stories.length === 1, c.stories);
  check("what came out is counted", /1 client/.test(c.taken) && /price/.test(c.taken) && /date/.test(c.taken), c.taken);
  const l1 = await lib();
  check("one upload waits, with no old name in it anywhere", !!l1?.pending && !OLD.test(JSON.stringify({ ...l1.pending, stories: l1.pending.stories.map((s) => ({ ...s, client: "" })) })) && l1.templates.length === 0, l1?.pending);

  /* ================= 3. saved ================= */
  console.log("\nsaved");
  const k1 = await post({ op: "keepTemplate", id: c.id, changes: {} });
  const l2 = await lib();
  const saved = l2?.templates[0];
  check("one tap saves it, by what they sell, and the upload is gone", k1.status === 200 && saved?.name === "Monthly retainer" && saved.sells === "retainer" && saved.role === "Fractional CFO" && !l2?.pending, [k1.status, k1.j.error, saved]);
  check("the price is saved with it", JSON.stringify(saved?.price) === '{"monthly":9000,"months":6}', saved?.price);
  check("nothing of the old client is in what was saved", !OLD.test(JSON.stringify(saved)) && !/2026/.test(JSON.stringify(saved?.blocks)), saved);
  const cases = ((await T.loadState()) as unknown as { evidence?: Record<string, unknown> }).evidence;
  const mine = JSON.stringify(cases ?? {});
  check("the story is a private draft in the Evidence Bank", k1.j.stories === 1 && /rebuilt the close/.test(mine) && /"status":"draft"/.test(mine) && !OLD.test(mine), [k1.j.stories, mine.slice(0, 600)]);
  check("the answer holds what it sells and keeps, never the words", !JSON.stringify(k1.j.library).includes("Read a year of bills") && k1.j.library.templates[0].name === "Monthly retainer", k1.j.library);
  check("the same check can't be saved twice", (await post({ op: "keepTemplate", id: c.id, changes: {} })).status === 409);
  check("nobody else can open it", (await post({ op: "openTemplate", id: saved?.id }, SAM)).status >= 400);

  /* ================= 4. a page started from it ================= */
  console.log("\na page started from it");
  const pg = await P3.blank3(VERA, { companyName: "Norwood Dental", template: saved!.id }, O);
  const words1 = JSON.stringify(pg.p3);
  const at = (kind: string) => pg.p3.blocks.find((b) => b.kind === kind);
  check("the next client's name is in the title, once, and the small label says only Proposal", at("cover")?.heading === "Fractional CFO for Norwood Dental" && at("cover")?.bare === true, at("cover"));
  check("the member's own words are on the page, and nothing of the old client", words1.includes("Read a year of bills and list what is late") && !OLD.test(words1) && !/September/.test(words1), words1);
  check("the fee is theirs, by the month, for the term", pg.p3.money.rows.length === 1 && pg.p3.money.rows[0].amount === 9000 && pg.p3.money.rows[0].cadence === "monthly" && pg.p3.money.termMonths === 6, pg.p3.money);
  check("their rules on paying are on the page", /Bills are due within 15 days/.test(words1) && /Extra hours are agreed in writing first/.test(words1), words1);
  const blank = await refused(P3.publish3(VERA, pg.proposal.id, {}, O));
  check("a page with a blank left can't be shared, and says which one", /^409/.test(blank ?? "") && /add who you work with/.test(blank ?? ""), blank);

  const dollars = async () => {
    console.log("\npounds, euros and francs: the page writes dollars, so it asks");
    const made = async (fees: string[], more: string[] = []) => {
      const c = await read(fees, more);
      const k = await F.keepTemplate3(VERA, { id: c.id, changes: {} });
      return { c, k, v: await P3.blank3(VERA, { companyName: "Norwood Dental", template: k.template.id }, O) };
    };
    /** What a client could read of it: the page as they get it. */
    const seen = (v: Awaited<ReturnType<typeof made>>["v"]) => JSON.stringify(v.preview);
    const set = (v: Awaited<ReturnType<typeof made>>["v"], amounts: number[]) => P3.patch3(VERA, v.proposal.id, { rev: v.rev, money: { ...v.p3.money, rows: v.p3.money.rows.map((r, i) => ({ ...r, amount: amounts[i] })) } }, O);
    const hard = (v: { ready: { soft?: boolean; label: string; at: string }[] }) => v.ready.filter((r) => !r.soft).map((r) => r.label);

    const gb = await made(["The fee is £8,400 a month for 6 months.", "Extra days are £640 each."]);
    check("the check shows the price in its own money", gb.c.priceSay === "£8,400 a month for 6 months" && gb.k.priceSay === gb.c.priceSay, [gb.c.priceSay, gb.k.priceSay]);
    const r0 = gb.v.p3.money.rows[0];
    check("a new page keeps the months and the term, and no amount", gb.v.p3.money.rows.length === 1 && r0.amount === null && r0.cadence === "monthly" && gb.v.p3.money.termMonths === 6, gb.v.p3.money);
    check("  neither £8,400 nor $8,400 is where a client could read it", !/8,?400/.test(seen(gb.v)), seen(gb.v).match(/.{30}8,?400.{20}/)?.[0]);
    check("  the member is asked for dollars, with what their paper says", hard(gb.v).some((l) => /: your price in dollars, it was £8,400 a month$/.test(l)) && !hard(gb.v).some((l) => /amount to confirm/.test(l)), hard(gb.v));
    check("  and for the £640 in their rules on paying", hard(gb.v).some((l) => /: say £640 in dollars$/.test(l)), hard(gb.v));
    check("  until then it can't be shared", /^409/.test((await refused(P3.publish3(VERA, gb.v.proposal.id, {}, O))) ?? ""));
    const same = await set(gb.v, [8400]);
    const keep = same.ready.find((r) => r.at === `same:${r0.id}`);
    check("the same figure typed in dollars is another price: it waits for a tap", keep?.label === "Keep $8,400, the same figure as your £8,400 a month" && !keep.soft, same.ready);
    const yes = await P3.patch3(VERA, same.proposal.id, { rev: same.rev, dollars: r0.id }, O);
    check("  and one tap settles it", !yes.ready.some((r) => r.at.startsWith("same:")) && yes.p3.money.rows[0].amount === 8400, yes.ready);
    const other = await set(yes, [10500]);
    check("another figure is taken as it is", !other.ready.some((r) => /your price in dollars|same figure/.test(r.label)) && other.p3.money.rows[0].amount === 10500, other.ready);
    const block = other.p3.blocks.find((b) => b.body.includes("£640"))!;
    const said = await P3.patch3(VERA, other.proposal.id, { rev: other.rev, block: { id: block.id, body: block.body.replace("£640", "$800") } }, O);
    check("the words said in dollars are asked about no more", !said.ready.some((r) => /£/.test(r.label)), said.ready);

    const eu = await made(["The first month is €7,300. From month 2 the fee is €4,200 a month."]);
    check("euros, a first month at its own price: each row asks for its own", eu.v.p3.money.rows.every((r) => r.amount === null) && ["€7,300 a month", "€4,200 a month"].every((w) => hard(eu.v).some((l) => l.endsWith(`it was ${w}`))) && !/7,?300|4,?200/.test(seen(eu.v)), [eu.v.p3.money.rows, hard(eu.v)]);
    const ch = await made(["My day rate is CHF 1,450."]);
    check("francs by the day: asked, with no amount in the row's name", ch.c.priceSay.startsWith("CHF 1,450 a day") && ch.v.p3.money.rows.every((r) => r.amount === null && !/1,?450|CHF/.test(r.label)) && hard(ch.v).some((l) => /it was CHF 1,450 a day/.test(l)), [ch.v.p3.money.rows, hard(ch.v)]);
    for (const [fee, was, day, day1] of [["The fee is C$8,400 a month for 6 months.", "C$8,400", "Extra days are C$640 each.", "C$640"], ["The fee is AUD 8,400 a month for 6 months.", "A$8,400", "Extra days are AUD 640 each.", "AUD 640"], ["The fee is $8,400 NZD a month for 6 months.", "NZ$8,400", "Extra days are $640 NZD each.", "$640 NZD"], ["The fee is $8,400 a month for 6 months. All prices are in Canadian dollars.", "C$8,400", "Extra days are $640 each.", "C$640"]]) {
      const x = await made([fee, day]);
      check(`${was} is no $8,400: the page asks for the member's price in dollars (${fee.slice(11, 24)})`, x.c.priceSay === `${was} a month for 6 months` && x.v.p3.money.rows.every((r) => r.amount === null) && !/8,?400/.test(seen(x.v)) && hard(x.v).some((l) => l.endsWith(`: your price in dollars, it was ${was} a month`)), [x.c.priceSay, x.v.p3.money.rows, hard(x.v)]);
      check(`  and for the ${day1} in their rules`, hard(x.v).some((l) => l.endsWith(`: say ${day1} in dollars`)), hard(x.v));
    }
    const sg = await read(["The fee is S$8,400 a month for 6 months."]);
    check("a dollar nobody here has a name for is not guessed at: Merlin asks", !!sg.asksPrice && !sg.price, [sg.asksPrice, sg.price]);
    const two = await made(["Pick the one that fits.", "## Desk", "£3,100 a month", "- One day a week", "## Desk and close", "£5,700 a month", "- Two days a week"]);
    check("packages in pounds: each one asks", two.v.p3.money.options?.length === 2 && two.v.p3.money.rows.every((r) => r.amount === null) && ["£3,100", "£5,700"].every((w) => hard(two.v).some((l) => l.includes(w))) && !/3,?100|5,?700/.test(seen(two.v)), [two.v.p3.money, hard(two.v)]);
    const story = await made(["The fee is £8,400 a month for 6 months."], ["# About me", "I took a parts maker from £2m to £9m in sales in four years."]);
    check("pounds in a story are pointed out, and nothing waits for them", story.v.ready.some((r) => r.soft && /says £2m, and your price is in dollars/.test(r.label)) && !hard(story.v).some((l) => /£2m|£9m/.test(l)), story.v.ready);
    const us = await made(["The fee is $8,400 a month for 6 months."]);
    check("a price in dollars is on the page as before, and nothing is asked", us.v.p3.money.rows[0].amount === 8400 && !us.v.p3.tpl?.asks && !hard(us.v).some((l) => /dollars/.test(l)), [us.v.p3.money.rows, us.v.p3.tpl]);
  };
  const shelf = structuredClone((await lib())!);
  await dollars();

  /* ================= 4c. ask once, fill everywhere ================= */
  const once = async () => {
    console.log("\nask once, fill everywhere");
    const BL = await import("../lib/proposals/p3/blanks.ts");
    const { groupsOf } = await import("../lib/proposals/reader/groups.ts");
    type Part = { title: string; body: string; spare?: string; gone: { text: string }[] };
    /** Groups of lines, each beside the line it came from. `people`: how many came out of the file. */
    const groups = (rows: [was: string, now: string][], people = 2) =>
      groupsOf({ parts: [{ title: "The plan", body: rows.map((r) => r[1]).join("\n"), gone: [] }] as Part[], taken: { people: Array(people).fill("x") } } as unknown as Parameters<typeof groupsOf>[0], { title: "", sections: [{ title: "The plan", body: rows.map((r) => r[0]).join("\n") }] } as unknown as Parameters<typeof groupsOf>[1])[0].body;
    const sames = (n: number[]) => n.map((x) => n.indexOf(x) + 1).join(" ");
    const cases: [string, string, [string, string][]][] = [
      ["\"their Salesforce\" and \"Salesforce\" are one question", "1 1 1", [["- Clean up their Salesforce in week one", "- Clean up [your tool] in week one"], ["- Salesforce, week two", "- [your tool], week two"], ["- One owner for the Salesforce instance by May", "- One owner for [your tool] by May"]]],
      ["two tools are two questions", "1 2 1", [["- Move the notes out of Notion for good", "- Move the notes out of [your tool] for good"], ["- Clean up HubSpot in week one", "- Clean up [your tool] in week one"], ["- Turn Notion off at the end", "- Turn [your tool] off at the end"]]],
      ["one office and all the offices are one question", "1 1", [["- Walk through the yards with each lead", "- Walk through the [place] with each lead"], ["- Meet at the yard every Monday", "- Meet at the [place] every Monday"]]],
      ["one amount, however it is written", "1 1 3", [["- Build a plan to reach $2,400,000 in new sales", "- Build a plan to reach [amount] in new sales"], ["- Map the roles the team needs to reach $2.4M", "- Map the roles the team needs to reach [amount]"], ["- Sign off every quote over $5,000 yourself", "- Sign off every quote over [amount] yourself"]]],
      ["a first name is the person with that first name", "1 1 3", [["- Agree on the plan with Marcus Bell", "- Agree on the plan with [client contact]"], ["- Meet Marcus's team in week one", "- Meet [client contact]'s team in week one"], ["- Two days on the road with Renee Oduya", "- Two days on the road with [client contact]"]]],
      ["the same figure of two things is two questions", "1 2 1", [["- Make 30 calls a day", "- Make [number] calls a day"], ["- Answer within 30 minutes on work days", "- Answer within [number] minutes on work days"], ["- Read 30 calls from last year", "- Read [number] calls from last year"]]],
      ["two blanks side by side: nobody can tell, so each is asked", "1 2 3", [["- Send Marcus Bell March 3 numbers", "- Send [client contact] [date] numbers"], ["- The count starts on March 3 this year", "- The count starts on [date] this year"]]],
      ["a line whose own words are not in the file is a question of its own", "1 2", [["- Clean up HubSpot in week one", "- Clean up [your tool] in week one"], ["- Nothing alike stands anywhere here", "- Teach everyone who sells to use [your tool]"]]],
    ];
    for (const [name, want, rows] of cases) check(name, sames(groups(rows)) === want, sames(groups(rows)));
    check("the company is one question wherever it stands", sames(groups([["- Larkfield Energy signs", "- [client] signs"], ["- A page for Larkfield's board", "- A page for [client]'s board"]])) === "1 1");
    check("a number is all that is kept", /^[\d,[\]{}":a-z]*$/.test(JSON.stringify(groupsOf({ parts: [{ title: "x", body: "- Clean up [your tool] now", gone: [] }], taken: { people: [] } } as unknown as Parameters<typeof groupsOf>[0], { title: "", sections: [{ title: "x", body: "- Clean up HubSpot now" }] } as unknown as Parameters<typeof groupsOf>[1]))));

    const plan = docx(["# 90 day plan for Larkfield Energy", "Prepared for Marcus Bell, CEO, Larkfield Energy", "# What we heard", "Larkfield Energy sells to 40 utilities and closes one deal in nine.", "# Days 1 to 30: see it", "- Sit in on ten calls and read every open deal", "- Agree on one definition of a qualified lead with Marcus Bell", "- List what is missing, and who fixes each part", "- Write down how a deal moves from first call to signed", "# Days 31 to 60: fix it", "- Clean up the open deals so that each one has a next step", "- Run the first weekly pipeline meeting with Marcus", "- Show Marcus Bell one page of numbers each Friday", "- Build a plan to reach $2,400,000 in new sales by March 31", "# Days 61 to 90: hand it over", "- Your own manager runs the weekly meeting, and I sit at the back", "- Map the roles the team needs to reach $2,400,000", "- Marcus Bell decides what the next quarter is for", "# Investment", "The fee is $9,000 a month for 3 months.", "Bills are due within 15 days."]);
    const c = await F.readTemplate3(VERA, "plan.docx", plan);
    const put = c.rows.flatMap((r, p) => r.gone.flatMap((g) => (g.l !== undefined && /\[amount\]/.test(g.text) ? [{ p, l: g.l, names: [] }] : [])));
    check("the check screen gets plain blanks, no numbers and no signs", put.length === 2 && !/[\uE000-\uF8FF]/.test(JSON.stringify(c)), put);
    const k = await F.keepTemplate3(VERA, { id: c.id, changes: { back: put } });
    const kept1 = (await lib())!.templates.find((t) => t.id === k.template.id)!;
    check("saved with a number for each blank, and none of the old words", kept1.blocks.some((b) => b.groups?.body?.length) && !/Marcus|2,400,000|March|[\uE000-\uF8FF]/.test(JSON.stringify(kept1)), kept1.blocks.map((b) => b.groups));
    const start = (more: object = {}) => P3.blank3(VERA, { companyName: "Norwood Dental", template: k.template.id, ...more }, O);
    let v = await start();
    const asks = () => v.blanks!.filter((q) => q.say === undefined);
    const say = async (blanks: object) => (v = await P3.patch3(VERA, v.proposal.id, { rev: v.proposal.rev, blanks }, O));
    const text = () => v.p3.blocks.map((b) => `${b.heading}\n${b.body}`).join("\n");
    check("9 blanks are 3 questions: the contact, the goal, the day. The company is filled in", asks().length === 3 && v.blanks!.map((q) => `${q.blank} ${q.places} ${q.say ?? ""}`).join() === "[client contact] 5 ,[client] 1 Norwood Dental,[amount] 2 ,[date] 1 ", v.blanks!.map((q) => `${q.blank} ${q.places}`));
    check("  each says every line it is about, with the blank marked", asks()[1].lines.length === 2 && asks()[1].lines.every((l) => l.bits.some((b) => b.on && b.t === "[amount]")) && /Map the roles/.test(asks()[1].lines[1].bits[0].t), asks()[1]);
    check("  and the ready list asks once for each", v.ready.filter((r) => r.id.startsWith("blank-")).length === 3 && v.ready.some((r) => /add an amount, in 2 places$/.test(r.label)), v.ready.map((r) => r.label));
    const [who1, goal, day] = asks().map((q) => q.group);
    await say({ group: goal, say: "$800,000" });
    check("one answer fills every place", (text().match(/\$800,000/g) ?? []).length === 2 && !text().includes("[amount]") && asks().length === 2, text());
    await say({ group: goal, say: "$900,000" });
    check("  and is changed in every place later", (text().match(/\$900,000/g) ?? []).length === 2 && !text().includes("$800,000"), text());
    const last = v.p3.blocks.find((b) => b.body.includes("Map the roles"))!;
    v = await P3.patch3(VERA, v.proposal.id, { rev: v.proposal.rev, block: { id: last.id, body: `- A new first line, typed by hand\n${last.body.replace("$900,000", "a million")}` } }, O);
    await say({ group: goal, say: "$950,000" });
    check("a place written over by hand is theirs, and the others still follow", text().includes("reach a million") && (text().match(/\$950,000/g) ?? []).length === 1, text());
    await say({ group: who1, say: "Dana Whitfield" });
    check("  and what moved down the page by hand is still found", (text().match(/Dana Whitfield/g) ?? []).length === 5 && !text().includes("[client contact]") && text().includes("- Dana Whitfield decides what"), text());
    const before = text();
    const shown = v.blanks!.find((q) => q.group === day)!.lines;
    await say({ group: day, out: true });
    check("\"Take it out\" does what it showed: that line goes, and nothing else", shown.length === 1 && shown[0].left === "" && text() === before.split("\n").filter((l) => !l.includes("[date]")).join("\n") && asks().length === 0, [shown, text()]);
    await say({ back: true });
    check("  and one tap puts it back, with its question", text() === before && asks().length === 1 && !v.p3.tpl!.last, text());
    await say({ group: day, out: true });
    v = await P3.patch3(VERA, v.proposal.id, { rev: v.proposal.rev, role: "Fractional CRO" }, O);
    check("  not after something else was changed", /^409/.test((await refused(P3.patch3(VERA, v.proposal.id, { rev: v.proposal.rev, blanks: { back: true } }, O))) ?? ""));
    check("no blank is left between the page and Share", !v.ready.some((r) => r.id.startsWith("blank-")), v.ready);
    for (const [bad, why] of [[{ group: goal, say: "  " }, "nothing"], [{ group: goal, say: "[date]" }, "a bracket"], [{ group: 999, say: "x" }, "no such question"], [{ group: goal, say: "x".repeat(121) }, "a paragraph"]] as const) check(`  an answer that is ${why} is refused in words`, /^4\d\d [A-Z][^{}<>]+[.]$/.test((await refused(P3.patch3(VERA, v.proposal.id, { blanks: bad }, O))) ?? ""), await refused(P3.patch3(VERA, v.proposal.id, { blanks: bad }, O)));

    const { startBlanks, blanksOf, takeBlankOut } = BL;
    const block = (id: string, heading: string, body: string) => ({ id, kind: "custom" as const, title: "The work", heading, body });
    const page = (...blocks: ReturnType<typeof block>[]) => ({ blocks, outline: [], proof: [], tpl: { id: "t", name: "t" } }) as Parameters<typeof startBlanks>[0];
    const g = (t: string, ...n: number[]) => TP.numbered(t, n);
    const x = page(block("a", "First steps", g("- Meet [client contact] and [client contact] in week one\n- [client contact] signs off", 1, 2, 1)));
    startBlanks(x, { client: "Norwood Dental", contact: "Dana Whitfield" });
    check("the contact on file fills one person, and the second person is asked for", x.blocks[0].body === "- Meet Dana Whitfield and [client contact] in week one\n- Dana Whitfield signs off" && blanksOf(x, "Norwood Dental").filter((q) => q.say === undefined).map((q) => q.ask).join() === "Who else do you work with at Norwood Dental?", x.blocks[0].body);
    const y = page(block("a", "Move to [your tool]", "## Week one\n- Open [your tool]. Read every deal.\n- **Logins**: [your tool] admin rights\n## Week two of [date]\nA note each Friday. [date] is the last one."));
    startBlanks(y, { client: "Norwood Dental", contact: "" });
    const by = blanksOf(y, "Norwood Dental");
    check("a template saved before this asks for each blank by itself", by.length === 5 && new Set(by.map((q) => q.group)).size === 5, by.map((q) => q.blank));
    const z = page(block("a", g("Move to [your tool]", 1), g("## Week one\n- Open [your tool]. Read every deal.\n- **Logins**: [your tool] admin rights\n## Week two\n- Turn [your tool] off", 1, 1, 1)));
    startBlanks(z, { client: "Norwood Dental", contact: "" });
    const lines1 = blanksOf(z, "Norwood Dental")[0].lines.map((l) => l.left);
    takeBlankOut(z, 1);
    check("taken out: the sentence goes, the rest of its line stays, a title keeps a name, and no heading stands over nothing", z.blocks[0].heading === "The work" && z.blocks[0].body === "## Week one\n- Read every deal.", z.blocks[0]);
    check("  as it was shown before the tap", JSON.stringify(lines1) === JSON.stringify(["The work", "Read every deal.", "", "", ""]), lines1);
  };
  await once();
  await T.tableInternals.mutate((s) => void (s.p3lib!.mem_vera = shelf));
  /* ================= 5. the price ================= */
  console.log("\nthe price");
  const first = await read(["The first month is $7,600, because the books come first. From month 2 the fee is $4,100 a month.", "Bills are due within 15 days.", "Work outside the plan is $240 an hour, agreed in writing first.", "Extra days are nine hundred and fifty dollars ($950) each."]);
  check("a first month at its own price is read as month 1", !first.asksPrice && first.price?.monthly === 4100 && first.price.first?.amount === 7600 && first.price.first.months === 1 && !first.price.first.once, first.price);
  check("their rules on paying stay, with their amounts", ["Bills are due within 15 days.", "Work outside the plan is $240 an hour, agreed in writing first.", "Extra days are nine hundred and fifty dollars ($950) each."].every((x) => first.rules.includes(x)), first.rules);
  const k2 = await F.keepTemplate3(VERA, { id: first.id, changes: {} });
  const pg2 = await P3.blank3(VERA, { companyName: "Norwood Dental", template: k2.template.id }, O);
  const t2 = M.totals(pg2.p3.money);
  check("on the page the first month is paid once, never on top of the monthly fee", t2.firstMonth === 7600 && t2.onceTotal === 0 && pg2.p3.money.rows.some((r) => r.amount === 4100 && r.fromMonth === 2), [t2, pg2.p3.money.rows]);

  const two = await read(["We can do this in two ways.", "By the month it is $8,200 a month.", "By the week it is $2,300 a week."]);
  check("two amounts that could be the price are both offered, in words", two.asksPrice && two.price === null && two.prices.map((p) => p.say).join(" / ") === "$8,200 a month / $2,300 a week", two.prices);
  const before = (await lib())!.templates.length;
  check("nothing is saved before the answer", /^409 .*Say what you charge/.test((await refused(F.keepTemplate3(VERA, { id: two.id, changes: {} }))) ?? "") && (await lib())!.templates.length === before);
  const k3 = await F.keepTemplate3(VERA, { id: two.id, changes: { price: two.prices[1].price } });
  check("one tap answers it", JSON.stringify(k3.template.price) === '{"weekly":2300}', k3.template.price);

  const none = await read(["The fee is agreed by phone before we start."]);
  check("no price in the file: Merlin says so and asks", none.asksPrice && !none.prices.length && /^409/.test((await refused(F.keepTemplate3(VERA, { id: none.id, changes: {} }))) ?? ""), none);
  const k4 = await F.keepTemplate3(VERA, { id: none.id, changes: { price: null } });
  const pg4 = await P3.blank3(VERA, { companyName: "Norwood Dental", template: k4.template.id }, O);
  check("left blank, the page waits for it and can't be shared", !k4.template.price && !pg4.p3.money.rows.some((r) => r.amount) && /^409/.test((await refused(P3.publish3(VERA, pg4.proposal.id, {}, O))) ?? ""), pg4.p3.money);

  const packs = await read(["Pick the one that fits.", "## Desk", "$3,200 a month", "- One day a week", "- A note each Friday", "## Desk and close", "$5,900 a month", "- Two days a week", "- The books closed by day five"]);
  check("packages stay packages, each with what is in it", !packs.asksPrice && packs.packs.map((p) => `${p.name}: ${p.price.monthly} (${(p.has ?? []).join(", ")})`).join(" / ") === "Desk: 3200 (One day a week, A note each Friday) / Desk and close: 5900 (Two days a week, The books closed by day five)", packs.packs);
  const k5 = await F.keepTemplate3(VERA, { id: packs.id, changes: {} });
  const pg5 = await P3.blank3(VERA, { companyName: "Norwood Dental", template: k5.template.id }, O);
  check("on the page the client picks one of them", pg5.p3.money.options?.map((o) => `${o.name} (${(o.features ?? []).join(", ")})`).join(" / ") === "Desk (One day a week, A note each Friday) / Desk and close (Two days a week, The books closed by day five)" && pg5.p3.money.rows.length === 2, pg5.p3.money);

  const maybe = await read(["## Desk", "$3,200 a month", "- One day a week", "## Desk and close", "$5,900 a month", "- Two days a week"]);
  check("amounts under names, and no word that the client picks one: each is offered by its name", maybe.asksPrice && maybe.prices.map((p) => p.say).join(" / ") === "Desk, $3,200 a month / Desk and close, $5,900 a month" && maybe.prices.every((p) => p.pack), maybe.prices);
  check("  what each one buys is shown as taken out, and is no rule on paying", !maybe.rules && ["One day a week", "Two days a week"].every((x) => maybe.rows.some((r) => r.gone.some((g) => g.text === x && g.l !== undefined))), [maybe.rules, maybe.rows.map((r) => r.gone)]);
  const k6 = await F.keepTemplate3(VERA, { id: maybe.id, changes: { price: null, packs: maybe.prices.map((p) => p.pack) } });
  check("  \"My client picks one\" keeps them as packages", k6.template.packs?.length === 2 && k6.template.packs[1].has?.[0] === "Two days a week", k6.template);

  /* ================= 6. changes with a tap ================= */
  console.log("\nchanges with a tap");
  const HOW = ["# How we work together", "You get a short note every Friday. For $4,100 a month I am there two days a week.", "Mira Lund takes the notes on our calls.", "Fern Hollow prints the monthly report.", "The first call is on March 3. I answer within one working day.", "Your last two closes slipped by a week."];
  const c6 = await read(["The fee is $4,100 a month.", "Bills are due within 15 days."], HOW);
  const how = c6.rows.findIndex((r) => r.title === "How we work together");
  const plan = c6.rows.findIndex((r) => r.title === "The first 90 days");
  const terms = c6.rows.findIndex((r) => r.title === "Terms");
  const gone = c6.rows[how]?.gone ?? [];
  const fern = gone.find((g) => g.names.includes("Fern Hollow"));
  const lund = gone.find((g) => /takes the notes/.test(g.text));
  const slip = gone.find((g) => /slipped/.test(g.text));
  check("a name nobody can place is out, and one tap puts it back", !!fern && fern.l !== undefined && !/Fern/.test(c6.rows[how].body), c6.rows[how]);
  check("someone who may be the old client's is offered back as a blank, never by name", !!lund && lund.l !== undefined && lund.names.length === 0 && lund.text === "[name] takes the notes on our calls.", gone);
  check("a line about the client is out, and can go back too", !!slip && slip.l !== undefined && slip.names.length === 0 && !/slipped/.test(c6.rows[how].body), gone);
  check("a date is a blank to fill in", c6.rows[how].body.includes("The first call is on [date]. I answer within one working day."), c6.rows[how].body);
  check("no line on the check screen offers the old client back", c6.rows.every((r) => r.gone.every((g) => g.l === undefined || (!THEIRS.test(g.text) && !g.names.some((n) => THEIRS.test(n))))), c6.rows.map((r) => r.gone));
  const lines6 = c6.rows[plan].body.split("\n");
  const k7 = await F.keepTemplate3(VERA, {
    id: c6.id,
    changes: {
      price: { monthly: 4500 },
      off: [terms],
      back: [fern!, lund!, slip!].map((g) => ({ p: how, l: g.l, names: g.names })),
      cut: [{ p: plan, at: lines6.findIndex((l) => l.includes("ten week view")) }],
    },
  });
  const t7 = (await lib())!.templates[0];
  const b7 = (title: string) => t7.blocks.find((b) => b.title === title)?.body ?? "";
  check("lines put back stand where they stood, a name with them", b7("How we work together").split("\n").join(" ").includes("two days a week. [name] takes the notes on our calls. Fern Hollow prints the monthly report. The first call is on [date]. I answer within one working day. Your last two closes slipped by a week."), b7("How we work together"));
  check("a line taken out is gone, and the others stay", !b7("The first 90 days").includes("ten week view") && b7("The first 90 days").split("\n").length === lines6.length - 1, b7("The first 90 days"));
  check("a section left out is not in it", !t7.blocks.some((b) => b.title === "Terms"), t7.blocks.map((b) => b.title));
  check("a new price is saved, and their own words say the same", k7.template.price?.monthly === 4500 && b7("How we work together").includes("For $4,500 a month I am there two days a week.") && !JSON.stringify(t7).includes("4,100"), [k7.template.price, b7("How we work together")]);
  const pg7 = await P3.blank3(VERA, { companyName: "Norwood Dental", template: t7.id }, O);
  const pg8 = await P3.patch3(VERA, pg7.proposal.id, { rev: pg7.rev, money: { ...pg7.p3.money, rows: pg7.p3.money.rows.map((r) => ({ ...r, amount: 5200 })) } }, O);
  check("another price on the page: the words that still say the old one are asked about", (pg8.ready ?? []).some((r) => /still says \$4,500/.test(r.label)), pg8.ready);

  const c8 = await read(["The fee is $4,100 a month."], HOW);
  const tries = c8.rows.flatMap((r, p) => r.gone.flatMap((g) => (g.l === undefined ? [] : [{ p, l: g.l, names: g.names.map(() => "Coppervale Health") }, { p, l: g.l, names: g.names.map(() => "Dana Whitfield") }])));
  await F.keepTemplate3(VERA, { id: c8.id, changes: { back: [...tries, ...[0, 1, 2, 3, 4, 5].flatMap((p) => [0, 1, 2, 3].map((l) => ({ p, l, names: ["Whitfield"] })))], from: { 1: "yours", 2: "yours" } } });
  check("the old client can't be typed back in, whatever is sent", tries.length > 0 && !THEIRS.test(JSON.stringify((await lib())!.templates[0])), (await lib())!.templates[0]);
  const c9 = await read(["The fee is $4,100 a month."], HOW);
  await F.keepTemplate3(VERA, { id: c9.id, changes: { from: { [how]: "new" } } });
  check("a section written new each time keeps none of its words", !(await lib())!.templates[0].blocks.find((b) => b.title === "How we work together")?.body, (await lib())!.templates[0].blocks);

  const c11 = await read(["The fee is $4,100 a month."], ["# What we do", "- The first call is on June 9, 3:40 at your office", "- The last call is on June 24, 11 a.m. sharp", "- Files follow the Health Insurance Portability and Accountability Act of 1996", "- Ad spend is counted apart", "PS I'm away in August", "", "# June and July: count the stock", "- Count every shelf twice"]);
  const b11 = c11.rows.map((r) => `${r.title}\n${r.body}`).join("\n");
  check("the hour goes with its day, a law keeps its year, a short word is nobody, and a title without its month opens with a capital", /call is on \[date\] at your office/.test(b11) && /call is on \[date\] sharp/.test(b11) && /Act of 1996/.test(b11) && /Ad spend is counted apart/.test(b11) && !/\[name\]/.test(JSON.stringify(c11.rows)) && c11.rows.some((r) => r.title === "Count the stock"), c11.rows);
  {
    const { readDoc } = await import("../lib/proposals/reader/index.ts");
    const CLAUSES: [string, string][] = [["Services", "I keep the ledger and close the books each month, and I say in writing what is late."], ["Your part", "You give me a desk and a sign-in, and one person who answers within two working days."], ["Payment", "Bills are due within 15 days, and a late one stops the work until it is paid."], ["Confidentiality", "What either side learns about the other stays private for two years after the work ends."], ["Termination", "Either side can stop with 30 days of notice, given in writing to the other."]];
    const under = await readDoc("a.docx", docx(["Terms of work", ...CLAUSES.flatMap(([t, b]) => [`- ${t}`, b])]));
    const led = await readDoc("b.docx", docx(["Terms of work", ...CLAUSES.map(([t, b]) => `- **${t}.** ${b}`)]));
    const plain = await readDoc("c.docx", docx(["# The plan", "- Count", "- Sort", "- Teach", "- Leave", "# Fees", "The fee is $4,100 a month."]));
    const of = (d: typeof under) => d.sections.map((x) => x.title.replace(/\.$/, ""));
    check("clauses numbered by Word itself are parts of their own, titled on their line or by their first bold words", CLAUSES.every(([t]) => of(under).includes(t) && of(led).includes(t)), [of(under), of(led)]);
    check("  and a list stays a list", !of(plain).includes("Sort"), of(plain));
  }
  const { undated } = await import("../lib/proposals/reader/facts.ts");
  const says = (l: string, part: Parameters<typeof undated>[1] = "plan") => undated(l, part);
  const days: [string, string][] = [
    ["I am on site [date] 4 to 15.", "I am on site [date]."], ["The count runs [date] to 22, then we stop", "The count runs [date], then we stop"], ["From the 3rd to [date] I sit with the desk", "From [date] I sit with the desk"],
    ["Monday, [date]", "[date]"], ["I start on the 14th.", "I start on [date]."], ["Between the 6th and the 9th we count", "Between [date] we count"], ["## September", "## [date]"], ["July | August | Sept", "[date] | [date] | [date]"],
    ["September is for the stock", "[date] is for the stock"], ["We close before Boxing Day", "We close before [date]"], ["Mid-[date] to early August", "[date]"],
  ];
  check("a stretch of days goes whole, and so does a bare day, a month or a holiday", days.every(([a, b]) => says(a) === b), days.map(([a]) => says(a)));
  const stays = ["On [date], 12 vendors get a call", "[date] to 15 people come", "I use the time from [date] to 3 to 5 calls", "I send the list on the 2nd of every month", "We sit on the 5th floor", "A 2 to 4 week trial", "You may: call me", "May I ask one thing?", "I may start late, and march on", "I work [date] and 5 days after"];
  check("  and a number that is no day stays, with a rule for every month", stays.every((x) => says(x) === x) && says("I ran a desk until September", "person") === "I ran a desk until September" && says("Bills go out on the 1st.", "terms") === "Bills go out on the 1st.", stays.map((x) => says(x)));
  {
    const { p3TemplatesOn } = await import("../lib/proposals/p3/flag.ts");
    const [err, said, was] = [console.error, [] as string[], { ...process.env }];
    console.error = (...x: unknown[]) => void said.push(x.join(" "));
    const reader = { RN_P3_SECOND: "1", RN_AI_DRAFTS: "1", ANTHROPIC_API_KEY: "made-up", RN_AI_MODEL: "made-up" };
    const on = (e: Record<string, string>) => {
      for (const k of ["RN_SCAN_TEST", ...Object.keys(reader)]) delete process.env[k];
      Object.assign(process.env, e);
      return p3TemplatesOn();
    };
    const got = [on({}), on({ RN_P3_SECOND: "1" }), ...Object.keys(reader).map((k) => on({ ...reader, [k]: "" })), on(reader), on({ RN_SCAN_TEST: "1" })];
    for (const k of Object.keys(reader)) delete process.env[k];
    Object.assign(process.env, was);
    console.error = err;
    check("templates are refused without the closer reader, but on a test server, and the log says why once", JSON.stringify(got) === JSON.stringify([false, false, false, false, false, false, true, true]) && said.length === 1 && /RN_P3_TEMPLATES is refused/.test(said[0]) && !said[0].includes("made-up"), [got, said]);
  }
  const LONG = ["# How we work together", "You get a short note every Friday. I am there two days a week. I answer within one working day.", "What you gain. The old way gets quicker.", "## Tools", "- One shared list", "- One shared inbox"];
  const c10 = await read(["The fee is $4,100 a month.", "Bills are due within 15 days.", "An extra day costs $640."], LONG);
  const at10 = (title: string) => c10.rows.findIndex((r) => r.title === title);
  const say = (p: number, t: string) => c10.rows[p].lines!.filter((l) => l.text.includes(t)).map((l) => ({ p, at: l.at, ...(l.s === undefined ? {} : { s: l.s }) }));
  const h10 = at10("How we work together");
  check("each line can be tapped, and a long paragraph by its sentences", c10.rows[h10].lines!.length >= 5 && say(h10, "two days")[0]?.s === 1 && say(h10, "The old way")[0]?.s === undefined && c10.rows[at10("Fees")].lines!.map((l) => l.text).join(" ") === "Bills are due within 15 days. An extra day costs $640.", c10.rows.map((r) => r.lines));
  await F.keepTemplate3(VERA, { id: c10.id, changes: { cut: [...say(h10, "two days"), ...say(h10, "The old way"), ...say(h10, "One shared"), ...say(at10("Fees"), "Bills")] } });
  const t10 = JSON.stringify((await lib())!.templates[0].blocks);
  check("what they tapped is out, label and all, and a rule on paying too", !/two days a week|What you gain|One shared|Bills are due/.test(t10) && !/## Tools/.test(t10) && /I answer within one working day/.test(t10) && /An extra day costs/.test(t10), t10);

  /* ================= 7. "Who was this for?" ================= */
  console.log("\nwho was this for");
  const open = docx(["# What we heard", "Alderbrook Labs closes its books three weeks late. Pinecrest Labs buys from the same desk.", "# The first 90 days", "- Read a year of bills and list what is late", "- Teach one person to run it without me", "# How we work together", "You get a short note every Friday: what moved, what is stuck, what I need from you.", "# Fees", "The fee is $6,300 a month."]);
  const q1 = await up("proposal.docx", open);
  const asked = q1.j as Check;
  check("a file that names two companies asks which one it was for", q1.status === 200 && asked.ask.length >= 2 && asked.ask.includes("Alderbrook Labs") && !asked.rows.length && !!asked.key, asked);
  check("while Merlin asks, nothing of the file is written down", F.tplHeld.count() === 1 && !/Alderbrook|buys from the same desk/.test(await onFile()));
  check("another member can't answer it", (await post({ op: "answerTemplate", key: asked.key, client: "Alderbrook Labs" }, SAM)).status === 410 && F.tplHeld.count() === 1);
  const a1 = await post({ op: "answerTemplate", key: asked.key, client: "Alderbrook Labs" });
  check("their answer goes alone, without the file", a1.status === 200 && a1.j.client === "Alderbrook Labs" && a1.j.rows.length >= 3 && !/Alderbrook/.test(a1.j.rows.map((r: { body: string }) => r.body).join()), a1.j);
  check("  and what was read is gone at once: a second answer is too late", F.tplHeld.count() === 0 && (await post({ op: "answerTemplate", key: asked.key, client: "Pinecrest Labs" })).status === 410);
  const again = await up("proposal.docx", open, "&client=Alderbrook%20Labs");
  check("too late, the page sends the file with the same answer, and nobody is asked twice", again.status === 200 && again.j.client === "Alderbrook Labs" && !again.j.ask.length, again.j);
  const q2 = (await up("proposal.docx", open)).j as Check;
  check("starting over forgets it", (await post({ op: "forgetTemplate" })).status === 200 && F.tplHeld.count() === 0 && (await post({ op: "answerTemplate", key: q2.key, client: "" })).status === 410);
  const doc = { title: "", sections: [], look: "document" } as unknown as Parameters<typeof F.tplHeld.hold>[1];
  const short = F.tplHeld.hold("mem_vera", doc, 30);
  await new Promise((r) => setTimeout(r, 80));
  check("it goes by itself when its time is up, 5 minutes at most", F.TPL_HELD_MS === 300_000 && !!short && F.tplHeld.count() === 0 && F.tplHeld.take("mem_vera", short) === null);
  const huge = { ...doc, title: "x".repeat(F.TPL_HELD_MOST.one) } as typeof doc;
  check("a reading over the size waits nowhere, and all together stay under a fixed size", F.tplHeld.hold("mem_vera", huge) === undefined && F.TPL_HELD_MOST.all <= 12_000_000 && F.tplHeld.count() === 0);
  const big = { ...doc, title: "x".repeat(F.TPL_HELD_MOST.one - 200) } as typeof doc;
  const many = Array.from({ length: 12 }, (_, i) => F.tplHeld.hold(`mem_${i}`, big));
  check("  so the last ones are read again instead", many.filter(Boolean).length === Math.floor(F.TPL_HELD_MOST.all / (F.TPL_HELD_MOST.one - 200 + 50)) && many.at(-1) === undefined, many.filter(Boolean).length);
  many.forEach((key1, i) => key1 && F.tplHeld.take(`mem_${i}`, key1));

  /* ================= 8. Merlin's six kinds ================= */
  console.log("\nMerlin's six kinds");
  const all = RD.READY.flatMap((k) => k.parts.flatMap((p) => [p.title, ...(p.body ?? "").split("\n")].map((l) => ({ k: k.sells, l }))));
  check("six kinds, each with a price, a place for proof and a signature", RD.READY.length === 6 && RD.READY.every((k) => ["cover", "heard", "proof", "investment", "accept"].every((x) => k.parts.some((p) => p.kind === x))));
  check("no line says a price, a dash nobody types, or a word that isn't plain", !all.some(({ l }) => /[\u2013\u2014]|\$\s?\d|\b(?:AI|LLM|leverage|utilize|synerg\w*|holistic|seamless\w*|cutting-edge|best-in-class)\b/i.test(l)), all.filter(({ l }) => /[\u2013\u2014]|\$\s?\d|\bAI\b/.test(l)));
  check("  and every blank in them is one Merlin asks for", all.every(({ l }) => (l.match(/\[[^\]]*\]/g) ?? []).every((b) => new RegExp(TP.TPL_BLANK.source).test(b))), all.filter(({ l }) => /\[/.test(l)));
  for (const k of RD.READY) {
    const r = await post({ op: "startKind", kind: k.sells });
    const s1 = await post({ op: "keepTemplate", id: r.j.id, changes: { price: { monthly: 6300 } } });
    const p1 = s1.status === 200 ? await P3.blank3(VERA, { companyName: "Norwood Dental", template: s1.j.template.id }, O) : null;
    check(`${k.sells}: started, saved and on a page for the next client`, r.status === 200 && s1.status === 200 && s1.j.template.source === "merlin" && !!p1 && p1.p3.blocks.length >= 6 && JSON.stringify(p1.p3.blocks).includes("Norwood Dental"), [r.status, s1.status, s1.j.error]);
  }
  const sell = await post({ op: "sell" });
  check("what they sell: each kind they keep, with its price and how often it was won", sell.status === 200 && sell.j.kinds.length >= 6 && sell.j.kinds.some((x: { name: string; line: string }) => x.name === "Monthly retainer"), sell.j);

  /* ================= 9. nobody finished it, and a closed account ================= */
  console.log("\nleft behind");
  const left = await F.readTemplate3(SAM, "Coppervale SOW.docx", paper(["The fee is $4,100 a month."]));
  const DAYS = TP.TPL_PENDING_DAYS;
  check("an upload waits for its member", (await lib("mem_sam"))?.pending?.id === left.id && DAYS === 7);
  await F.startKind3(VERA, "retainer", Date.now() + (DAYS + 1) * DAY);
  check("after 7 days it is gone, whoever opens Merlin next", !(await lib("mem_sam"))?.pending, await lib("mem_sam"));
  await F.readTemplate3(SAM, "Coppervale SOW.docx", paper(["The fee is $4,100 a month."]));
  await T.tableInternals.mutate((s, seed) => void T.tableInternals.purgeMember(s, seed, "mem_sam", new Date().toISOString()));
  check("a closed account takes its templates and its upload with it", !(await lib("mem_sam")) && !!(await lib("mem_vera")));

  /* ================= 10. files made to do harm ================= */
  console.log("\nfiles made to do harm");
  const hostile = async (name: string, buf: Buffer): Promise<{ say: string; ms: number }> => {
    const from = Date.now();
    const say = await F.readTemplate3(VERA, name, buf).then((r) => (r.rows.length || r.ask.length ? "read" : "empty"), (e: Error & { status?: number }) => (e.status === 422 ? e.message : `BROKE ${e.message}`));
    return { say, ms: Date.now() - from };
  };
  /** A file is read, or refused in one plain sentence. Never a crash, and never the server's time. */
  const safe = async (what: string, name: string, buf: Buffer, most = 12_000) => {
    const r = await hostile(name, buf);
    check(`${what}: ${r.say === "read" ? "read" : "refused in plain words"}, in time`, (r.say === "read" || /^[A-Z][^{}<>]{10,160}[.]$/.test(r.say)) && r.ms < most, r);
  };
  await safe("a Word file that unzips to 300 MB", "a.docx", zip({ "[Content_Types].xml": "<Types/>", "word/document.xml": Buffer.alloc(300_000_000, 32) }));
  await safe("a Word file with broken parts", "a.docx", zip({ "[Content_Types].xml": "<Types/>", "word/document.xml": "<w:document><w:body><w:p><w:r><w:t>half" }));
  await safe("a Word file cut in half", "a.docx", file.subarray(0, Math.floor(file.length / 2)));
  await safe("a PDF that is no PDF", "a.pdf", Buffer.from(`%PDF-1.7\n${"0 0 obj << /Length 9999999 >> stream ".repeat(4000)}`));
  await safe("a program with a Word name", "a.docx", Buffer.concat([Buffer.from("MZ"), Buffer.alloc(40_000, 7)]));
  await safe("a kind of file Merlin doesn't read", "a.exe", Buffer.alloc(2000, 1));
  await safe("an empty file", "a.md", Buffer.alloc(0));
  for (const [what, unit] of [["amounts", "$1 "], ["stars", "**a"], ["capitals", "Ab "], ["dots", ". "], ["brackets", "[a"], ["dashes and dates", "March 3 - "]] as const) await safe(`one endless line of ${what}`, "a.md", Buffer.from(`# The plan\n${unit.repeat(Math.ceil(120_000 / unit.length))}\n`));
  check("and Merlin still reads the next file", (await read(["The fee is $4,100 a month."])).price?.monthly === 4100);
};
await run();
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
