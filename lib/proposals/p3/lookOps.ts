/**
 * What the editor's Look panel does to a proposal (RN_P3_BRAND; ./look.ts says what it wears). POST /api/proposals3:
 *
 *   { op: "brand", id, rev?, ...BrandChange }   whose look, a color, a logo, letters, corners, a website, or everything back
 *   ?op=logo&id=ID&rev=REV with a picture        the logo of the brand in use (PNG, SVG, JPG or WebP, up to 2 MB)
 *
 * Both answer with the whole View3, its `brand` made again. A website is read while the member waits a few seconds at most: past
 * that the answer holds the best so far, says which site is still being read, and the editor asks again.
 */
import { typedHex } from "../brand/color";
import { withLogo } from "../brand/look";
import { onPicks, pack, sweepLogos, unpackLook } from "../brand/logos";
import { brandOf, readingNow, sweepSites } from "../brand/site";
import { CORNERS, CORNERS_SAY, LETTERS, LETTERS_SAY, LOGO_TOO_BIG, type BrandPicks, type Corners, type KeptLook, type Letters, type Whose } from "../brand/types";
import { uploadedLogo } from "../brand/upload";
import { ProposalProblem } from "../store";
import { p3BrandOn } from "./flag";
import { brandFor, doubted, dressIn, pageOf, readOf, sharedSite, siteTyped, wearers, type Wearer } from "./look";
import { P3_OFF, p3Internals as I, type View3 } from "./server";

/** How long the panel waits for a website before it shows the best so far. */
const WAIT_MS = 5_000;

export const SAY = {
  site: { client: "Type the client's website, like their-site.com.", yours: "Type your firm's website, like your-firm.com." },
  shared: { client: (site: string) => `${site} is not the client's own website. Type theirs, like their-site.com.`, yours: (site: string) => `${site} is not your firm's own website. Type yours, like your-firm.com.` },
  color: "Type a color as 6 letters and numbers, like #1f2a44.",
  logo: "That logo isn't there anymore. Pick another, or upload one.",
  letters: "Pick Modern, Classic or Bold letters.",
  corners: "Pick Square, Soft or Round corners.",
};

/** The member's picks after one change: only what was sent changes, and null puts that one thing back to what was read. */
export function picked(was: BrandPicks, a: Record<string, unknown>, logos: readonly string[]): { picks: BrandPicks; said: string[] } {
  const said: string[] = [];
  // "Put it back" keeps an uploaded logo at hand: it is only no longer in use.
  const p: BrandPicks = a.reset === true ? (said.push("Look put back to what was read"), was.upload ? { upload: was.upload } : {}) : { ...was };
  for (const [k, name] of [["main", "Main color"], ["second", "Second color"]] as const) {
    if (a[k] === undefined) continue;
    if (a[k] === null) {
      delete p[k], said.push(`${name} put back`);
      continue;
    }
    const hex = typedHex(a[k]);
    if (!hex) throw new ProposalProblem(SAY.color);
    (p[k] = hex), said.push(`${name}: ${hex}`);
  }
  if (a.logo === null) delete p.logo, said.push("Logo put back");
  else if (a.logo !== undefined) {
    const id = String(a.logo);
    if (id !== "none" && !(id === "up" ? p.upload : logos.includes(id))) throw new ProposalProblem(SAY.logo, 409);
    (p.logo = id), said.push(id === "none" ? "Logo: the name in letters" : "Logo changed");
  }
  if (a.letters === null) delete p.letters, said.push("Letters put back");
  else if (a.letters !== undefined) {
    if (!(LETTERS as readonly unknown[]).includes(a.letters)) throw new ProposalProblem(SAY.letters);
    (p.letters = a.letters as Letters), said.push(`Letters: ${LETTERS_SAY[p.letters]}`);
  }
  if (a.corners === null) delete p.corners, said.push("Corners put back");
  else if (a.corners !== undefined) {
    if (!(CORNERS as readonly unknown[]).includes(a.corners)) throw new ProposalProblem(SAY.corners);
    (p.corners = a.corners as Corners), said.push(`Corners: ${CORNERS_SAY[p.corners]}`);
  }
  return { picks: p, said };
}

