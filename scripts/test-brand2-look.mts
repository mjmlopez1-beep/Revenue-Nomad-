/**
 * Any company's branding on a proposal, the member's side (RN_P3_BRAND, lib/proposals/p3/look.ts and lookOps.ts, the Look panel).
 * The reader itself is checked by scripts/test-brand2.mts.
 *
 *   npx tsx scripts/test-brand2-look.mts
 *
 * In process on a made-up seed: Vera Tran, a fractional VP Sales at coppervale.example, and Dana Whitfield, whose email is at a
 * host many people share. The websites are made up too (scripts/brand-sites.mts), served on loopback. The real routes answer:
 * /api/proposals3 for the member, /api/sign for the client. Nothing leaves the machine, and the last part proves it.
 *
 *  1. The switch off: every page and answer as before, and the ops refuse.
 *  2. A new proposal wears the client's own look. The member's firm is read in the background, and is not shown to a client.
 *  3. Each change of the panel: colors, a logo, letters, corners, a website in any form, everything back, and what it refuses.
 *  4. A question: asked by name, answered with one tap, never in the way of a share. A logo the member uploads answers for a site
 *     that was shut, and for a company with no site.
 *  5. "Yours": the firm's own look, kept for every proposal, private to the member, gone with the account.
 *  6. What the client gets: the look as it was shown, frozen with the send, and nothing private in the raw answer.
 *  7. A site that is slow or shut to Merlin, and one that changed after the share or the acceptance.
 *  8. A draft from before the switch, a copy, an amendment.
 *  9. A website Merlin found that may be somebody else's: asked about, never worn. One on file, one typed, one that is nobody's.
 * 10. A hundred taps drawn at random: what the member said stays, and each brand keeps its own changes.
 * 11. The panel drawn in every state: its words, its buttons, and the page's style sheet.
 */
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import Module, { register } from "node:module";
import type { BrandChange, BrandView } from "../lib/proposals/brand/types";
import type { View3 } from "../lib/proposals/p3/server";
import { dice } from "./dice.mjs";

(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);

const dir = mkdtempSync(path.join(tmpdir(), "rn-brand2-look-"));
const DAY = 86_400_000;
const t0 = Date.now();
const iso = (ms: number) => new Date(t0 + ms).toISOString();
const root = path.join(import.meta.dirname, "..");
const src = (f: string) => readFileSync(path.join(root, f), "utf8");
const VERA = "tok-vera-look";
const DANA = "tok-dana-look";
const members = [
  { id: "mem_vera", name: "Vera Tran", email: "vera@coppervale.example", title: "Fractional VP Sales", token: VERA },
  { id: "mem_dana", name: "Dana Whitfield", email: "dana@gmail.example", title: "Fractional CFO", token: DANA },
];
const bill = { trialStartedAt: iso(-5 * DAY), trialEndsAt: iso(400 * DAY) };
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify({ builtAt: iso(-60 * DAY), members, companies: [{ id: "c_norw", fields: { name: "Norwood Dental", website: "norwood-dental.example", industry: "Healthcare", employees: "51–200", hq: "Austin, TX" } }], engagements: [], contacts: [] }));
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [], values: {}, unlocks: {}, seen: Object.fromEntries(members.map((m) => [m.id, iso(-DAY)])),
    profiles: { mem_vera: { function: "Sales", title: "Fractional VP Sales", onboarded: true }, mem_dana: { function: "Finance", title: "Fractional CFO", onboarded: true } },
    billing: { members: { mem_vera: bill, mem_dana: bill }, events: [], payments: [], ended: [] },
  }),
);
Object.assign(process.env, {
  RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_INTEL_SEED_KEY: Buffer.alloc(32, 7).toString("base64"), RN_ID_SECRET: "test-id-secret-look",
  RN_PUBLIC_URL: "https://post.example.com", RN_LOGO_LOOKUP: "off", RN_SCAN_TEST: "1", RN_FREE_COMPANY: "off", RN_DIGEST: "0", RN_AI_DRAFTS: "0", RN_UI2: "on", RN_CONTRACTS2: "1", RN_PROPOSALS: "on", RN_PROPOSALS3: "1",
  RN_BILLING: "1", STRIPE_SECRET_KEY: "sk_test_look", STRIPE_WEBHOOK_SECRET: "whsec_test_look", STRIPE_PRICE_MONTH: "price_month_look", STRIPE_PRICE_YEAR: "price_year_look",
  RESEND_API_KEY: "test-key-look", RN_EMAIL_FROM: "Merlin <post@example.com>", RN_EMAIL_API_URL: "http://127.0.0.1:9/fake-email",
});
for (const k of ["RN_P3_BRAND", "RN_BRAND_LOOKUP", "FIRECRAWL_API_KEY", "ANTHROPIC_API_KEY", "RN_SCAN", "RN_REQUIRE_SEED", "RN_RADAR", "RN_GOOGLE", "RN_GRANOLA", "RN_SEAL_KEY", "RN_ADMIN_EMAILS", "RN_SEND", "RN_SOON", "RN_EMAIL_REPLY_TO"]) delete process.env[k];

/** Everything that would leave the machine, refused and counted. The made-up mail service answers. */
const out: string[] = [];
globalThis.fetch = (async (input: RequestInfo | URL) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.startsWith("http://127.0.0.1:9/")) return new Response(JSON.stringify({ id: "fake" }), { status: 200 });
  out.push(url.slice(0, 80));
  throw new Error("The checks do not use the network.");
}) as typeof fetch;

const { NextRequest } = await import("next/server");
const React = (await import("react")).default;
(globalThis as { React?: unknown }).React = React;
const h = React.createElement;
const { renderToStaticMarkup } = await import("react-dom/server");
const { MADE, MARKS, logo, serve, svg } = await import("./brand-sites.mts");
const { brandOf, brandTest, forgetBrands, storedBrand } = await import("@/lib/proposals/brand/site");
const { TEXT_PAIRS, reads } = await import("@/lib/proposals/brand/look");
const { con } = await import("@/lib/proposals/brand/color");
const { LETTERS, CORNERS, LOGO_FILE_MAX, LOGO_TOO_BIG } = await import("@/lib/proposals/brand/types");
const { unpackLook, forgetLogos, pack, sweepLogos } = await import("@/lib/proposals/brand/logos");
const { SAY } = await import("@/lib/proposals/p3/lookOps");
const API = await import("../app/api/proposals3/route.ts");
const SIGN = await import("../app/api/sign/route.ts");
const OLD = await import("../app/api/proposals/route.ts");
const S3 = await import("@/lib/proposals/p3/server");
const T = await import("@/lib/table");
const { LookPanel, LOOK_SAY } = await import("@/app/post/proposals3/editor/Look");
const { BuyerPage } = await import("@/app/sign/Client3");
const sharp = (await import("sharp")).default;

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || detail === undefined ? "" : `\n      got ${JSON.stringify(detail)?.slice(0, 900)}`}`);
};
const part = (t: string) => console.log(`\n${t}`);

const slowed = (s: (typeof MADE)[string], domain: string, ms: number) => ({ ...s, domain, files: { ...s.files, "/": { ...s.files["/"], late: ms } } });
const slow = slowed(MADE.dunmere, "slow.example", 1_500);
const srv = await serve([...Object.values(MADE), slow]);
brandTest.opts = { resolve: async (d) => (d.endsWith(".example") ? ["127.0.0.1"] : []), allow: { loopback: true, port: srv.port } };

type Ans = View3 & { error?: string; status: number };
const call = async (mod: { POST: (r: never, c: never) => Promise<Response> }, url: string, body: BodyInit, type: string, token: string | null): Promise<Ans> => {
  const r = await mod.POST(new NextRequest(`https://post.example.com${url}`, { method: "POST", body, headers: { "content-type": type, ...(token ? { cookie: `rn_table=${token}` } : {}) } }) as never, { params: Promise.resolve({}) } as never);
  return { ...(JSON.parse(await r.text()) as View3), status: r.status };
};
const post = (body: Record<string, unknown>, token: string | null = VERA) => call(API as never, "/api/proposals3", JSON.stringify(body), "application/json", token);
const get = async (id: string, token = VERA): Promise<Ans> => {
  const r = await (API.GET as unknown as (r: never, c: never) => Promise<Response>)(new NextRequest(`https://post.example.com/api/proposals3?id=${id}`, { headers: { cookie: `rn_table=${token}` } }) as never, { params: Promise.resolve({}) } as never);
  return { ...(JSON.parse(await r.text()) as View3), status: r.status };
};
const up = (id: string, bytes: Uint8Array, type = "image/png", token: string | null = VERA) => call(API as never, `/api/proposals3?op=logo&id=${id}`, new Blob([bytes as BlobPart]), type, token);
const say = (id: string, c: BrandChange & { rev?: number }, token = VERA) => post({ op: "brand", id, ...c }, token);
const sign = (link: string) => call(SIGN as never, "/api/sign", JSON.stringify({ token: link.split("/").pop(), op: "view" }), "application/json", null) as unknown as Promise<Record<string, unknown> & { status: number }>;
const near = (a: string | undefined | null, b: string, far = 10) => !!a && Math.hypot(...[1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16))) <= far;
/** A blank page with a fee and a signer, ready to share. */
async function draft(companyName: string, site: string | null, token = VERA): Promise<Ans> {
  let v = await post({ op: "blank", companyName, ...(site ? { site } : {}) }, token);
  const id = v.proposal.id;
  const ids = (k: string) => v.p3.blocks.find((b) => b.kind === k)!.id;
  v = await post({ op: "patch", id, signer: { name: "Marcus Bell", email: "marcus@larkfield.example", title: "CEO" }, start: "Monday, January 11", daysAWeek: "2 days a week", money: { termMonths: 6, noticeDays: 30, rows: [{ id: "a", label: "Two days a week", amount: 9500, cadence: "monthly", source: "member" }] } }, token);
  v = await post({ op: "patch", id, block: { id: ids("cover"), heading: "Get your 60 open quotes signed", body: "What we heard, the first 90 days, and how we would work together." } }, token);
  v = await post({ op: "patch", id, block: { id: ids("summary"), heading: "Every quote gets a next step", body: "Sixty quotes are open today." } }, token);
  return v;
}
const page = (v: View3) => renderToStaticMarkup(h(BuyerPage as never, { c: v.preview, title: v.proposal.title, prepared: null, openUntil: null, pick: { option: null, on: [] }, open: true, onAccept: () => {}, accept: null } as never));
const stored = async (id: string) => (await T.loadState()).proposals!.find((p) => p.id === id)!;

