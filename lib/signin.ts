/**
 * Sign-in by email: one-time links and codes, and "Sign out on other devices".
 *
 * With email on, Sign in can email a link that signs the member in once and expires after 15
 * minutes, with a 6-digit code in the same email for opening Merlin on another device.
 * Joining sends the same kind of link to finish joining, and using it proves the address
 * (State.members[].proven, see trustOf in lib/table.ts). The personal link (?k= with the
 * member's own token) keeps working as before. The Crystal Ball and weekly emails' links make
 * a one-time link like these when opened (purpose "email", lib/emailIn.ts): 15 minutes, no code,
 * and using it spends the email link it was made from.
 *
 * Only hashes are stored: the link's token as SHA-256, the code as an HMAC. A link or code works
 * once. A code stops after 5 wrong tries. Expired ones are cleaned up whenever a link is made or
 * used. Every answer the route gives is the same whether or not the email belongs to a member.
 *
 * Rotation: a new personal token. A seed member's goes into State.tokens (the seed's stops
 * working), a joined member's replaces theirs. Every other device is signed out.
 *
 * The waiting browser (owner audit 2026-12-03: a sign-up on a laptop, the link opened on a phone, and the laptop
 * stuck on "Check your inbox"). The browser that asks for a sign-in or join email holds a random key in an HttpOnly
 * cookie (the route sets it for every address, member or not, so it says nothing about who is a member); the link's
 * record keeps its hash. When the link is opened:
 *   - in that same browser (it sends the same cookie), the session cookie it gets is the whole browser's, and the
 *     waiting tab sees it signed in;
 *   - on another device, that device is signed in as always and handed a one-time approve key (never a token). The
 *     waiting browser follows only once the person there taps "Yes, sign it in" (approveWait), so opening a link
 *     someone else asked for never signs in their browser. It asks with its own cookie (claimWait), and gets its own
 *     session; no device ever sees another's token.
 * A typed code needs no hand-off: it signs in the browser it is typed into.
 */
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "crypto";
import { loadSeed, loadState, memberByToken, tableInternals as T, type Member, type Seed, type State } from "./table";
import { claimsOn, once, tries } from "./db/claims";
import { growOf } from "./growCore";
import { emailEnabled, escHtml, footerNote, mailButton, mailCode, mailH, mailLinkLine, mailP, mailShell, mailSmall, oneLine } from "./email";

/** How long an emailed sign-in or join link and its code work (owner QA audit 2026-12-10, SEC-2: 15 minutes, once). */
export const SIGNIN_TTL_MS = 15 * 60 * 1000;
/** The same, in the words the emails and pages use. */
export const SIGNIN_TTL_WORDS = "15 minutes";
export const CODE_TRIES = 5;
/** Links a member can have waiting at once. A newer one pushes the oldest out. */
const LIVE_MAX = 3;

/** A one-time link's token: "o" and 32 base64url characters (24 random bytes). A personal token is 16 characters. */
export const isOneTimeToken = (t: string) => /^o[A-Za-z0-9_-]{32}$/.test(t);
/** A waiting browser's key (the rn_wait cookie): "w" and 32 base64url characters. An approve key: "a" and 32. */
export const isWaitKey = (t: unknown): t is string => typeof t === "string" && /^w[A-Za-z0-9_-]{32}$/.test(t);
export const isApproveKey = (t: unknown): t is string => typeof t === "string" && /^a[A-Za-z0-9_-]{32}$/.test(t);
/** A new waiting browser's key, for the cookie the route sets with the email. */
export const newWaitKey = () => `w${randomBytes(24).toString("base64url")}`;
const hashWait = (k: string) => createHash("sha256").update(`rn-wait:${k}`).digest("hex");
const hashApprove = (k: string) => createHash("sha256").update(`rn-approve:${k}`).digest("hex");
const hashToken = (t: string) => createHash("sha256").update(`rn-signin:${t}`).digest("hex");
const hashCode = (recordId: string, code: string) => createHmac("sha256", T.ID_KEY).update(`rn-code:${recordId}:${code}`).digest("hex");
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Drop links that expired, and the spent email links once they would have expired anyway. */
function cleanup(s: State, nowMs: number) {
  if (s.signins?.length) s.signins = s.signins.filter((x) => Date.parse(x.exp) > nowMs);
  if (s.signinWaits?.length) s.signinWaits = s.signinWaits.filter((x) => Date.parse(x.exp) > nowMs);
  if (s.emailGrants) for (const [k, exp] of Object.entries(s.emailGrants)) if (!(Date.parse(exp) > nowMs)) delete s.emailGrants[k];
}

