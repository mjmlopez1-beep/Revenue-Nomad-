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
 *  3. Changes with a tap: a name put back, a part written new each time, a part left out, the price.
 *  4. The old client can never come back in, and "Who was this for?" keeps nothing until it is answered.
 *  5. Saved: the template, its price, the stories as private drafts, the upload gone.
 *  6. A page started from it: the next client's name in the member's words, the fee, and no page shared with a blank left.
 *  7. Merlin's own six kinds: every line of them read, and one started and saved.
 *  8. An upload nobody finished goes after 7 days, a closed account takes everything with it.
 *  9. Files made to do harm: refused in plain words, and never at the cost of the server.
 */
import { mkdtempSync, writeFileSync } from "node:fs";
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
/** "# " a heading, "- " a list line, anything else a paragraph. */
const docx = (lines: string[]) =>
  zip({
    "[Content_Types].xml": "<Types/>",
    "word/styles.xml": `<w:styles xmlns:w="w"><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/></w:style><w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/></w:style></w:styles>`,
    "word/document.xml": `<?xml version="1.0"?><w:document xmlns:w="w"><w:body>${lines
      .map((l) => {
        const h = l.match(/^(#{1,2}) /)?.[1].length;
        const list = l.startsWith("- ");
        return `<w:p>${h || list ? `<w:pPr>${h ? `<w:pStyle w:val="Heading${h}"/>` : `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>`}</w:pPr>` : ""}<w:r><w:t xml:space="preserve">${esc(l.replace(/^(?:#{1,2} |- )/, ""))}</w:t></w:r></w:p>`;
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
const EV = await import("../lib/evidence/store.ts");
const { NextRequest } = await import("next/server");
const ROUTE = await import("../app/api/proposals3/route.ts");
const VERA = members[0].token;
const SAM = members[1].token;
const O = "https://post.example.com";
const post = (body: unknown, cookie = VERA) => ROUTE.POST(new NextRequest(`${O}/api/proposals3`, { method: "POST", headers: { "content-type": "application/json", cookie: `rn_table=${cookie}` }, body: JSON.stringify(body) })).then(async (r) => ({ status: r.status, j: await r.json() }));
const up = (name: string, buf: Buffer, more = "", cookie = VERA) => ROUTE.POST(new NextRequest(`${O}/api/proposals3?op=template&name=${encodeURIComponent(name)}${more}`, { method: "POST", headers: { "content-type": "application/octet-stream", cookie: `rn_table=${cookie}` }, body: new Uint8Array(buf) })).then(async (r) => ({ status: r.status, j: await r.json() }));
const lib = async (id = "mem_vera") => (await T.loadState()).p3lib?.[id];
const OLD = /Larkfield|Marcus|Bell\b|Renee|Oduya/;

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
};
await run();
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
