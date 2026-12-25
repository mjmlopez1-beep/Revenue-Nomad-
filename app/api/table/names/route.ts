import { NextRequest, NextResponse } from "next/server";
import { ActionError, activateByToken, claimByToken, claimPage, forgetAsk, forgetConfirm, joinMember, memberByEmail, memberForToken, nameOffByToken, nameOffSeat, seatNameForJoin } from "@/lib/table";
import { clientIp, limited } from "@/lib/rateLimit";
import { guarded } from "@/lib/apiGuard";
import { emailEnabled, mailTag, sendEmailResult } from "@/lib/email";
import { forgetEmail } from "@/lib/forgetMail";
import { createSignIn, oneTimeEmail } from "@/lib/signin";
import { tidy } from "@/lib/tableFields";
import { isClaimToken } from "@/lib/claimToken";
import { practiceEmailAtSignIn } from "@/lib/practiceEmail";
import { claimPromise } from "@/lib/claimPilot";
import { parseOwn } from "@/lib/ownKeys";
import { removableName } from "@/lib/removeForm";

export const dynamic = "force-dynamic";

/**
 * Claim links and Remove my name (lib/table.ts claimPage and the functions after it). Every answer
 * that touches a person's name is the same whoever asks, and none names anyone.
 *
 * GET  ?t=TOKEN[&ref=CODE][&cm=KEY][&pk=MARK]     the claim page's seat, as claimPage says (status, free facts only). With the claim
 *                                       email's key, the fact it led with, counted now (claimPromise). `cm` on a POST only
 *                                       comes back in the link this sends, so the page it opens says the same.
 * pk (GET and POST)                     the mark on a claim link Merlin emailed to the seat's own person. With it the seats
 *                                       are theirs to claim; without it, a seat with a name on it waits for an admin.
 * POST { op: "claim", t, ref }          signed in: claim the seat (claimSeat, with the name rule). With the invite
 *                                       code from the link (ref), the claim connects them with whoever sent it
 *                                       (Invite to connect). A seat that is theirs already just connects.
 * POST { op: "join", t, name, email, ref }  join free and claim it. With email off the member is in at
 *                                       once and the seat is claimed. With email on, the link to finish
 *                                       joining (or to sign in, for an address that is a member's) comes
 *                                       back to this page and claims it there. Same answer either way.
 * POST { op: "email", t, email, ref }   a one-time sign-in link back to this page. Same answer for any address.
 * POST { op: "notme" | "remove", t }    the name comes off the seat, no account needed (rate-limited by network). On a
 *                                       link whose fractional has more seats, off every seat of theirs still named.
 * POST { op: "activate", t, ref, skip, show, email?, name? }  Activate your fractional profile (a fractional with
 *                                       more than one seat): signed in, claim every seat of theirs but `skip` and
 *                                       connect with everyone who invited them; signed out, join with `email` (the
 *                                       name on the seats, or `name` when that won't do) and then the same, or with
 *                                       email on, a link back here that does it.
 * POST { op: "notmine-seat", t, seat }  "Not mine" on one seat of the activation page: its name comes off.
 * POST { op: "forget", name, company, email? }  the public Remove my name page. Nothing comes off yet: with an email
 *                                       at the company's domain, or the person's own on file, a one-time link goes there
 *                                       (lib/table.ts forgetAsk); otherwise the request waits for an admin (Pilot metrics).
 *                                       The same answer either way, whatever matched.
 * POST { op: "forget-confirm", c }      that link opened: the name comes off (forgetConfirm), or `found: false` when none there could. Logs counts only.
 */

const COOKIE = "rn_table";
const err = (message: string, status = 400) => NextResponse.json({ error: message }, { status, headers: { "cache-control": "no-store" } });
const SLOW = "That's a lot in a short time. Give it a few minutes, then try again.";
const BAD_LINK = "That claim link didn't work. It may be cut short. Open the whole link from the message.";
/** The public Remove my name page says this whatever matched and whichever way it goes, so it can't be used to look names up. */
const FORGET_ANSWER =
  "We have your request. If the email you gave is at that company or is the one we have for you, open the link we just sent there and your name comes off at once. Otherwise we check the request by hand within 3 business days. Either way it stays off after that, and anyone who paid to see it gets their credit back.";
/** A confirmation link opened and the name came off. */
const FORGET_DONE = "Done. If your name was on Merlin at that company, on a seat or read from the company's website, it's off now and stays off. Anyone who paid to see it got their credit back.";
/** The link opened, and nothing there could come off. Said only to whoever proved an email there (the ask itself never tells), so nobody leaves thinking a name is gone. */
const FORGET_NONE = "Merlin found no name like yours to take off at that company, so nothing changed. Check the spelling and ask again. If your name still shows there, write to support.";
const FORGET_STALE = "That link has expired or was used already. Ask again from the Remove my name page and Merlin sends a new one.";