/** One change to the look of a proposal: `next` gets the picks of the brand it is for and gives the new ones. */
async function change(token: string | null, id: string, a: { whose?: unknown; site?: unknown; rev?: unknown }, origin: string | undefined, nowMs: number, next: (was: BrandPicks, logos: string[]) => { picks: BrandPicks; said: string[] }): Promise<View3> {
  if (!p3BrandOn()) throw new ProposalProblem(P3_OFF, 404);
  const { s, me } = await I.who(token);
  const p0 = I.mine3(s, me, id);
  I.open(p0, nowMs);
  const whose: Whose = a.whose === "yours" || a.whose === "client" ? a.whose : p0.p3.look?.whose ?? "client";
  const had = wearers(s, me, p0)[whose];
  const typed = a.site === undefined ? null : siteTyped(a.site);
  if (a.site !== undefined && !typed) throw new ProposalProblem(SAY.site[whose]);
  if (typed && sharedSite(typed, had.name)) throw new ProposalProblem(SAY.shared[whose](typed));
  const site = typed ?? had.site;
  // "Yes, it is" and "Use x" send the website they name. The one in use typed again says the same.
  const yes = !!typed && (typed === had.site || !!(await readOf(had, nowMs, null)).read.ask?.some((q) => q.what === "company" && q.choices.some((c) => c.pick.site === typed)));
  const at = new Date(nowMs).toISOString();
  // A website typed is read now: the one in use typed again is read again, and "Yes, it is" is about one just read. Else what is kept.
  const read = typed ? await brandOf(typed, { again: typed === had.site && had.sure, waitMs: WAIT_MS, nowMs }) : (await readOf(had, nowMs, WAIT_MS)).read;
  const logos = [read.logo, ...read.logos].flatMap((l) => (l ? [l.id] : []));
  return I.change(token, id, a.rev, origin, nowMs, (p, d, now) => {
    const x = p.p3;
    const both = wearers(d, me, p);
    const w = both[whose];
    // Another website is another brand: the look starts again from there.
    const { picks, said } = next(typed && typed !== w.site ? {} : w.picks, logos);
    // The look is theirs only when the website is: a page that does not name the client is asked about first.
    const now_: Wearer = { ...w, site, picks, known: true, said: w.said || !!typed, sure: w.sure || yes || (whose === "yours" && !!typed) };
    const look = typed ? doubted(typed === w.site ? now_ : { ...now_, sure: now_.sure && (yes || whose === "yours") }, read, at) : read;
    // A website Merlin guessed and still asks about is not theirs yet. One they typed stays theirs, whatever it does today.
    const asked = !typed && !w.said && look.ask?.some((q) => q.what === "company");
    if (whose === "yours") ((d.p3lib ??= {})[me.id] ??= { blocks: [], templates: [] }).own = { site: asked ? "" : site ?? "", picks: onPicks(picks, (l) => pack(me.id, l)), at: now };
    else if (typed) x.site = typed;
    if (whose !== (x.look?.whose ?? "client")) I.log(x, now, whose === "yours" ? "The page wears your firm's look" : `The page wears ${p.companyName}'s look`);
    if (typed) I.log(x, now, read.source === "site" ? `Look read from ${typed}` : readingNow(typed) ? `Merlin is reading ${typed} for its look` : `No look found on ${typed}, so the page is plain`);
    for (const t of said) I.log(x, now, t);
    // The look as it is after this change. The next opening (./look.ts lookNow) makes both brands again from the same picks.
    const page = pageOf(now_, look, at);
    const was = x.look && unpackLook(x.look);
    const other = was && was.whose !== whose ? was.page : was?.other;
    // Typed by the member: theirs, when its page names the client. The answer to a question, or the same one typed again: theirs.
    const theirs = whose === "client" && typed ? { site: typed, name: p.companyName, ...(yes ? { sure: true as const } : {}) } : both.client.said ? x.look?.said : undefined;
    const mine: KeptLook = { whose, picks: whose === "client" ? picks : both.client.picks, page, for: p.companyName, ...(theirs ? { said: theirs } : {}), ...(other ? { other } : {}) };
    dressIn(x, me.id, mine, brandFor(withLogo(look, picks), site, page, at));
  });
}

/** Op "brand". */
export const brand3 = (token: string | null, id: string, a: Record<string, unknown>, origin?: string, nowMs = Date.now()): Promise<View3> => change(token, id, a, origin, nowMs, (was, logos) => picked(was, a, logos));

/** Op "logo": an uploaded picture becomes the logo of the brand in use. */
export async function logo3(token: string | null, id: string, rev: unknown, bytes: Uint8Array, origin?: string, nowMs = Date.now()): Promise<View3> {
  if (!p3BrandOn()) throw new ProposalProblem(P3_OFF, 404);
  await I.who(token);
  const logo = await uploadedLogo(bytes);
  if ("problem" in logo) throw new ProposalProblem(logo.problem, logo.problem === LOGO_TOO_BIG ? 413 : 400);
  const v = await change(token, id, { rev }, origin, nowMs, (was) => ({ picks: { ...was, upload: logo, logo: "up" }, said: ["Logo uploaded"] }));
  // A logo nobody uses any more goes when a new one comes.
  void (async () => {
    await sweepSites(nowMs);
    const { s, me } = await I.who(token);
    await sweepLogos(me.id, JSON.stringify([s.p3lib?.[me.id] ?? null, (s.proposals ?? []).filter((p) => p.memberId === me.id).map((p) => [p.p3?.look ?? null, p.sends.map((x) => x.doc.p3?.brand ?? null)])]), nowMs);
  })().catch(() => undefined);
  return v;
}