/** The member by id, with the personal token that works now. */
function memberById(seed: Seed, s: State, id: string): Member | null {
  const m = seed.members.find((x) => x.id === id);
  if (m) return s.tokens?.[m.id] ? { ...m, token: s.tokens[m.id] } : m;
  return s.members.find((x) => x.id === id) ?? null;
}

/**
 * RN_DB_CLAIMS=codes (lib/db/claims.ts): used once in any process, whatever each one's state says. Postgres silent: the state
 * alone decides, as with this off, so nobody is locked out.
 */
async function firstUse(what: "signin" | "approve" | "wait", key: string): Promise<boolean> {
  if (!claimsOn("codes")) return true;
  const r = await once("codes", what, key, MESSAGE_LINK_TTL_MS);
  return r === "down" || r.first;
}

/** Using a link or code made for joining proves the address. */
function finish(s: State, memberId: string, purpose: Purpose) {
  if (purpose !== "join") return;
  const j = s.members.find((x) => x.id === memberId);
  if (j) j.proven = true;
}

/** How long the link in a message email works. It still works only once. */
export const MESSAGE_LINK_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** Message-email links a member can have waiting at once (one per conversation an hour at most). */
const MESSAGE_LIVE_MAX = 10;
/** Links made when a member opens a link in the Crystal Ball or weekly email (lib/emailIn.ts). Each is used within seconds. */
const EMAIL_LIVE_MAX = 5;

type Purpose = "signin" | "join" | "message" | "email";
/** The kinds capped apart: sign-in and join links, a message email's, and the ones made from an email link. */
const capGroup = (p: Purpose) => (p === "message" ? "message" : p === "email" ? "email" : "signin");

/**
 * Put a new one-time link (and code) for a member into the state, inside a change already
 * under way. Links of each kind are capped apart, so a message email never pushes out the
 * sign-in link the member just asked for. `grant` (purpose "email" only): the email link it is
 * made from, and when that one expires. Using this link spends that email link (redeemLink).
 */
export function addSignIn(s: State, memberId: string, purpose: Purpose, nowMs = Date.now(), grant?: { id: string; exp: string }, wait?: string | null): { token: string; code: string } {
  const token = `o${randomBytes(24).toString("base64url")}`;
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  cleanup(s, nowMs);
  s.signins ??= [];
  const id = hashToken(token);
  const group = capGroup(purpose);
  const cap = group === "message" ? MESSAGE_LIVE_MAX : group === "email" ? EMAIL_LIVE_MAX : LIVE_MAX;
  const mine = s.signins.filter((x) => x.memberId === memberId && capGroup(x.purpose) === group).sort((a, b) => a.exp.localeCompare(b.exp));
  const drop = new Set(mine.slice(0, Math.max(0, mine.length - (cap - 1))).map((x) => x.id));
  s.signins = s.signins.filter((x) => !drop.has(x.id));
  const ttl = purpose === "message" ? MESSAGE_LINK_TTL_MS : SIGNIN_TTL_MS;
  s.signins.push({
    id,
    memberId,
    code: hashCode(id, code),
    purpose,
    exp: new Date(nowMs + ttl).toISOString(),
    tries: 0,
    ...(purpose === "email" && grant ? { grant: grant.id, grantExp: grant.exp } : {}),
    ...((purpose === "signin" || purpose === "join") && isWaitKey(wait) ? { wait: hashWait(wait) } : {}),
  });
  return { token, code };
}

/**
 * A new one-time link and code for a member. Returns the token and the code (only their hashes are kept).
 * `wait`: the key of the browser that asked (its rn_wait cookie), so that browser can follow once the link is opened.
 */
export async function createSignIn(memberId: string, purpose: "signin" | "join", wait?: string | null): Promise<{ token: string; code: string }> {
  return T.mutate((s) => addSignIn(s, memberId, purpose, Date.now(), undefined, wait));
}

/** Use a one-time link. The member it signs in (with their personal token), or null when it expired, was used or never existed. */
export async function redeemLink(token: string): Promise<Member | null> {
  return (await redeemLinkFrom(token, null)).member;
}

/**
 * Use a one-time link, opened in the browser whose waiting key is `wait` (its rn_wait cookie, or none). The member
 * it signs in, and `handoff`: when a browser elsewhere is waiting on this link, the one-time key this device can
 * approve it with (approveWait). No handoff when the link was opened in the browser that asked for it.
 */