const origin = (req: NextRequest) =>
  process.env.RN_PUBLIC_URL?.replace(/\/$/, "") ||
  `${req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol.replace(":", "")}://${req.headers.get("x-forwarded-host") ?? req.headers.get("host")}`;

/** A seat claimed at sign-up or sign-in ties the member to their own record: their practice email goes on it (lib/practiceEmail.ts). Never stops the claim. */
async function practiceAtClaim(token: string): Promise<void> {
  const m = await memberForToken(token).catch(() => null);
  if (m) await practiceEmailAtSignIn(m.id).catch((e) => console.error("practice email not checked", e));
}

function withSession(req: NextRequest, res: NextResponse, token: string) {
  res.cookies.set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: (req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol.replace(":", "")) === "https",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  return res;
}

/** The invite code a link carried (?ref=), as it may go back into one: 40 base64url characters at most. */
const refOf = (raw: unknown) => (typeof raw === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(raw.trim()) ? raw.trim() : null);

/**
 * A one-time link that signs in (or finishes joining) and comes back to this claim page to claim the
 * seat, with the invite code the page came with (so the claim still connects them). Awaited inside the
 * request, with one log line of the outcome (a short hash of the address, never the address, token or code).
 */
async function sendBack(req: NextRequest, m: { id: string; name: string; email: string }, purpose: "signin" | "join", t: string, ref: string | null = null, more = ""): Promise<void> {
  try {
    const { token, code } = await createSignIn(m.id, purpose);
    const e = oneTimeEmail(m.name, `${origin(req)}/claim/${t}?k=${encodeURIComponent(token)}&go=1${ref ? `&ref=${encodeURIComponent(ref)}` : ""}${more}`, code, purpose);
    const r = await sendEmailResult(m.email, e.subject, e.text, e.html);
    console.log(`mail claim-${purpose} to=${mailTag(m.email)} outcome=${r.outcome}${r.status ? ` status=${r.status}` : ""}${r.id ? ` id=${r.id}` : ""}`);
  } catch (e) {
    console.log(`mail claim-${purpose} to=${mailTag(m.email)} outcome=error why=${String((e as Error)?.message ?? e).replace(/\s+/g, " ").slice(0, 120)}`);
  }
}

export const GET = guarded(async (req: NextRequest) => {
  const ip = clientIp(req);
  if (limited(`claimget:${ip}`, 120, 60_000)) return err(SLOW, 429);
  const t = req.nextUrl.searchParams.get("t");
  const page = await claimPage(t, req.cookies.get(COOKIE)?.value ?? null, req.nextUrl.searchParams.get("ref"), req.nextUrl.searchParams.get("pk"));
  const promise = await claimPromise(t, req.nextUrl.searchParams.get("cm"), page.seat?.company ?? null).catch(() => null);
  return NextResponse.json(promise ? { ...page, promise } : page, { headers: { "cache-control": "no-store" } });
});