/* ===================================================================================== */
part("1. The switch off");
let old: Ans;
{
  process.env.RN_BRAND_LOOKUP = "off";
  old = await draft("Larkfield Energy", "larkfield.example");
  check("a new proposal has the colors it had before, and no word of the new look in any answer", old.status === 200 && !("brand" in old) && !("look" in old.p3) && !!old.p3.brand && !("page" in old.preview.brand), { keys: Object.keys(old.preview.brand) });
  check("  the page's brand holds the same seven colors and logo as before, and nothing else", Object.keys(old.preview.brand).sort().join() === "accent,cover,ink,logo,onAccent,onCover,paper,source", Object.keys(old.preview.brand));
  check("  nothing of it is stored", !("look" in (await stored(old.proposal.id)).p3!));
  const html = page(old);
  check("  the page is drawn without it", !/k-look|k-lockup|--k-|@font-face|\/fonts\/brand\//.test(html));
  const a = await say(old.proposal.id, { main: "#123456" });
  const b = await up(old.proposal.id, new Uint8Array([1, 2, 3]));
  check("the panel's two calls answer 404", a.status === 404 && b.status === 404 && a.error === S3.P3_OFF && b.error === S3.P3_OFF, [a.status, a.error, b.status, b.error]);
  check("no website was opened", srv.asked.length === 0, srv.asked);
  delete process.env.RN_BRAND_LOOKUP;
}

/* ===================================================================================== */
part("2. A new proposal, with the switch on");
process.env.RN_P3_BRAND = "1";
let v: Ans;
let id: string;
const views: [string, BrandView, string?][] = [];
{
  v = await draft("Larkfield Energy", "larkfield.example");
  id = v.proposal.id;
  const b = v.brand!;
  views.push(["a new page", b]);
  check("it wears the client's own logo, colors and letters, with nothing to ask", b.whose === "client" && !!b.page.logo && near(b.main, "#0f2438") && near(b.second, "#f2a52e") && !b.ask.length && !b.changed.length && v.preview.brand.whose === "client", { main: b.main, second: b.second, ask: b.ask.map((q) => q.say) });
  check("  the page and the panel hold the same look", JSON.stringify(v.preview.brand.page) === JSON.stringify(b.page));
  check("  every word on it is readable", reads(b.page.theme));
  check("  the older fields say the same colors, for code that reads those", v.preview.brand.cover === b.page.theme.cover && v.p3.brand.cover === b.page.theme.cover);
  check("the client's tile is called what the member calls them", b.client.name === "Larkfield Energy" && b.client.site === "larkfield.example" && b.client.ready && !!b.client.logo);
  // Read in the background: the page says so ("soon") until it is done.
  let later = await get(id);
  for (const end = Date.now() + 20_000; later.brand!.soon && Date.now() < end; later = await get(id)) await new Promise((ok) => setTimeout(ok, 50));
  check("the member's own firm is found from their email, in the background, and shown on its tile", later.brand!.yours.site === "coppervale.example" && !!later.brand!.yours.logo && !later.brand!.soon, later.brand!.yours.site);
  check("  the client is not told of it: the member has not said it is right", !("other" in later.preview.brand));
  const dana = await draft("Norwood Dental", "norwood-dental.example", DANA);
  check("a member whose email is at a shared mail host is not given that host's look", dana.brand!.yours.site === null && !dana.brand!.yours.logo && !srv.asked.some((x) => x.startsWith("gmail.")), dana.brand!.yours);
  const html = page(v);
  check("the page is drawn in it: its class, its values, its logo with a name to read out, and one or two fonts from our own server", /class="c3-shell[^"]* k-look/.test(html) && html.includes(`--k-cover:${b.page.theme.cover}`) && html.includes(b.page.logo!.src) && /alt="Larkfield Energy"|alt="Larkfield"/.test(html) && (html.match(/@font-face/g) ?? []).length === b.page.fonts.length && !/https?:\/\/(?!post\.example\.com)/.test(html.replace(/xmlns(:\w+)?="[^"]+"/g, "")), html.slice(0, 300));
}

/* ===================================================================================== */
part("3. Each change");
{
  const was = v.brand!;
  const act = async (name: string, c: BrandChange, ok: (b: BrandView, v: Ans) => boolean) => {
    const r = await say(id, c);
    if (r.brand) views.push([name, r.brand]);
    check(name, r.status === 200 && !!r.brand && reads(r.brand.page.theme) && ok(r.brand, r), { status: r.status, error: r.error, changed: r.brand?.changed, main: r.brand?.main, letters: r.brand?.letters });
    if (r.status === 200) v = r;
  };
  await act("a main color typed with no #, in capitals, three digits: taken", { main: "53A" }, (b) => b.main === "#5533aa" && b.changed.join() === "main" && b.colors.some((c) => c.hex === "#5533aa" && c.from === "yours"));
  await act("a second color", { second: "#ffe600" }, (b) => b.second === "#ffe600" && b.changed.join() === "main,second");
  await act("the main color put back", { main: null }, (b) => b.main === was.main && b.changed.join() === "second");
  for (const l of LETTERS) await act(`${l} letters`, { letters: l }, (b) => b.letters === l && b.page.fonts.length <= 2);
  for (const c of CORNERS) await act(`${c} corners`, { corners: c }, (b) => b.corners === c && b.page.theme.r === { square: "2px", soft: "10px", round: "99px" }[c]);
  await act("the name in place of the logo", { logo: "none" }, (b, x) => !b.page.logo && b.logo === null && b.page.name === "Larkfield Energy" && /<b>Larkfield Energy<\/b>/.test(page(x)));
  const others = v.brand!.logos.filter((l) => l.id !== "up");
  await act("a logo from the site", { logo: others[0].id }, (b) => b.logo === others[0].id && !!b.page.logo);
  await act("everything back", { reset: true }, (b) => !b.changed.length && JSON.stringify(b.page) === JSON.stringify(was.page));
  await act("two changes in one", { letters: "bold", corners: "round" }, (b) => b.changed.join() === "letters,corners");

  const before = JSON.stringify((await stored(id)).p3!.look);
  for (const [what, c, words] of [
    ["a color that is not one", { main: "purpleish" }, SAY.color], ["one too long", { second: "#12345678901" }, SAY.color], ["a number", { main: 7 }, SAY.color],
    ["a logo that is not there", { logo: "zz" }, SAY.logo], ["an upload that never was", { logo: "up" }, SAY.logo],
    ["letters nobody offers", { letters: "comic" }, SAY.letters], ["corners nobody offers", { corners: "star" }, SAY.corners],
    ["a website that is not one", { site: "not a site" }, SAY.site.client], ["an empty one", { site: "" }, SAY.site.client], ["an address on this machine", { site: "127.0.0.1" }, SAY.site.client],
  ] as const) {
    const r = await say(id, c as unknown as BrandChange);
    check(`refused, in words: ${what}`, r.status >= 400 && r.status < 500 && r.error === words, [r.status, r.error]);
  }
  check("  and nothing changed", JSON.stringify((await stored(id)).p3!.look) === before);
  const stale = await say(id, { main: "#111111", rev: 1 });
  check("an answer to an older version of the page is refused", stale.status === 409, [stale.status, stale.error]);

  const asked = srv.asked.length;
  let asks = 0;
  for (const typed of ["https://WWW.Birchwell.Example/pricing?x=1#top", "hello@birchwell.example", " birchwell.example/ "]) {
    let r = await say(id, { site: typed });
    // Its page names another company: one tap says it is theirs all the same.
    if (r.brand!.ask[0]?.what === "company") asks++, (r = await say(id, r.brand!.ask[0].choices[0].pick));
    check(`a website typed as "${typed.trim()}"`, r.status === 200 && r.brand!.client.site === "birchwell.example" && near(r.brand!.main, "#e8ff2a") && r.p3.site === "birchwell.example", [r.status, r.error, r.brand?.client.site, r.brand?.main]);
    v = r;
  }
  check("  its page names another company, so Merlin asked, once", asks === 1, asks);
  check("  read once, and the look started again from there", srv.asked.slice(asked).filter((x) => x === "birchwell.example/").length === 1 && !v.brand!.changed.length);
  check("  the proposal keeps its client's name", v.proposal.company.name === "Larkfield Energy" && v.brand!.client.name === "Larkfield Energy");
  v = await say(id, { site: "larkfield.example" });

  const art = svg(logo(MARKS.ring("#0a7a4a"), "larkfield", "#0a2a1a")).body as string;
  const png = new Uint8Array(await sharp(Buffer.from(art), { density: 200 }).png().toBuffer());
  const u = await up(id, png);
  if (u.brand) views.push(["an uploaded logo", u.brand]);
  check("an uploaded logo is used at once, at a size like any other, and can be picked again", u.status === 200 && u.brand!.logo === "up" && u.brand!.logos[0].from === "upload" && u.brand!.changed.includes("logo") && u.brand!.page.logo!.src.startsWith("data:image/png;base64,") && u.brand!.page.logo!.w <= 400, [u.status, u.error]);
  const back = await say(id, { reset: true });
  const again = await say(id, { logo: "up" });
  check("  undone, it stays at hand", back.brand!.logo !== "up" && back.brand!.logos.some((l) => l.id === "up") && again.brand!.logo === "up", [back.brand!.logo, back.brand!.logos.map((l) => l.id)]);
  const big = await up(id, new Uint8Array(LOGO_FILE_MAX + 1));
  const text = await up(id, new Uint8Array(Buffer.from("not a picture")), "image/png");
  check("  a file over 2 MB and one that is no picture are refused, in words", big.status === 413 && big.error === LOGO_TOO_BIG && text.status === 400 && /PNG or SVG/.test(text.error ?? ""), [big.status, big.error, text.status, text.error]);
  const theirs = await say(id, { main: "#123456" }, DANA);
  const nobody = await call(API as never, "/api/proposals3", JSON.stringify({ op: "brand", id, main: "#123456" }), "application/json", null);
  check("another member, or nobody, cannot change it", theirs.status === 404 && nobody.status === 401 && (await up(id, png, "image/png", DANA)).status === 404, [theirs.status, nobody.status]);
  await say(id, { reset: true });
  const log = (await stored(id)).p3!.log.map((l) => l.text);
  check("the change log says each in plain words", ["Main color: #5533aa", "Main color put back", "Letters: Classic", "Corners: Square", "Logo: the name in letters", "Look put back to what was read", "Logo uploaded", "Look read from birchwell.example"].every((x) => log.includes(x)), log);
}

/* ===================================================================================== */
part("4. A question");
{
  const k = await draft("Kestrel Bio", "kestrelbio.example");
  const b = k.brand!;
  views.push(["a question about the color", b]);
  check("it is asked by the name on the proposal, with the logo's colors to tap, while the page is plain", b.ask[0]?.say === "Which color belongs to Kestrel Bio?" && b.ask[0].choices.length === 4 && b.ask[0].choices.every((c) => /^[A-Z][a-z]+( [a-z]+)?$/.test(c.label)) && !!b.page.logo, b.ask);
  const line = k.ready.find((r) => r.id === "look");
  check("  it is an optional line of the ready check, and the page can be shared without it", !!line && line.label === b.ask[0].say && "soft" in line && k.canShare, k.ready);
  const r = await post({ op: "brand", id: k.proposal.id, ...b.ask[0].choices[2].pick });
  views.push(["answered", r.brand!]);
  check("  one tap answers it, and the question is gone from both", r.brand!.main === b.ask[0].choices[2].hex && !r.brand!.ask.length && !r.ready.some((x) => x.id === "look"));
  const g = await draft("Birchwell Software", "guarded.example");
  views.push(["a site that does not let Merlin in", g.brand!]);
  check("a site that does not let Merlin in: the plain look with the name, the reason, and a question", !g.brand!.page.logo && g.brand!.page.name === "Birchwell Software" && g.brand!.why === "guarded.example does not let Merlin read it." && g.brand!.ask[0].say === "Do you have a logo for Birchwell Software?" && g.canShare, [g.brand!.why, g.brand!.ask]);
  const named = await say(g.proposal.id, { logo: "none" });
  check('  "Use the name" settles the logo, and the color is asked next', named.brand!.ask.length === 1 && named.brand!.ask[0].what === "color" && named.brand!.changed.includes("logo"), named.brand!.ask);
  const none = await draft("Pinecrest Labs", null);
  views.push(["no website yet", none.brand!]);
  check("no website on file: Merlin asks for it by name", none.brand!.ask[0].say === "What is the website of Pinecrest Labs?" && !none.brand!.client.ready && none.canShare, none.brand!.ask);
  const m = await draft("Harborline Data", "harborline-old.example");
  views.push(["an address that is another company's now", m.brand!]);
  check("an address that opens another company: that company's brand is not used, and Merlin asks", !m.brand!.page.logo && m.brand!.ask[0].say === "Is birchwell.example the website of Harborline Data now?" && !m.brand!.page.theme.cover.startsWith("#e8"), m.brand!.ask);
  const yes = await post({ op: "brand", id: m.proposal.id, ...m.brand!.ask[0].choices[0].pick });
  check("  a yes reads that site", yes.brand!.client.site === "birchwell.example" && !!yes.brand!.page.logo && !yes.brand!.ask.length);

  // The member's own copy of the logo, where the website gave none.
  const png = async (mark: string, letters: string) => new Uint8Array(await sharp(Buffer.from(svg(logo(mark, "coppervale", letters)).body as string), { density: 200 }).png().toBuffer());
  const green = await png(MARKS.ring("#0a7a4a"), "#0a7a4a");
  const shut = await draft("Coppervale Health", "shut.example");
  const given = await up(shut.proposal.id, green);
  views.push(["a logo given for a site that was shut", given.brand!]);
  const quiet = (x: Ans) => !x.brand!.ask.length && !x.brand!.why && !x.ready.some((r) => r.id === "look");
  check("a site that was shut, and one upload: the page wears the logo and its color, with nothing left to ask or explain", shut.brand!.ask[0].say === "Do you have a logo for Coppervale Health?" && quiet(given) && near(given.brand!.page.theme.cover, "#0a7a4a") && near(given.brand!.main, "#0a7a4a") && given.brand!.logo === "up", { ask: given.brand!.ask, why: given.brand!.why, cover: given.brand!.page.theme.cover });
  const next = await get(shut.proposal.id);
  check("  the next visit shows the same page, and so does what is kept", JSON.stringify(next.brand!.page) === JSON.stringify(given.brand!.page) && JSON.stringify(unpackLook((await stored(shut.proposal.id)).p3!.look!).page) === JSON.stringify(given.brand!.page) && next.preview.brand.cover === given.brand!.page.theme.cover);
  const words = await say(shut.proposal.id, { logo: "none" });
  check('  "the name" in its place keeps the color', !words.brand!.page.logo && near(words.brand!.page.theme.cover, "#0a7a4a") && quiet(words));
  const undone = await say(shut.proposal.id, { reset: true });
  check("  undone, Merlin asks again, and the upload stays at hand", undone.brand!.ask[0]?.what === "logo" && undone.brand!.why === "shut.example does not let Merlin read it." && !undone.brand!.page.logo && undone.brand!.logos.some((l) => l.id === "up"), undone.brand!.ask);
  const many = await up(shut.proposal.id, await png(MARKS.four("#d92027", "#1f7a4d", "#2456c7", "#f2c500"), "#111111"));
  views.push(["a logo in many colors given", many.brand!]);
  check("  a logo in many colors: its own colors are the ones to tap", many.brand!.ask.length === 1 && many.brand!.ask[0].say === "Which color belongs to Coppervale Health?" && many.brand!.ask[0].choices.map((c) => c.label).sort().join() === "Blue,Green,Red,Yellow", many.brand!.ask);
  const tapped = await say(shut.proposal.id, many.brand!.ask[0].choices.find((c) => c.label === "Blue")!.pick);
  check("  one tap, and nothing is left to ask", quiet(tapped) && near(tapped.brand!.page.theme.cover, "#2456c7"), [tapped.brand!.ask, tapped.brand!.page.theme.cover]);
  const bare = await up(none.proposal.id, green);
  views.push(["a logo given with no website", bare.brand!]);
  check("a company with no website: its logo is enough, and Merlin stops asking for one", quiet(bare) && near(bare.brand!.page.theme.cover, "#0a7a4a") && bare.brand!.client.ready && bare.brand!.client.site === null, bare.brand!.ask);
  const taken = await say(m.proposal.id, { site: "harborline-old.example" }).then((x) => up(x.proposal.id, green));
  check("  an address that is another company's now: the same", quiet(taken) && !/birchwell/i.test(JSON.stringify(taken.preview)), taken.brand!.ask);
  const nameless = await draft("Juniper Field", "icons.example");
  // Its page says "Welcome" and no name.
  const which = await say(nameless.proposal.id, nameless.brand!.ask[0].choices[0].pick);
  const first = await say(which.proposal.id, which.brand!.ask[0].choices[0].pick);
  check('"Which logo?" answered with one of those found: its color comes with it', nameless.brand!.ask[0].what === "company" && which.brand!.ask[0].say === "Which logo belongs to Juniper Field?" && quiet(first) && near(first.brand!.page.theme.cover, "#cc2222"), [first.brand!.ask, first.brand!.page.theme.cover]);
  const firm = await say(shut.proposal.id, { whose: "yours" }, DANA);
  check("  not by another member", firm.status === 404);
  const hers = await draft("Dunmere Freight", "dunmere.example", DANA);
  await say(hers.proposal.id, { whose: "yours" }, DANA);
  const own = await up(hers.proposal.id, green, "image/png", DANA);
  check("a firm with no website: its logo is enough too, on every proposal", quiet(own) && near(own.brand!.page.theme.cover, "#0a7a4a") && own.brand!.yours.ready && (await T.loadState()).p3lib!.mem_dana.own!.site === "", own.brand!.ask);
  await T.tableInternals.mutate((s) => void delete s.p3lib!.mem_dana.own);
}

/* ===================================================================================== */
part('5. "Yours"');
{
  const y = await say(id, { whose: "yours" });
  views.push(["the member's own firm", y.brand!]);
  check("the page wears the member's firm's look", y.brand!.whose === "yours" && near(y.brand!.main, "#4a1a3c", 14) && y.brand!.page.logo!.src === y.brand!.yours.logo && y.preview.brand.whose === "yours", [y.brand!.main]);
  check("  the client's page holds that look alone", !("other" in y.preview.brand) && !JSON.stringify(y.preview).includes("0f2438"));
  await say(id, { corners: "square" });
  const n = await draft("Dunmere Freight", "dunmere.example");
  check("the next proposal starts in its client's look, and its page has nothing of the firm's", n.brand!.whose === "client" && near(n.brand!.main, "#6b3f1d") && !("other" in n.preview.brand) && !!n.brand!.yours.logo && !JSON.stringify(n.preview).includes(n.brand!.yours.logo), n.brand!.main);
  const n2 = await say(n.proposal.id, { whose: "yours" });
  check('  "Yours" there has what was changed before', n2.brand!.changed.join() === "corners" && n2.brand!.page.theme.r === "2px");
  const c = await say(n.proposal.id, { whose: "client", second: "#00aa88" });
  const c2 = await get(id);
  check("a change to a client's look stays on that proposal, and the firm's is not touched by it", c.brand!.second === "#00aa88" && c2.brand!.changed.join() === "corners" && c2.brand!.second !== "#00aa88");
  const dana = await draft("Larkfield Energy", "larkfield.example", DANA);
  check("another member's proposal for the same client has neither the changes nor the firm", dana.brand!.whose === "client" && !dana.brand!.changed.length && !dana.brand!.yours.logo && !JSON.stringify(dana).includes("coppervale"));
  const typed = await say(dana.proposal.id, { whose: "yours", site: "millbrook.example" }, DANA);
  check("a member with a shared mail address types their firm's website once", typed.brand!.whose === "yours" && typed.brand!.yours.site === "millbrook.example" && !!typed.brand!.page.logo && typed.p3.site === "larkfield.example", [typed.error, typed.brand?.yours.site]);
  const bad = await say(dana.proposal.id, { whose: "yours", site: "my firm" }, DANA);
  check("  a website that is not one is refused for the firm in its own words", bad.error === SAY.site.yours, bad.error);
  const lib = await post({ op: "library" });
  const list = await post({ op: "list" });
  check("the firm's look is in no list and no library answer", !/coppervale|"own"/.test(JSON.stringify(lib)) && !/"own"|"picks"/.test(JSON.stringify(list)));
  const s = await T.loadState();
  check("  it is kept with the member's private library", s.p3lib!.mem_vera.own!.site === "coppervale.example" && s.p3lib!.mem_vera.own!.picks.corners === "square" && s.p3lib!.mem_dana.own!.site === "millbrook.example");
  v = await say(id, { whose: "client" });
  const moving = await post({ op: "patch", id: n2.proposal.id, site: "birchwell.example" });
  const moved = await say(n2.proposal.id, moving.brand!.ask[0].choices[0].pick);
  check("the client's website changed elsewhere in the editor: one tap, as its page names another company, and the look follows", moving.brand!.ask[0].what === "company" && !moving.brand!.page.logo && moved.brand!.client.site === "birchwell.example" && near(moved.brand!.main, "#e8ff2a"), moved.brand!.main);
  await say(n2.proposal.id, { whose: "yours" });
  const moved2 = await post({ op: "patch", id: n2.proposal.id, site: "norwood-dental.example" });
  check('  a page in "Yours" stays in it', moved2.brand!.whose === "yours" && moved2.p3.site === "norwood-dental.example" && !near(unpackLook((await stored(n2.proposal.id)).p3!.look!).other?.theme.cover, "#e8ff2a", 60), moved2.brand!.whose);
}

/* ===================================================================================== */
part("6. What the client gets");
let link = "";
{
  await say(id, { second: "#1188cc" });
  const shown = (await get(id)).preview.brand;
  const live = await post({ op: "publish", id });
  link = live.link ?? "";
  views.push(["a live page", live.brand!, "Move this proposal back to draft to change its look."]);
  check("the page goes live in the look the member was shown", live.status === 200 && live.state === "live" && JSON.stringify(live.preview.brand) === JSON.stringify(shown), [live.status, live.error]);
  const raw = await sign(link);
  const text = JSON.stringify(raw);
  check("the client's answer holds that look, whole", raw.status === 200 && text.includes(JSON.stringify(shown.page)), text.slice(0, 200));
  check("  and nothing of how it was made: no picks, no colors found, no question, no reason, no website of the member's, no library", !/"(picks|logos|colors|ask|why|sure|trust|site|own|p3lib|upload|domain)":|mem_vera|kestrel|birchwell/i.test(text), text.match(/"(picks|logos|colors|ask|why|sure|trust|site|own|p3lib|upload|domain)":/g));
  const c = await say(id, { main: "#ff0000" });
  const cu = await up(id, new Uint8Array([1]));
  check("a live page's look cannot be changed, and the answer says what to do", c.status === 409 && /draft/i.test(c.error ?? "") && cu.status >= 400, [c.status, c.error]);
  const d = await post({ op: "mark", id, state: "draft" });
  const e = await say(id, { second: null });
  check("  back in draft it can", d.status === 200 && e.status === 200 && !e.brand!.changed.includes("second"));
  const second = await post({ op: "publish", id });
  check("  and the next link has the new one", (await sign(second.link!)).status === 200 && !JSON.stringify(await sign(second.link!)).includes("#1188cc"));
  link = second.link!;
}

/* ===================================================================================== */
part("7. Slow, shut, and changed since");
{
  const s = await post({ op: "blank", companyName: "Dunmere Freight" });
  const t1 = performance.now();
  const typed = await say(s.proposal.id, { site: "slow.example" });
  check("a slow website answers once it is in, within the panel's few seconds", typed.status === 200 && !!typed.brand!.page.logo && performance.now() - t1 < 6_000, [typed.error, typed.brand?.why]);
  const shut = await draft("Coppervale Health", "shut.example");
  views.push(["a site that says no to every reader", shut.brand!]);
  check("a site whose robots.txt says no: only that file was asked for, the page is plain, and Merlin asks", srv.asked.filter((x) => x.startsWith("shut.")).every((x) => x.endsWith("/robots.txt")) && shut.brand!.why === "shut.example does not let Merlin read it." && !shut.brand!.page.logo && shut.canShare);
  const live = await post({ op: "publish", id: shut.proposal.id });
  check("  it can be shared as it is", live.state === "live" && (await sign(live.link!)).status === 200);

  // The client's website is redesigned after the page went out.
  const text0 = JSON.stringify(await sign(link));
  const mine = brandTest.dir;
  forgetBrands();
  const file = await storedBrand("larkfield.example");
  const other = await storedBrand("birchwell.example");
  const { createHash } = await import("node:crypto");
  const at = path.join(dir, "brands", `${createHash("sha256").update("larkfield.example").digest("hex").slice(0, 32)}.json`);
  const kept = JSON.parse(readFileSync(at, "utf8"));
  writeFileSync(at, JSON.stringify({ ...kept, read: { ...other, domain: "larkfield.example" } }));
  forgetBrands();
  check("a client's website redesigned since: a draft follows it", near((await storedBrand("larkfield.example"))!.main, "#e8ff2a") && !!file && mine === undefined);
  check("  the page that went out does not", JSON.stringify(await sign(link)) === text0 && (await get(id)).preview.brand.page!.theme.cover !== other!.main);
  const hand = await draft("Larkfield Energy", "larkfield.example");
  const agreed = await post({ op: "mark", id: hand.proposal.id, state: "accepted" });
  const look = JSON.stringify(agreed.preview.brand.page);
  views.push(["an accepted page", agreed.brand!, "An accepted proposal keeps the look it was agreed in."]);
  writeFileSync(at, JSON.stringify(kept));
  forgetBrands();
  const later = await get(hand.proposal.id);
  check("  nor one marked accepted by hand", later.p3.accepted !== undefined && JSON.stringify(later.preview.brand.page) === look && near(later.brand!.main, "#0f2438") && JSON.stringify(later.brand!.page) === look, [later.preview.brand.page?.theme.cover]);
  const no = await say(hand.proposal.id, { main: "#ff0000" });
  check("  an accepted one refuses a change", no.status === 409, [no.status, no.error]);

  const am = await post({ op: "amend", id: hand.proposal.id });
  const dup = await post({ op: "duplicate", id });
  // A read past its day.
  writeFileSync(at, JSON.stringify({ ...kept, until: Date.now() - 1_000 }));
  forgetBrands();
  const n7 = srv.asked.length;
  await Promise.all([sign(link), get(id), get(hand.proposal.id)]);
  check("a read past its day: a page with its client, or agreed, opens no website", srv.asked.length === n7, srv.asked.slice(n7));
  let old7 = await get(dup.proposal.id);
  check("  a draft keeps its look while the website is read again", !!old7.brand!.page.logo && old7.brand!.reading === "larkfield.example", old7.brand!.reading);
  while (old7.brand!.reading) await new Promise((ok) => setTimeout(ok, 50)), (old7 = await get(dup.proposal.id));
  check("  and then has what it says today", srv.asked.length > n7 && JSON.parse(readFileSync(at, "utf8")).until > Date.now() && near(old7.brand!.main, "#0f2438"), old7.brand!.main);
  check("an amendment and a copy start in the look of the page they come from, and can change it", am.status === 200 && am.brand!.whose === "client" && !!am.brand!.page.logo && dup.status === 200 && !!dup.brand!.page.logo && (await say(dup.proposal.id, { letters: "classic" })).brand!.letters === "classic" && (await get(id)).brand!.letters !== "classic");
}

/* ===================================================================================== */
part("7b. A logo is kept once, and pointed at");
{
  const KEEP = path.join(dir, "members", "mem_vera", "logos");
  const a = await draft("Dunmere Freight", "dunmere.example");
  const files = () => readdirSync(KEEP).filter((f) => /^[0-9a-f]{40}$/.test(f)).length;
  const n0 = files();
  const heavy = await up(a.proposal.id, await sharp({ create: { width: 700, height: 260, channels: 3, background: "#ffffff" } }).composite([{ input: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="200"><defs><linearGradient id="g"><stop stop-color="#0a7a4a"/><stop offset="1" stop-color="#0a9a7a"/></linearGradient></defs><rect width="200" height="200" fill="url(#g)"/><rect x="230" y="40" width="60" height="160" fill="#0a7a4a"/><rect x="310" y="40" width="60" height="160" fill="#0a7a4a"/><rect x="390" y="40" width="60" height="160" fill="#0a7a4a"/></svg>') }]).png().toBuffer());
  const copies = await Promise.all([1, 2, 3].map(() => post({ op: "duplicate", id: a.proposal.id })));
  const went = await post({ op: "publish", id: a.proposal.id });
  const st = await T.loadState();
  const mine = st.proposals!.filter((p) => p.memberId === "mem_vera");
  check("three copies and a share of a page with an uploaded logo: one more file, and no picture in the members' database", heavy.status === 200 && copies.every((c) => c.status === 200) && went.state === "live" && files() === n0 + 1 && !JSON.stringify([mine.map((p) => p.p3?.look), mine.flatMap((p) => p.sends.map((x) => x.doc.p3?.brand)), st.p3lib]).includes("data:image"), { files: files() - n0, live: went.state, error: went.error, status: copies.map((c) => c.status) });
  const kept = JSON.stringify((await stored(a.proposal.id)).p3!.look);
  check("  a kept look is a few thousand letters", kept.length < 4_000, kept.length);
  const raw = JSON.stringify(await sign(went.link!));
  check("  the client's page has the picture itself, and no pointer or member's id", raw.includes(heavy.brand!.page.logo!.src) && !/logo:mem_|mem_vera/.test(raw));
  check("  nor has any answer to the member", !/logo:mem_/.test(JSON.stringify([went, copies, await get(a.proposal.id)])));
  const name = /logo:mem_vera\/([0-9a-f]{40})/.exec(kept)![1];
  const words = readFileSync(path.join(KEEP, name), "utf8");
  rmSync(path.join(KEEP, name));
  forgetLogos();
  const lost = (await sign(went.link!)) as unknown as { doc: { p3: { brand: { page: { logo: unknown; name: string } } } } };
  check("  the file gone: the name in letters stands there, and the page opens", lost.doc.p3.brand.page.logo === null && lost.doc.p3.brand.page.name === "Dunmere Freight");
  writeFileSync(path.join(KEEP, name), words);
  const spare = pack("mem_vera", `data:image/png;base64,${Buffer.from("spare").toString("base64")}`).split("/")[1];
  const all = JSON.stringify(st.proposals);
  const soon = await sweepLogos("mem_vera", all);
  const late = await sweepLogos("mem_vera", all, Date.now() + 40 * DAY);
  check("  one nobody points at goes after a month, not before, and none in use goes", soon === 0 && late >= 1 && !readdirSync(KEEP).includes(spare) && readdirSync(KEEP).includes(name), [soon, late]);
  // A look that came in between the last answer and "Share".
  const s1 = await draft("Dunmere Freight", "dunmere.example");
  const no = await post({ op: "publish", id: s1.proposal.id, look: "0123456789abcdef" });
  const yes = await post({ op: "publish", id: s1.proposal.id, look: s1.brand!.mark });
  check("a page whose look changed since it was last shown is not shared: the member sees it first", no.status === 409 && /look just changed/.test(no.error ?? "") && yes.state === "live", [no.status, no.error, yes.error]);
}

/* ===================================================================================== */
part("7c. Whose website it is");
{
  const wide = await draft("Larkfield Energy", "larkfield.example");
  await up(wide.proposal.id, new Uint8Array(Buffer.from(logo(MARKS.waves("#d2203a"), "larkfield", "#d2203a"))), "image/svg+xml");
  await say(wide.proposal.id, { main: "#d2203a" });
  const copy = await post({ op: "duplicate", id: wide.proposal.id });
  const rename = (id2: string, name: string) => T.tableInternals.mutate((s) => void (s.proposals!.find((p) => p.id === id2)!.companyName = name));
  await rename(copy.proposal.id, "Larkfield Energy Inc");
  const same = await get(copy.proposal.id);
  check("a client's name put right keeps the look", same.brand!.logo === "up" && same.brand!.main === "#d2203a", [same.brand!.logo, same.brand!.main]);
  await rename(copy.proposal.id, "Pinecrest Labs");
  const other = await get(copy.proposal.id);
  check("a copy whose client is another one has nothing of the first: no logo, no color, and Merlin asks", !other.brand!.page.logo && other.brand!.main !== "#d2203a" && !other.brand!.logos.length && !JSON.stringify(other.preview).includes("d2203a") && other.brand!.ask.length > 0, [other.brand!.logo, other.brand!.main, other.brand!.ask]);
  const shared = await post({ op: "publish", id: copy.proposal.id });
  check("  nor is anything of the first shared", shared.state === "live" && !/d2203a|Larkfield Energy"/.test(JSON.stringify(((await sign(shared.link!)) as { doc?: { p3?: { brand?: unknown } } }).doc?.p3?.brand)), shared.error);

  // The same through the older door: a copy made and renamed there, for a client one letter away.
  const older = (body: Record<string, unknown>) => call(OLD as never, "/api/proposals", JSON.stringify(body), "application/json", VERA) as unknown as Promise<{ id?: string; proposal?: { id: string }; error?: string; link?: string }>;
  const idOf = (r: { id?: string; proposal?: { id: string } }) => r.proposal?.id ?? r.id ?? "";
  await say(wide.proposal.id, { site: "larkfield.example" });
  const first = await get(wide.proposal.id);
  const twin = idOf(await older({ op: "duplicate", id: wide.proposal.id }));
  const named = await older({ op: "update", id: twin, companyName: "Parkfield Energy" });
  const park = await get(twin);
  const theirs = /d2203a|0f2438|f2a52e|logo:/i;
  check("a copy renamed to a client one letter away has nothing of the first, and Merlin asks", !!first.brand!.page.logo && !!twin && !named.error && park.proposal.company.name === "Parkfield Energy" && !park.brand!.page.logo && !park.brand!.logos.length && !theirs.test(JSON.stringify(park.preview.brand)) && park.brand!.ask[0]?.say === "Is larkfield.example the website of Parkfield Energy?", { named: named.error, name: park.proposal.company.name, ask: park.brand!.ask, logo: !!park.brand!.page.logo });
  const { client3 } = await import("@/lib/proposals/p3/client");
  const raw = (await T.loadState()).proposals!.find((p) => p.id === twin)!;
  const straight = client3(raw as never, { name: "Vera Tran", title: "", email: "" });
  check("  nor does the page built from it without a visit to the editor", straight.brand.page!.name === "Parkfield Energy" && !straight.brand.page!.logo && !theirs.test(JSON.stringify(straight.brand)), straight.brand);
  const yes = await say(twin, park.brand!.ask[0].choices[0].pick);
  await older({ op: "update", id: twin, companyName: "Larkfeild Energy" });
  const again = await get(twin);
  check('  a "Yes, it is" said for one name is not carried to the next', !!yes.brand!.page.logo && again.brand!.ask[0]?.say === "Is larkfield.example the website of Larkfeild Energy?" && !again.brand!.page.logo, again.brand!.ask);

  // Out with a client, or agreed, before the switch: it stays as it was, and Merlin reads nothing for it.
  process.env.RN_P3_BRAND = "0";
  const before = [await draft("Larkfield Energy", "larkfield.example"), await draft("Larkfield Energy", "larkfield.example")];
  for (const x of before) await post({ op: "publish", id: x.proposal.id });
  await post({ op: "mark", id: before[1].proposal.id, state: "accepted" });
  const looked = await Promise.all(before.map((x) => get(x.proposal.id)));
  process.env.RN_P3_BRAND = "1";
  const since = await Promise.all(before.map((x) => get(x.proposal.id)));
  const asIs = (v: Ans) => JSON.stringify([v.preview, v.p3.brand, v.state]);
  check("a page out or agreed before the switch never changes its look, nor offers to", looked.map((v) => v.state).join() === "live,accepted" && since.every((v, i) => asIs(v) === asIs(looked[i]) && !("brand" in v)), since.map((v) => [v.state, Object.keys(v.preview.brand)]));
  const drafted = await post({ op: "mark", id: before[0].proposal.id, state: "draft" });
  check("  back in draft, the first can wear one", !!drafted.brand, drafted.error);
  const CALL = (text: string, more: object = {}) => S3.start3(VERA, { text: `[00:01] Marcus Bell: Sixty quotes are open today and nobody follows up. ${text} We want one person on it two days a week.`, kind: "call", companyName: "Larkfield Energy", manual: true, ...more });
  const n = srv.asked.length;
  const abroad = await CALL("Our site is larkfield.com.au by the way.");
  check('a site ending in ".com.au" is read whole, not as the ".com" of another company', abroad.p3.site === "larkfield.com.au" && !srv.asked.slice(n).some((x) => x.startsWith("larkfield.com/")), abroad.p3.site);
  const later = await CALL("The quotes are in birchwell.example now. Ours is larkfield.example.");
  check("of several sites in a call, Merlin asks about the one with the client's name", later.p3.site === "larkfield.example" && later.brand!.ask[0]?.say === "Is larkfield.example the website of Larkfield Energy?", later.p3.site);
  const second = await CALL("Ours is larkfield.example.", { site: "birchwell.example", siteTyped: false });
  check("a website left in the field by another call gives way to this call's own", second.p3.site === "larkfield.example", second.p3.site);
  const typed = await CALL("The notes are on birchwell.example.", { site: "larkfield.example", siteTyped: true });
  check("  one the member typed stays, and is worn at once as its page names the client", typed.p3.site === "larkfield.example" && !!typed.brand!.page.logo && !typed.brand!.ask.length, typed.brand!.ask);
  const builder = src("app/post/proposals3/builder/Builder.tsx");
  check("  the builder says which it is, and clears a filled one with the next call", /siteTyped, agree/.test(builder) && /if \(!typedRef\.current\) setSite\(""\)/.test(builder));
}

/* ===================================================================================== */
part("8. A draft from before the switch");
{
  forgetBrands();
  const now = await get(old.proposal.id);
  check("it opens in the colors it had, and its client's website is read meanwhile", now.status === 200 && !!now.brand && reads(now.brand.page.theme));
  await brandOf("larkfield.example");
  const asks = await get(old.proposal.id);
  check("  nobody has said that website is theirs, so Merlin asks", asks.brand!.ask[0]?.what === "company" && !asks.brand!.page.logo, asks.brand!.ask);
  const then = await say(old.proposal.id, asks.brand!.ask[0].choices[0].pick);
  check("  one tap, and it wears their look", near(then.brand!.main, "#0f2438") && !!then.preview.brand.page?.logo);
  process.env.RN_P3_BRAND = "0";
  const off = await get(old.proposal.id);
  const offNew = await get(id);
  check("the switch turned off again: both as before, whatever was stored", !("brand" in off) && !("page" in off.preview.brand) && !("brand" in offNew) && !("look" in offNew.p3) && !/k-look/.test(page(off)));
  const was = (await stored(old.proposal.id)).p3!;
  check("  a draft from before has the colors it had before the switch, to the letter", JSON.stringify(off.p3.brand) === JSON.stringify(old.p3.brand) && !!was.look?.had, [off.p3.brand, old.p3.brand]);
  check("  a page already with a client keeps the look it went out in", JSON.stringify(await sign(link)).includes('"theme"'));
  process.env.RN_P3_BRAND = "1";
}

/* ===================================================================================== */
part("9. A website that may be somebody else's");
{
  const TALK = (site: string) => `[00:01] Vera Tran: Thanks for the time, Marcus. The notes are on ${site} for both of us.
[00:12] Marcus Bell: Good. Sixty quotes are open today and nobody follows up on them. We want one person on it two days a week.
[00:40] Vera Tran: Then I would start with the sixty, and have a next step on each one in two weeks.`;
  const start = (site: string, companyName = "Larkfield Energy", more: object = {}) => S3.start3(VERA, { text: TALK(site), kind: "call", companyName, manual: true, ...more });
  const seen = (v: View3) => JSON.stringify([v.preview, { ...v.brand!, why: "", ask: [], client: { ...v.brand!.client, site: "" } }]);
  const f = await start("birchwell.example");
  views.push(["a website found in a call", f.brand!]);
  const q = f.brand!.ask[0];
  check("a call that names somebody else's website: Merlin asks if it is the client's, and says whose name is on it", f.p3.site === "birchwell.example" && q.say === "Is birchwell.example the website of Larkfield Energy?" && q.choices.map((c) => c.label).join() === "Yes, it is" && f.brand!.why === "The name on birchwell.example is Birchwell Software.", { ask: f.brand!.ask, why: f.brand!.why });
  const p3 = (await stored(f.proposal.id)).p3!;
  check("  nothing of that company is on the page, in the panel's swatches and logos, or kept", !/birchwell/i.test(seen(f)) && !f.brand!.colors.length && !f.brand!.logos.length && f.preview.brand.page!.name === "Larkfield Energy" && !/birchwell/i.test(JSON.stringify([p3.look, { ...p3.brand, domain: "" }])) && p3.brand!.source === "neutral", seen(f).slice(0, 300));
  check("  the ready check has the question, and it holds nothing back", f.ready.some((r) => r.id === "look" && r.label === q.say && !!(r as { soft?: boolean }).soft));
  const long = await start("birchwell.example", "Larkfield Energy Cooperative of the Three Rivers Valley");
  check("  a client's long name is written as it is, never the name on that website", long.preview.brand.page!.name === "Larkfield Energy Cooperative of the Three Rivers Valley", long.preview.brand.page!.name);
  const picked = await say(f.proposal.id, { main: "#1f7a4d" });
  check("  a color picked meanwhile goes on, and brings nothing of theirs along", near(picked.brand!.main, "#1f7a4d") && !/birchwell/i.test(seen(picked)) && picked.brand!.ask[0].say === q.say);
  const reads0 = srv.asked.length;
  const yes = await say(f.proposal.id, q.choices[0].pick);
  check('  "Yes, it is": the look goes on at once, with the color picked, and the website is not opened again', !!yes.brand!.page.logo && !yes.brand!.ask.some((a) => a.what === "company") && near(yes.brand!.main, "#1f7a4d") && srv.asked.length === reads0, { ask: yes.brand!.ask, asked: srv.asked.slice(reads0) });
  const back = await get(f.proposal.id);
  check("  it stays so on the next visit", !!back.brand!.page.logo && !back.brand!.ask.some((a) => a.what === "company"));
  await T.tableInternals.mutate((s) => void (s.proposals!.find((p) => p.id === long.proposal.id)!.companyName = "Larkfield Energy, Inc."));
  const right = await say(long.proposal.id, { site: "larkfield.example" });
  check("  or the right website typed instead, and its page names the client: their look, and no question", right.brand!.client.site === "larkfield.example" && near(right.brand!.main, "#0f2438") && !right.brand!.ask.length, right.brand!.ask);

  const heard = await start("larkfield.example");
  check("a call that names the client's own website: nobody said it is theirs, so Merlin asks", heard.brand!.ask[0]?.say === "Is larkfield.example the website of Larkfield Energy?" && !heard.brand!.page.logo, heard.brand!.ask);
  const own = await say(heard.proposal.id, heard.brand!.ask[0].choices[0].pick);
  check("  one tap, and it is theirs", !!own.brand!.page.logo && near(own.brand!.main, "#0f2438") && !own.brand!.ask.length, own.brand!.ask);
  const filled = await start("birchwell.example", "Larkfield Energy", { site: "birchwell.example" });
  check("the builder's website field, filled in by Merlin from the call, is asked about all the same", filled.brand!.ask[0].say === q.say && !filled.brand!.page.logo, filled.brand!.ask);
  const hand = await post({ op: "blank", companyName: "Three Rivers Group", site: "larkfield.example" });
  const typed = await start("birchwell.example", "Three Rivers Group", { site: "www.larkfield.example/about" });
  check("a website the member typed whose page names another company: asked about, not worn", [hand, typed].every((x) => x.brand!.ask[0]?.say === "Is larkfield.example the website of Three Rivers Group?" && !x.brand!.page.logo) && typed.p3.site === "larkfield.example", [hand.brand!.ask, typed.brand!.ask]);
  const isTheirs = await say(hand.proposal.id, hand.brand!.ask[0].choices[0].pick);
  check("  one tap, and it is taken at their word", !!isTheirs.brand!.page.logo && !isTheirs.brand!.ask.length);
  await T.tableInternals.mutate((s) => void (s.proposals!.find((p) => p.id === hand.proposal.id)!.companyName = "Pinecrest Labs"));
  const renamed = await get(hand.proposal.id);
  check("  a yes is for that client: the same page for another one asks again", renamed.brand!.ask[0]?.say === "Is larkfield.example the website of Pinecrest Labs?" && !renamed.brand!.page.logo, renamed.brand!.ask);

  // A client Merlin has on file, picked or typed by its name.
  const locked = await post({ op: "blank", companyName: "Norwood Dental" });
  check("a client on file still locked for the member: Merlin asks for the website, and gives none away", !!locked.proposal.company.id && locked.brand!.ask[0].say === "What is the website of Norwood Dental?" && !JSON.stringify(locked).includes("norwood-dental.example"), { site: locked.p3.site, ask: locked.brand!.ask });
  const unnamed = await S3.start3(VERA, { text: TALK("birchwell.example"), kind: "call", companyId: locked.proposal.company.id, manual: true });
  check("  picked while its name is locked, with a website from the call: asked about too", unnamed.brand!.ask[0].say === "Is birchwell.example the client's website?" && !unnamed.brand!.page.logo && unnamed.brand!.page.name === "Proposal", { ask: unnamed.brand!.ask, name: unnamed.brand!.page.name });
  await T.perform(VERA, { type: "unlock", entity: "company", id: locked.proposal.company.id!, field: "identity" } as never);
  const file = await post({ op: "blank", companyId: locked.proposal.company.id! });
  check("  open to them, no website given: Merlin reads the one it has, and asks nothing", file.p3.site === "norwood-dental.example" && !!file.brand!.page.logo && !file.brand!.ask.length, { site: file.p3?.site, ask: file.brand?.ask, error: file.error });
  const file2 = await start("birchwell.example", "Norwood Dental");
  check("  with a call that names somebody else's website: theirs on file is read instead", file2.p3.site === "norwood-dental.example" && !!file2.brand!.page.logo && file2.brand!.page.logo.src === file.brand!.page.logo?.src && !file2.brand!.ask.length, { site: file2.p3.site, ask: file2.brand!.ask });
  const file3 = await start("birchwell.example", "Norwood Dental", { site: "larkfield.example" });
  check("  one the member typed goes before it", file3.p3.site === "larkfield.example" && file3.brand!.ask[0]?.what === "company" && !file3.brand!.page.logo, [file3.p3.site, file3.brand!.ask]);

  const before = srv.asked.length;
  const said: string[] = [];
  for (const typed of ["https://www.linkedin.com/company/larkfield/about", "facebook.com/larkfield", "marcus@gmail.com", "docs.google.com/document/d/1", "yelp.com/biz/larkfield", "squarespace.com"]) {
    const r = await say(own.proposal.id, { site: typed });
    if (r.status !== 400 || !/^[a-z.]+ is not the client's own website\. Type theirs, like their-site\.com\.$/.test(r.error ?? "")) said.push(`${typed}: ${r.status} ${r.error}`);
  }
  const firm = await say(own.proposal.id, { whose: "yours", site: "linkedin.com/in/vera" });
  const after = await get(own.proposal.id);
  check("a profile page, a shared document or a mail host is not a website of theirs: refused in words, and nothing changes", !said.length && firm.error === "linkedin.com is not your firm's own website. Type yours, like your-firm.com." && after.brand!.client.site === "larkfield.example" && !!after.brand!.page.logo, [said, firm.error]);
  const profile = await post({ op: "blank", companyName: "Larkfield Energy", site: "linkedin.com/company/larkfield" });
  views.push(["a profile page as the website", profile.brand!]);
  check("  given with a new page: the clean look, and Merlin asks for the website", profile.status === 200 && !profile.brand!.page.logo && profile.brand!.ask[0].say === "What is the website of Larkfield Energy?" && !profile.brand!.ask[0].choices.length && profile.brand!.why === "linkedin.com is not the client's own website.", { ask: profile.brand!.ask, why: profile.brand!.why });
  check("  and none of them was opened", !srv.asked.slice(before).some((x) => /linkedin|facebook|gmail|google|yelp/.test(x)) && !out.length, srv.asked.slice(before));
  const hosted = await say(profile.proposal.id, { site: "cv-group.squarespace.com" });
  check("  a page of their own at a site maker's address is taken", hosted.status === 200 && hosted.brand!.client.site === "cv-group.squarespace.com" && hosted.brand!.why === "cv-group.squarespace.com does not open.", [hosted.error, hosted.brand?.why]);

  // The member's own firm: the website is a guess from their email address until they say so.
  const firmIs = (name: string) => T.tableInternals.mutate((s) => {
    delete s.p3lib!.mem_vera.own;
    s.proposals!.find((p) => p.id === own.proposal.id)!.fields["provider.company"] = name;
  });
  await firmIs("Tran Advisory");
  const guess = await say(own.proposal.id, { whose: "yours" });
  views.push(["a firm by another name than the member's email", guess.brand!]);
  check("an email at a company of another name: Merlin asks if that is the member's firm, and wears nothing of it", guess.brand!.ask[0]?.say === "Is coppervale.example the website of Tran Advisory?" && !guess.brand!.page.logo && !/coppervale health/i.test(JSON.stringify(guess.preview)) && guess.brand!.page.name === "Tran Advisory", { ask: guess.brand!.ask, name: guess.brand!.page.name });
  check("  opened again it still asks", (await get(own.proposal.id)).brand!.ask[0]?.say === guess.brand!.ask[0].say);
  const isIt = await say(own.proposal.id, guess.brand!.ask[0].choices[0].pick);
  check("  a yes puts it on, for every proposal from then on", isIt.brand!.whose === "yours" && !!isIt.brand!.page.logo && !isIt.brand!.ask.length && (await T.loadState()).p3lib!.mem_vera.own!.site === "coppervale.example", isIt.brand!.ask);
  const gone = await say(own.proposal.id, { site: "harborline-old.example" });
  const restyled = await say(own.proposal.id, { letters: "classic" });
  check("  one they typed stays theirs while Merlin asks where it went, whatever else is changed", gone.brand!.ask[0]?.say === "Is birchwell.example the website of Tran Advisory now?" && restyled.brand!.yours.site === "harborline-old.example" && (await T.loadState()).p3lib!.mem_vera.own!.site === "harborline-old.example" && restyled.brand!.letters === "classic", { ask: gone.brand!.ask, site: restyled.brand!.yours.site });
  for (const name of ["Coppervale", "Coppervale Health LLC", ""]) {
    await firmIs(name);
    const y = await say(own.proposal.id, { whose: "yours" });
    if (!y.brand!.page.logo || y.brand!.ask.length) said.push(`firm ${name}: ${JSON.stringify(y.brand!.ask)}`);
  }
  check("  a firm the page names, or that has no name on file, is not asked about", !said.length, said);
  await firmIs("Coppervale Health Advisors");
  const part1 = await say(own.proposal.id, { whose: "yours" });
  check("  one whose whole name is not on the page is", part1.brand!.ask[0]?.what === "company" && !part1.brand!.page.logo, part1.brand!.ask);
}

/* ===================================================================================== */
part("10. A hundred taps");
{
  const roll = dice(20261225);
  const one = <X,>(a: readonly X[]): X => a[Math.floor(roll() * a.length)];
  const hex = () => one(["#ff0000", "#000000", "#ffffff", "#e8ff2a", "#f7d9e3", `#${Math.floor(roll() * 0xffffff).toString(16).padStart(6, "0")}`]);
  // Half of them moved, parked or gone: Merlin asks, and the member goes on changing things.
  const sites = Object.values(MADE).map((m) => m.domain);
  const oneSite = () => one(roll() < 0.5 ? sites : ["harborline-old.example", "parked.example", "nowhere.example"]);
  const wrong: string[] = [];
  let taps = 0;
  for (let n = 0; n < 6; n++) {
    const site = oneSite();
    const { id } = (await post({ op: "blank", companyName: "Pinecrest Labs", site }, DANA)).proposal;
    const firm = (await T.loadState()).p3lib!.mem_dana.own!;
    let whose: "client" | "yours" = "client";
    const want = { client: { site, picks: new Set<string>() }, yours: { site: firm.site, picks: new Set(Object.keys(firm.picks).filter((k) => k !== "upload")) } };
    for (let t = 0; t < 17; t++) {
      const c: BrandChange = roll() < 0.3 ? { whose: one(["client", "yours"] as const) } : {};
      whose = c.whose ?? whose;
      const w = want[whose];
      const kind = one(["site", "main", "second", "logo", "letters", "corners", "reset"] as const);
      if (kind === "site") {
        c.site = oneSite();
        if (c.site !== w.site) w.picks.clear();
        w.site = c.site;
      } else if (kind === "reset") (c.reset = true), w.picks.clear();
      else {
        const back = roll() < 0.25;
        Object.assign(c, { [kind]: back ? null : kind === "logo" ? "none" : kind === "letters" ? one(LETTERS) : kind === "corners" ? one(CORNERS) : hex() });
        if (back) w.picks.delete(kind);
        else w.picks.add(kind);
      }
      taps++;
      const said = await say(id, c, DANA);
      const next = await get(id, DANA);
      for (const { status, brand: b, preview } of [said, next]) {
        const ok = status === 200 && !!b && b.whose === whose && b.client.site === want.client.site && b.yours.site === want.yours.site && [...b.changed].sort().join() === [...w.picks].sort().join() && !(w.picks.has("logo") && b.page.logo) && !!b.page.name && reads(b.page.theme) && JSON.stringify(b.page) === JSON.stringify(preview.brand.page);
        if (!ok) wrong.push(`${JSON.stringify(c)}: ${status} ${JSON.stringify([b?.whose, b?.client.site, b?.yours.site, b?.changed, want.client.site, want.yours.site, [...w.picks]])}`);
      }
      if (!said.brand?.reading && !next.brand?.reading && JSON.stringify(said.brand?.page) !== JSON.stringify(next.brand?.page)) wrong.push(`${JSON.stringify(c)}: another page on the next visit`);
    }
  }
  check(`${taps} taps drawn at random: what the member said stays, each brand keeps its own changes, every word reads, and the next visit shows the same page`, taps > 100 && !wrong.length, wrong.slice(0, 4));
}

/* ===================================================================================== */
part("11. The panel, drawn");
{
  const panel = (look: BrandView, fixed?: string) => renderToStaticMarkup(h(LookPanel, { look, fixed, onChange: async () => null, onUpload: async () => null }));
  const wordsOf = (html: string) => html.replace(/<style[\s\S]*?<\/style>/g, "").replace(/<svg[\s\S]*?<\/svg>/g, "").split(/<[^>]+>/).map((x) => x.replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"').trim()).filter(Boolean);
  views.push(["being read", { ...views[0][1], reading: "slow.example", ask: views[3][1].ask }]);
  const bare: string[] = [];
  const twice: string[] = [];
  const odd: string[] = [];
  const nameless: string[] = [];
  for (const [name, look, fixed] of views) {
    const html = panel(look, fixed);
    const words = wordsOf(html);
    for (const w of words) {
      if (/^(It|This|That)\b/.test(w)) bare.push(`${name}: ${w}`);
      if (/[\u2013\u2014]|\b(AI|LLM|model|token|scrape|crawl|JSON|CSS|undefined|null|NaN)\b/.test(w)) odd.push(`${name}: ${w}`);
    }
    const lines = words.filter((w) => w.split(" ").length > 3);
    for (const w of lines) if (lines.indexOf(w) !== lines.lastIndexOf(w) && w !== look.page.name) twice.push(`${name}: ${w}`);
    for (const b of html.match(/<button[^>]*>[\s\S]*?<\/button>/g) ?? []) if (!/aria-label="[^"]+"/.test(b) && !wordsOf(b).length) nameless.push(`${name}: ${b.slice(0, 90)}`);
    if (fixed && /<button/.test(html)) odd.push(`${name}: a button on a fixed page`);
  }
  check(`${views.length} states of the panel: no headline opens with a bare It or This`, !bare.length, bare);
  check("  no long dash, no word of how it is made", !odd.length, odd);
  check("  nothing said twice on one screen", !twice.length, twice);
  check("  every button has a name", !nameless.length, nameless);
  const at = (n: string) => views.find(([x]) => x === n)!;
  const q = panel(at("a question about the color")[1]);
  check("a question shows its choices as buttons, before the parts", q.indexOf("Which color belongs to Kestrel Bio?") > 0 && q.indexOf("Which color belongs to Kestrel Bio?") < q.indexOf(">Website<") && ["Red", "Green", "Blue", "Yellow"].every((c) => q.includes(`<span>${c}</span>`)));
  const r = panel(at("being read")[1]);
  check("while a website is being read the panel says which, and asks nothing", r.includes("Reading slow.example") && !r.includes('class="look-ask"'));
  const g = panel(at("a site that does not let Merlin in")[1]);
  check("a site shut to Merlin: the reason once, then what to do", (g.match(/does not let Merlin read it/g) ?? []).length === 1 && g.includes("Upload a logo") && g.includes("Use the name"));
  const w = panel(at("no website yet")[1]);
  check("no website: the field for it, and a logo in its place", /placeholder="Their website"/.test(w) && w.includes("Upload a logo") && !w.includes("Use the name"));
  check('nothing changed: no "Undo my look changes"; something changed: there it is', !panel(views[0][1]).includes("Undo my look changes") && panel(at("two changes in one")[1]).includes("Undo my look changes"));
  const live = panel(at("a live page")[1], at("a live page")[2]);
  check("a live page's panel shows the look and one line", !/<button|<input/.test(live) && live.includes("Move this proposal back to draft to change its look."));
  check("a limit is said where it applies: the picture's kinds and size", /PNG, SVG, JPG or WebP, up to 2 MB/.test(LOOK_SAY.file) && LOGO_TOO_BIG.includes("2 MB"));

  const css = src("app/sign/look.css").replace(/\/\*[\s\S]*?\*\//g, "");
  const pcss = src("app/post/proposals3/editor/look-panel.css").replace(/\/\*[\s\S]*?\*\//g, "");
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => [m[1].trim(), m[2]] as const);
  check(`the page's style sheet (${rules.length} rules) touches only a page with a look`, rules.length > 40 && rules.every(([sel]) => sel.split(/,(?![^(]*\))/).every((x) => /\.k-/.test(x))), rules.filter(([sel]) => !sel.split(/,(?![^(]*\))/).every((x) => /\.k-/.test(x))).map(([x]) => x));
  const words = new Set(TEXT_PAIRS.map(([w]) => `var(--k-${w})`));
  const loose = rules.flatMap(([sel, body]) => [...body.matchAll(/(?:^|[;\s])color:\s*([^;]+)/g)].map((m) => [sel, m[1].trim()])).filter(([, c]) => c !== "inherit" && !words.has(c));
  check("  a word is only ever set in a color proven readable", !loose.length, loose);
  const pairs = new Set(TEXT_PAIRS.map(([w, g]) => `var(--k-${w})|${g === "white" ? "#fff" : `var(--k-${g})`}`));
  const both = rules.flatMap(([sel, body]) => {
    const bg = /background:\s*([^;]+)/.exec(body)?.[1].trim();
    const c = /(?:^|[;\s])color:\s*([^;]+)/.exec(body)?.[1].trim();
    return bg && c && c !== "inherit" && !pairs.has(`${c}|${bg}`) ? [[sel, c, bg]] : [];
  });
  check("  and only on the ground it was proven on", !both.length, both);
  check("  no word is faded", !rules.some(([, b]) => /opacity:\s*0?\.\d/.test(b)));
  check("the panel's letters come in the app's own sizes only", !/font-size:\s*\d/.test(pcss.replace(/var\([^)]*\)/g, "")), pcss.match(/font-size:\s*\d[^;]*/g));
  // Two screens once shared a class name: the Refer sheet's rule pushed "Share" to the top edge of the editor's button.
  const bar = /<header className="pe-top">[\s\S]*?<\/header>/.exec(src("app/post/proposals3/editor/Editor.tsx"))?.[0] ?? "";
  const names = [...new Set(bar.match(/\bpe-[a-z-]*[a-z]\b/g) ?? [])];
  const sheets = readdirSync(path.join(root, "app"), { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".css") && !/^(post\/proposals3|sign)\//.test(f));
  const clash = sheets.flatMap((f) => { const has = new Set(src(`app/${f}`).replace(/\/\*[\s\S]*?\*\//g, "").match(/\.pe-[\w-]+/g)); return names.filter((c) => has.has(`.${c}`)).map((c) => `${c} in ${f}`); });
  check(`the editor's top bar: none of its ${names.length} class names is another screen's too`, names.length > 8 && names.includes("pe-sharebtn") && sheets.length > 100 && !clash.length, clash);
  const app = readFileSync("app/post/ui3/skin.css", "utf8");
  const tok = (k: string) => new RegExp(`--m-${k}:\\s*(#[0-9a-f]{6})`).exec(app)?.[1] ?? "none";
  const own = [["ink", "panel"], ["ink", "bg-2"], ["ink", "forest-wash"], ["muted", "panel"], ["muted", "bg-2"], ["gold-ink", "gold-wash"], ["danger", "gold-wash"], ["danger", "panel"], ["danger", "bg-2"]].map(([w, g]) => ({ w, g, con: con(tok(w), tok(g)) }));
  check("the panel's own words read on their grounds in Merlin's colors", own.every((x) => x.con >= 4.5), own);

  const A = await import("@/lib/account");
  const had = !!(await T.loadState()).p3lib?.mem_dana.own;
  await A.closeAccount(DANA, { origin: "https://post.example.com" });
  await A.purgeDue(Date.now() + 31 * DAY);
  check("a closed account takes the firm's look with it", had && !(await T.loadState()).p3lib?.mem_dana && !!(await T.loadState()).p3lib?.mem_vera.own);
  check("nothing left the machine", !out.length, out.slice(0, 5));
}
await srv.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