export async function redeemLinkFrom(token: string, wait: string | null | undefined): Promise<{ member: Member | null; handoff: string | null }> {
  const r = await redeemLinkRaw(token, wait);
  if (!r.member || (await loadState()).closures?.[r.member.id]) return { member: null, handoff: null };
  return r;
}
async function redeemLinkRaw(token: string, wait: string | null | undefined): Promise<{ member: Member | null; handoff: string | null }> {
  if (!isOneTimeToken(token)) return { member: null, handoff: null };
  const id = hashToken(token);
  const approveKey = `a${randomBytes(24).toString("base64url")}`;
  if (claimsOn("codes")) {
    // Only a link that is there: a made-up one costs nothing in Postgres.
    if (!(await loadState()).signins?.some((x) => x.id === id && Date.parse(x.exp) > Date.now()) || !(await firstUse("signin", id))) return { member: null, handoff: null };
  }
  return T.mutate((s, seed) => {
    cleanup(s, Date.now());
    const rec = s.signins?.find((x) => x.id === id);
    if (!rec) return { member: null, handoff: null };
    s.signins = s.signins!.filter((x) => x !== rec);
    // Made from an email link: that email link is spent now, and any other link made from it (a mail scanner's visit, say) goes too.
    if (rec.grant) {
      if (s.emailGrants?.[rec.grant]) return { member: null, handoff: null };
      s.emailGrants = { ...(s.emailGrants ?? {}), [rec.grant]: rec.grantExp ?? rec.exp };
      s.signins = s.signins.filter((x) => x.grant !== rec.grant);
    }
    finish(s, rec.memberId, rec.purpose);
    // A browser elsewhere asked for this link and waits on it: it may follow once this device approves (approveWait).
    let handoff: string | null = null;
    if (rec.wait && !(isWaitKey(wait) && same(hashWait(wait), rec.wait))) {
      s.signinWaits = [...(s.signinWaits ?? []).filter((x) => x.id !== rec.wait), { id: rec.wait, memberId: rec.memberId, exp: rec.exp, approved: false, approve: hashApprove(approveKey) }];
      handoff = approveKey;
    }
    return { member: memberById(seed, s, rec.memberId), handoff };
  });
}

/**
 * "Yes, sign it in": the device that opened the link (signed in now as `memberId`) lets the browser that asked for it
 * follow. True when that browser is still waiting (within the link's 15 minutes). Works once.
 */
export async function approveWait(approveKey: unknown, memberId: string): Promise<boolean> {
  if (!isApproveKey(approveKey)) return false;
  const h = hashApprove(approveKey);
  if (claimsOn("codes") && (!(await loadState()).signinWaits?.some((x) => x.memberId === memberId && x.approve && same(x.approve, h)) || !(await firstUse("approve", h)))) return false;
  return T.mutate((s) => {
    cleanup(s, Date.now());
    const w = s.signinWaits?.find((x) => x.approve && same(x.approve, h));
    if (!w || w.memberId !== memberId) return false;
    w.approved = true;
    delete w.approve;
    return true;
  });
}

/**
 * The waiting browser asks (its rn_wait cookie's key): the member it signs in, once the link was opened on another
 * device and approved there. Works once. Null while it waits, and for any key nobody waits on (an address with no
 * account waits forever, the same as a member's not opened yet).
 */
export async function claimWait(wait: unknown): Promise<Member | null> {
  if (!isWaitKey(wait)) return null;
  const h = hashWait(wait);
  // Asked every 3 seconds by each waiting browser: a read first, and a change only for the one approved.
  const nowMs = Date.now();
  if (!(await loadState()).signinWaits?.some((x) => x.approved && Date.parse(x.exp) > nowMs && same(x.id, h))) return null;
  if (!(await firstUse("wait", h))) return null;
  const m = await T.mutate((s, seed) => {
    cleanup(s, Date.now());
    const w = s.signinWaits?.find((x) => same(x.id, h));
    if (!w?.approved) return null;
    s.signinWaits = s.signinWaits!.filter((x) => x !== w);
    return memberById(seed, s, w.memberId);
  });
  // A closed account signs in again only through its restore link (lib/account.ts).
  return m && (await loadState()).closures?.[m.id] ? null : m;
}

/**
 * Use a code typed into Sign in, with the email it was sent to. A wrong code counts against
 * every link waiting for that member, and a link with 5 wrong tries is gone.
 */