export const POST = guarded(async (req: NextRequest) => {
  const ip = clientIp(req);
  let body: Record<string, unknown> | null = null;
  try {
    const text = await req.text();
    if (text.length > 8 * 1024) return err("That's too much to send at once.", 413);
    body = parseOwn(text);
  } catch {
    body = null;
  }
  if (!body || typeof body !== "object") return err("That didn't go through. Refresh the page and try again.");
  const op = String(body.op ?? "");
  const token = req.cookies.get(COOKIE)?.value ?? null;

  if (op === "forget") {
    // Rate-limited by network, and the answer is the same whatever matched.
    if (limited(`forget:${ip}`, 10, 60 * 60_000)) return err(SLOW, 429);
    const name = tidy(body.name, 80);
    const company = tidy(body.company, 120);
    if (!removableName(name)) return err("Type your first and last name, the way they show on the seat.");
    if (company.length < 2) return err("Type the company's name or its website.");
    const email = String(body.email ?? "").trim().toLowerCase().slice(0, 120);
    if (email && limited(`forgetmail:${email}`, 3, 60 * 60_000)) return err(SLOW, 429);
    // Nothing comes off here: a confirming email, or an admin, takes it off. Counts only in the log, never a name or address.
    const { confirm } = await forgetAsk(name, company, email, emailEnabled());
    if (confirm) {
      const e = forgetEmail(`${origin(req)}/remove?c=${encodeURIComponent(confirm.token)}`);
      const r = await sendEmailResult(confirm.to, e.subject, e.text, e.html).catch(() => ({ outcome: "error" as const }));
      console.log(`forget asked via=email outcome=${r.outcome}`);
    } else console.log("forget asked via=review");
    return NextResponse.json({ ok: true, message: FORGET_ANSWER }, { headers: { "cache-control": "no-store" } });
  }

  if (op === "forget-confirm") {
    if (limited(`forget:${ip}`, 10, 60 * 60_000)) return err(SLOW, 429);
    const n = await forgetConfirm(body.c);
    if (n === null) return err(FORGET_STALE, 410);
    console.log(`forget removed n=${n} via=email`);
    return NextResponse.json({ ok: true, found: n > 0, message: n > 0 ? FORGET_DONE : FORGET_NONE }, { headers: { "cache-control": "no-store" } });
  }

  const t = body.t;
  if (!isClaimToken(t)) return err(BAD_LINK);
  const ref = refOf(body.ref);
  const cm = typeof body.cm === "string" && /^[A-Za-z0-9_-]{16}$/.test(body.cm) ? `&cm=${body.cm}` : "";
  // The mark on a link Merlin emailed to the seat's own person (lib/table.ts claimMailKey): it goes back with the link this sends.
  const pk = typeof body.pk === "string" && /^[A-Za-z0-9_-]{24}$/.test(body.pk) ? body.pk : null;
  const back = `${cm}${pk ? `&pk=${pk}` : ""}`;

  if (op === "notme" || op === "remove") {
    if (limited(`nameoff:${ip}`, 20, 60 * 60_000)) return err(SLOW, 429);
    const r = await nameOffByToken(t, op, token);
    if (!r.done && r.why === "invalid") return err(BAD_LINK);
    const message =
      op === "remove"
        ? r.done
          ? "Done. Your name is off that seat for everyone now, and it won't show on Merlin."
          : r.why === "held"
            ? "This seat is claimed by a member now, so its name is theirs. Write to support if that's wrong."
            : "There's no name on this seat, so there was nothing to take off."
        : r.done
          ? "Thanks for telling Merlin. That name is off the seat, so nobody is shown as holding it."
          : "Thanks for telling Merlin. It leaves this seat for whoever held it.";
    return NextResponse.json({ ok: true, done: r.done, message }, { headers: { "cache-control": "no-store" } });
  }

  if (op === "claim") {
    if (limited(`claim:${ip}`, 30, 60 * 60_000)) return err(SLOW, 429);
    try {
      const out = await claimByToken(token, t, origin(req), ref, pk);
      return NextResponse.json({ ok: true, claimed: !out.waiting, waiting: out.waiting, message: out.message }, { headers: { "cache-control": "no-store" } });
    } catch (e) {
      if (e instanceof ActionError) return err(e.message);
      throw e;
    }
  }

  // Activate your fractional profile (a fractional with more than one seat, lib/table.ts activateByToken).
  if (op === "notmine-seat") {
    if (limited(`nameoff:${ip}`, 20, 60 * 60_000)) return err(SLOW, 429);
    const r = await nameOffSeat(t, body.seat);
    if (!r.done && r.why === "invalid") return err(BAD_LINK);
    return NextResponse.json(
      { ok: true, done: r.done, message: r.done ? "Thanks. That seat's name is off, so it isn't yours on Merlin." : "That seat is claimed by a member now, so its name is theirs." },
      { headers: { "cache-control": "no-store" } },
    );
  }

  if (op === "activate") {
    const skip = Array.isArray(body.skip) ? body.skip.filter((x): x is string => typeof x === "string" && /^e_[A-Za-z0-9_-]{6,20}$/.test(x)).slice(0, 200) : [];
    const show = body.show !== false;
    const activate = async (memberToken: string) => {
      const out = await activateByToken(memberToken, t, { origin: origin(req), ref, skip, show, pk });
      return { ok: true, activated: true, message: out.message, record: out.id ?? null, conversationId: out.conversationId };
    };
    if (token && (await memberForToken(token))) {
      if (limited(`claim:${ip}`, 30, 60 * 60_000)) return err(SLOW, 429);
      try {
        const answer = await activate(token);
        await practiceAtClaim(token);
        return NextResponse.json(answer, { headers: { "cache-control": "no-store" } });
      } catch (e) {
        if (e instanceof ActionError) return err(e.message);
        throw e;
      }
    }
    // Signed out: join with the name on the seats (never shown on the page), or the one they typed when that one won't do.
    if (limited(`join:${ip}`, 10, 60 * 60_000)) return err("That's 10 sign-ups from this network in an hour, which is the limit. Try again in an hour.", 429);
    const email = String(body.email ?? "").trim().toLowerCase().slice(0, 120);
    if (emailEnabled() && limited(`email:${email}`, 3, 20 * 60_000)) return err("Merlin has sent 3 links to that email in the last 20 minutes. Check your inbox and spam, or try again in 20 minutes.", 429);
    const typed = tidy(body.name, 80);
    const name = typed || (await seatNameForJoin(t, pk)) || "";
    try {
      const m = await joinMember(name, email, ref, ip, null, undefined, undefined, undefined, body.agree);
      if (emailEnabled()) {
        const more = `${skip.length ? `&skip=${encodeURIComponent(skip.join(","))}` : ""}${show ? "" : "&show=0"}${back}`;
        await sendBack(req, m, m.existing ? "signin" : "join", t, ref, more);
        return NextResponse.json({ ok: true, sent: true }, { headers: { "cache-control": "no-store" } });
      }
      let answer: Record<string, unknown>;
      try {
        answer = await activate(m.token);
      } catch (e) {
        if (!(e instanceof ActionError)) throw e;
        answer = { ok: true, activated: false, message: e.message };
      }
      await practiceAtClaim(m.token);
      return withSession(req, NextResponse.json(answer, { headers: { "cache-control": "no-store" } }), m.token);
    } catch (e) {
      if (e instanceof ActionError) {
        // The name on the seats doesn't read as a first and last name: the page asks for theirs.
        if (!typed && /first and last name/i.test(e.message)) return NextResponse.json({ error: "Add your first and last name, the way you work under it.", needName: true }, { status: 400, headers: { "cache-control": "no-store" } });
        return err(e.message);
      }
      throw e;
    }
  }

  if (op === "email") {
    if (!emailEnabled()) return err("Email sign-in isn't on yet. Paste your personal sign-in link instead.");
    if (limited(`email:${ip}`, 5, 60 * 60_000)) return err("That's 5 requests in an hour, which is the limit. Check your inbox, or try again in an hour.", 429);
    const email = String(body.email ?? "").trim().toLowerCase().slice(0, 120);
    if (limited(`email:${email}`, 3, 20 * 60_000)) return err("Merlin has sent 3 links to that email in the last 20 minutes. Check your inbox and spam, or try again in 20 minutes.", 429);
    const m = await memberByEmail(email);
    if (m?.email) await sendBack(req, m, "signin", t, ref, back);
    return NextResponse.json({ ok: true, sent: true, message: "If that email is on Merlin, a link is on its way. Open it and the seat is yours." }, { headers: { "cache-control": "no-store" } });
  }

  if (op === "join") {
    // The same limits as joining from the homepage (app/api/table/route.ts): this network's sign-ups, and the per-address emails.
    if (limited(`join:${ip}`, 10, 60 * 60_000)) return err("That's 10 sign-ups from this network in an hour, which is the limit. Try again in an hour.", 429);
    const email = String(body.email ?? "").trim().toLowerCase().slice(0, 120);
    if (emailEnabled() && limited(`email:${email}`, 3, 20 * 60_000)) return err("Merlin has sent 3 links to that email in the last 20 minutes. Check your inbox and spam, or try again in 20 minutes.", 429);
    try {
      // ?ref= came with the link: the invite counts the way an invite link's does.
      const m = await joinMember(tidy(body.name, 80), email, ref, ip, null, undefined, undefined, undefined, body.agree);
      if (emailEnabled()) {
        await sendBack(req, m, m.existing ? "signin" : "join", t, ref, back);
        return NextResponse.json({ ok: true, sent: true }, { headers: { "cache-control": "no-store" } });
      }
      // In at once: the seat is claimed now, or the claim waits for an admin (the name on it isn't theirs). A claim that can't go through still leaves them signed in, with the reason.
      let message: string;
      let claimed = false;
      let waiting = false;
      try {
        const out = await claimByToken(m.token, t, origin(req), ref, pk);
        message = out.message;
        waiting = out.waiting;
        claimed = !out.waiting;
      } catch (e) {
        if (!(e instanceof ActionError)) throw e;
        message = e.message;
      }
      await practiceAtClaim(m.token);
      return withSession(req, NextResponse.json({ ok: true, claimed, waiting, message }, { headers: { "cache-control": "no-store" } }), m.token);
    } catch (e) {
      if (e instanceof ActionError) return err(e.message);
      throw e;
    }
  }

  return err("That didn't go through. Refresh the page and try again.");
});