export async function redeemCode(emailRaw: string, codeRaw: string): Promise<Member | null> {
  const m = await redeemCodeRaw(emailRaw, codeRaw);
  // A closed account signs in again only through its restore link (lib/account.ts).
  return m && (await loadState()).closures?.[m.id] ? null : m;
}
async function redeemCodeRaw(emailRaw: string, codeRaw: string): Promise<Member | null> {
  const code = String(codeRaw ?? "").replace(/\D/g, "");
  if (code.length !== 6) return null;
  const inbox = T.inboxKey(String(emailRaw ?? ""));
  const [seed0, s0] = await Promise.all([loadSeed(), loadState()]);
  const who = seed0.members.find((m) => m.email && T.inboxKey(m.email) === inbox) ?? s0.members.find((m) => T.inboxKey(m.email) === inbox);
  if (!who) return null;
  // Every try counts against each code waiting, in every process together: past CODE_TRIES a code is spent, wherever it is tried.
  let spent: ReadonlySet<string> = new Set();
  if (claimsOn("codes")) {
    const waiting = (s0.signins ?? []).filter((x) => x.memberId === who.id && x.purpose !== "message" && x.purpose !== "email" && Date.parse(x.exp) > Date.now());
    const n = await tries("code-try", waiting.map((x) => x.id), SIGNIN_TTL_MS);
    if (n) spent = new Set([...n].filter(([, k]) => k > CODE_TRIES).map(([id]) => id));
    const hit = waiting.find((x) => !spent.has(x.id) && same(x.code, hashCode(x.id, code)));
    if (hit && !(await firstUse("signin", hit.id))) return null;
  }
  return T.mutate((s, seed) => {
    cleanup(s, Date.now());
    // A message email carries no code, nor does a link made from an email link, so a typed code opens neither.
    const live = (s.signins ?? []).filter((x) => x.memberId === who.id && x.purpose !== "message" && x.purpose !== "email");
    if (!live.length) return null;
    const hit = live.find((x) => !spent.has(x.id) && same(x.code, hashCode(x.id, code)));
    if (hit) {
      s.signins = s.signins!.filter((x) => x !== hit);
      finish(s, hit.memberId, hit.purpose);
      return memberById(seed, s, hit.memberId);
    }
    for (const x of live) x.tries++;
    s.signins = s.signins!.filter((x) => x.tries < CODE_TRIES);
    return null;
  });
}

/** "Sign out on other devices": a new personal token for the member behind `token`. Null when nobody is signed in. */
export async function rotateToken(token: string | null): Promise<string | null> {
  if (!token) return null;
  const fresh = randomBytes(12).toString("base64url");
  return T.mutate((s, seed) => {
    const me = memberByToken(seed, token, s);
    if (!me) return null;
    setToken(s, me.id, fresh);
    return fresh;
  });
}

function setToken(s: State, id: string, fresh: string) {
  const joined = s.members.find((x) => x.id === id);
  if (joined) joined.token = fresh;
  else s.tokens = { ...(s.tokens ?? {}), [id]: fresh };
  // Links waiting in an inbox somewhere stop working too, and so does a browser waiting on one.
  if (s.signins?.length) s.signins = s.signins.filter((x) => x.memberId !== id);
  if (s.signinWaits?.length) s.signinWaits = s.signinWaits.filter((x) => x.memberId !== id);
}

/**
 * RN_RENEW_LINKS=<a moment, like 2026-12-23>: everyone who used Merlin since then gets a new personal sign-in link, once. The
 * old one opens nothing, on any device, and they sign in again by email. For a time when links may have reached someone else:
 * until December 25, 2026, Warm paths' "Invite to Merlin" put the member's own sign-in link under their note, where their
 * invite link belongs, and a note that was copied leaves no record of who sent one.
 *
 * Give a whole day: a visit is written at most every 6 hours, and always at the day's first (touch, lib/table.ts). Nobody is
 * locked out: with email off it waits, and a member with no address on file keeps their link and is counted. Set again to
 * another moment, it runs once more; and once more too if a state from before it is put back.
 */
export async function renewLinks(nowMs = Date.now()): Promise<number | null> {
  const from = Date.parse(process.env.RN_RENEW_LINKS?.trim() || "none");
  if (!Number.isFinite(from) || from > nowMs || !emailEnabled()) return null;
  const mark = new Date(from).toISOString();
  if ((await loadState()).grow?.newLinks === mark) return null;
  return T.mutate((s, seed) => {
    const g = growOf(s);
    if (g.newLinks === mark) return null;
    const here = Object.entries(s.seen ?? {}).filter(([, at]) => Date.parse(at) >= from);
    const known = here.flatMap(([id]) => memberById(seed, s, id) ?? []);
    const back = known.filter((m) => m.email?.includes("@"));
    for (const m of back) setToken(s, m.id, randomBytes(12).toString("base64url"));
    g.newLinks = mark;
    // Counts, never who. An assistant connected since then stays connected: it is counted, to look at by hand.
    const apps = (s.connector?.grants ?? []).filter((x) => Date.parse(x.createdAt) >= from).length;
    console.log(`sign-in links: ${back.length} new, for everyone here since ${mark.slice(0, 10)}, ${known.length - back.length} kept (no email on file), ${apps} assistant${apps === 1 ? "" : "s"} connected since`);
    return back.length;
  });
}

/* ---------- the email ---------- */

/** The line over the code in the sign-in emails (owner audit 2026-12-03: the code first, then the link). */
export const CODE_LINE = "Signing in on another device? Use this code";

/**
 * The one-time sign-in email: the code for another device first, then a button that signs in once.
 * `purpose` join: the same thing, worded as finishing joining. `back`: someone joined with an address that already
 * has an account: it says Welcome back and signs them in (only the inbox's owner reads it, so the join form's own
 * answer stays the same for every address).
 */
export function oneTimeEmail(name: string, link: string, code: string, purpose: "signin" | "join" | "back") {
  const first = oneLine(name).split(" ")[0].slice(0, 40) || "there";
  const url = oneLine(link);
  const digits = String(code).replace(/\D/g, "").slice(0, 6);
  const join = purpose === "join";
  const back = purpose === "back";
  const subject = join ? "Finish joining Merlin" : back ? "Welcome back to Merlin" : "Your Merlin sign-in link";
  const head = join ? "You're one tap from Merlin" : back ? "Welcome back" : "Here's your sign-in link";
  const lead = back
    ? `This email already has a Merlin account, so this signs you in to it. The button works once, for the next ${SIGNIN_TTL_WORDS}.`
    : `The button works once, for the next ${SIGNIN_TTL_WORDS}.`;
  const why = join
    ? "You got this because someone joined Merlin with this email address. If it wasn't you, ignore this email and nothing happens."
    : back
      ? "You got this because someone tried to join Merlin with this email address. If it wasn't you, ignore this email. Nobody gets in without the link or the code."
      : "You got this because someone asked to sign in to Merlin with this email address. If it wasn't you, ignore this email. Nobody gets in without the link or the code.";
  const from = "Merlin is a data exchange for fractional operators, from Revenue Nomad.";
  const note = footerNote();
  const text = [
    `Hi ${first},`,
    "",
    `${head}. ${lead}`,
    "",
    `${CODE_LINE}.`,
    digits,
    "",
    url,
    "",
    "--",
    why,
    from,
    ...(note ? [note] : []),
  ].join("\n");
  const body = [
    mailH(escHtml(head)),
    mailP(escHtml(lead), "margin-bottom:24px;"),
    mailSmall(escHtml(`${CODE_LINE}.`), "margin-bottom:8px;"),
    mailCode(digits),
    mailButton(url, join ? "Open Merlin" : "Sign in to Merlin", "margin:24px 0 24px"),
    mailSmall("If the button doesn&#39;t work, paste this link into your browser."),
    mailLinkLine(url, "margin:0"),
  ].join("\n");
  const html = mailShell({ title: subject, preheader: lead, body, link: url, art: "door", footer: [escHtml(why), escHtml(from), note ? escHtml(note) : ""] });
  return { subject, text, html };
}

/**
 * Sent when someone asks for a sign-in link with an address that has no Merlin account. Only the
 * inbox's owner reads it, so the sign-in form's answer stays the same for every address.
 */
export function noAccountEmail(joinLink: string) {
  const url = oneLine(joinLink);
  const subject = "You don't have a Merlin account yet";
  const lead = "Someone asked for a Merlin sign-in link with this email address, but no account uses it.";
  const join = "If you'd like one, joining is free and takes a minute. The button opens the join form with this email filled in.";
  const why = "If it wasn't you, ignore this email. Nothing was created and nothing else happens.";
  const from = "Merlin is a data exchange for fractional operators, from Revenue Nomad.";
  const note = footerNote();
  const text = ["Hi there,", "", lead, "", join, "", url, "", "--", why, from, ...(note ? [note] : [])].join("\n");
  const body = [
    mailH("No account uses this email"),
    mailP(escHtml(lead)),
    mailP(escHtml(join), "margin-bottom:24px;"),
    mailButton(url, "Join Merlin", "margin:0 0 24px"),
    mailSmall("If the button doesn&#39;t work, paste this link into your browser."),
    mailLinkLine(url, "margin:0"),
  ].join("\n");
  const html = mailShell({ title: subject, preheader: lead, body, link: url, art: "door", footer: [escHtml(why), escHtml(from), note ? escHtml(note) : ""] });
  return { subject, text, html };
}
