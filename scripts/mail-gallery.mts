/**
 * Every email Merlin sends, made with invented people and companies: who gets it, when, and the mail itself. Read by
 * scripts/test-mail-look.mts (the checks on each) and scripts/render-mail-gallery.mts (the pictures). Sends nothing.
 */
import type { RadarDay } from "../lib/radar/types";

const APP = "https://merlin.example.com";
const K = `${APP}/?k=ONE-TIME-LINK`;
const SET = `${APP}/?p=notifications&s=SIGNED`;
const STOP = `${APP}/api/grow/stop?i=INVITE`;

export interface GalleryMail {
  key: string;
  /** What it is, in a few words. */
  what: string;
  who: string;
  when: string;
  /** Has its own way to stop it (a stop link, Unsubscribe, or Notifications). */
  stop?: boolean;
  /** Its action is typing a code, or it has nothing left to do: no button. */
  noButton?: boolean;
  /** Signing, billing, security and sign-in: the look only, the words stand. */
  fixed?: boolean;
  mail: { subject: string; text: string; html: string; fromName?: string };
}

export async function mailGallery(): Promise<GalleryMail[]> {
  process.env.RN_PUBLIC_URL = APP;
  const [E, S, G, C, J, M, P, A, F, B, PR, D, AL, DG, R, W, ER] = await Promise.all([
    import("../lib/email"), import("../lib/signin"), import("../lib/growMail"), import("../lib/claimMail"), import("../lib/notify/joined"), import("../lib/messages"), import("../lib/peers"),
    import("../lib/account"), import("../lib/forgetMail"), import("../lib/billing/emails"), import("../lib/proposals/emails"), import("../lib/documents/emails"), import("../lib/close/alerts"), import("../lib/digest"),
    import("../lib/radar/format"), import("../lib/calls/index"), import("../lib/errorRate"),
  ]);
  const out: GalleryMail[] = [];
  const add = (key: string, what: string, who: string, when: string, mail: GalleryMail["mail"], o: Pick<GalleryMail, "stop" | "noButton" | "fixed"> = {}) => out.push({ key, what, who, when, mail, ...o });

  /* ---- bringing in new members ---- */
  const fav = { inviter: "Dana Whit", title: "Fractional CMO", clients: "SaaS companies of 51–200 people in the US", theirFn: "Finance", first: "Sam", bonus: 10, link: `${APP}/i/INVITE`, stopUrl: STOP };
  add("invite", "Invite", "A fractional a member invited", "The member taps Send", G.inviteEmail({ ...fav, reason: { k: "seat", co: "Halden Robotics" } }), { stop: true });
  add("invite-bare", "Invite, little known", "A fractional a member invited", "The member taps Send", G.inviteEmail({ ...fav, title: null, clients: null, theirFn: null, reason: null }), { stop: true });
  add("remind", "Invite reminder", "The same person, not joined yet", "Once, on day 5", G.remindEmail({ inviter: "Dana Whit", daysLeft: 2, link: fav.link, stopUrl: STOP }), { stop: true });
  add("connect", "Connect", "A fractional a member wants to refer work to", "The member taps Connect", G.connectEmail({ inviter: "Dana Whit", note: "Hi Sam,\n\nI saw we both work fractional in Finance. I'm on Merlin, where fractionals refer work to each other and collaborate. Want to connect there?\n\nDana", reason: "You and Dana both held fractional seats at Halden Robotics.", link: fav.link, stopUrl: STOP }), { stop: true });
  add("known", "You already know each other", "Both members of a pair", "Each has the other in their contacts", G.knownEmail({ name: "Marcus Hale", title: "Fractional CMO", justJoined: true, reason: "You both held seats at Halden Robotics.", hiUrl: `${APP}/?p=network&hi=m1`, settingsUrl: SET }), { stop: true });
  const seat = { name: "Ana Reyes", company: "Halden Robotics", title: "Fractional VP Sales", fn: "Sales", start: "2024-03", end: null, current: true, link: `${APP}/claim/TOKEN`, stopUrl: STOP };
  add("claim", "Claim your seat: companies hiring", "A fractional on Merlin's record, not a member", "Once, an admin taps Send", C.claimSeatEmail({ ...seat, hook: { k: "demand", n: 6, fn: "sales" } }), { stop: true });
  add("claim-peers", "Claim your seat: fractionals from there", "The same, when fewer than 3 companies are hiring", "Once, an admin taps Send", C.claimSeatEmail({ ...seat, hook: { k: "peers", n: 3 } }), { stop: true });
  add("claim-looked", "Claim your seat: looked at", "The same, when neither of those holds", "Once, an admin taps Send", C.claimSeatEmail({ ...seat, hook: { k: "looked", n: 7 } }), { stop: true });
  add("claim-control", "Claim your seat: make sure it's right", "The same, when no count is big enough", "Once, an admin taps Send", C.claimSeatEmail(seat), { stop: true });
  add("refer", "A lead for someone not on Merlin", "A fractional a member refers a lead to", "The member taps Send", P.referEmail({ from: "Dana Whit", head: "Dana thinks Larkfield Robotics fits you", facts: "Larkfield Robotics: Robotics, 51–200 employees, Texas. Hiring a fractional Finance leader now.", line: "Larkfield Robotics is hiring a fractional Finance leader now.", why: "You ran finance at two robotics companies this size.", link: `${APP}/l/KEY`, stopUrl: STOP }), { stop: true });

  /* ---- members, with each other ---- */
  add("pod", "Build your first pod", "A member whose invites joined", "Once, from day 3", G.podEmail({ head: "2 fractionals joined from your invites", joined: [{ name: "Marcus Hale", title: "Fractional CMO" }, { name: "Priya Raman", title: "Fractional CFO" }], shared: 2, url: `${APP}/?p=pods`, settingsUrl: SET }), { stop: true });
  add("pod-one", "Build your first pod, one joined", "A member whose invite joined", "Once, from day 3", G.podEmail({ head: "Marcus Hale joined from your invite", joined: [{ name: "Marcus Hale", title: "Fractional CMO" }], shared: 0, url: `${APP}/?p=pods`, settingsUrl: SET }), { stop: true });
  add("joined", "Someone joined", "The member who invited them", "They join", J.joinedEmail({ first: "Marcus", both: true, bonus: 10, link: K, settingsUrl: SET }), { stop: true });
  add("claimed", "Seat claimed", "The member who invited them", "They claim their seat", M.connectEmail({ partner: "Ana", company: "Halden Robotics", link: K, settingsUrl: SET }), { stop: true });
  add("message", "New message", "A member", "Another member writes, once an hour at most", M.messageEmail({ from: "Priya", company: "Halden Robotics", holder: true, text: "Hi, I'm talking with Halden about a finance seat. What was it like working with their CEO?", link: K, settingsUrl: SET }), { stop: true });
  add("lead", "Lead referred", "A member", "A peer refers a company", P.leadEmail({ line: "Dana referred Larkfield Robotics to you: open Finance role", first: "Dana", note: "They asked me for a finance leader. You came to mind.", link: K, settingsUrl: SET }), { stop: true });
  add("team", "Team up", "A member", "A peer asks to team up", P.teamEmail({ first: "Dana", company: "Larkfield Robotics", pair: "A Finance and Marketing pitch, together.", note: "They need both of us. Want to go in together?", link: K, settingsUrl: SET }), { stop: true });

  /* ---- what Merlin found ---- */
  const card = (id: string, company: string, locked: boolean, kind: string, signal: string, whyNow: string, band: string) => ({ co: id, company, locked, kind, signal, headline: signal, whyNow, why: "Fits your ideal client.", band, about: { industry: "SaaS", hq: "Texas, US", size: "51–200 people", revenue: "$5M–$20M" }, facts: [], subject: company, url: `${APP}/?c=${id}`, ...(locked ? {} : { open: `${APP}/?c=${id}` }) });
  const cards = [card("a", "Larkfield Robotics", false, "role", "Posted a fractional CFO role", "Posted 2 days ago · Early notes get answered", "High"), card("b", "", true, "departure", "Their VP Finance left", "Left this month · Nobody holds the seat", "Medium"), card("c", "", true, "funding", "Raised a Series B", "Raised this week · Teams grow next", "Medium")];
  const day = { day: "2026-12-21", cards, moves: ["a"], total: 3, companies: 3, url: `${APP}/?p=signals`, events: cards.length } as unknown as RadarDay;
  add("crystal", "Crystal Ball", "A member with it on", "As often as they picked", R.renderRadarEmail({ name: "Sam Cole", day, unsubscribeUrl: `${APP}/api/radar/off?t=X`, settingsUrl: SET, appUrl: APP }), { stop: true });
  add("weekly", "Weekly email", "A member with it on", "Once a week", DG.renderDigest({ name: "Sam Cole", email: "sam@example.com", function: "Finance", newRoles: 9, newRolesMine: 4, newRolesMineHidden: 3, byFunction: [{ function: "Finance", n: 4 }, { function: "Marketing", n: 5 }], roles: [{ title: "Fractional CFO, 20 hours a week", industry: "Robotics", employees: "51–200", region: "Texas", listed: "2026-12-18", url: `${APP}/?r=1` }, { title: "Fractional Controller", industry: "Healthcare", employees: "201–500", region: "Ohio", listed: "2026-12-17", url: `${APP}/?r=2` }], closedRoles: 2, seatFactsMissing: 2, credits: 11, appUrl: APP, rolesUrl: `${APP}/?tab=roles`, unsubscribeUrl: `${APP}/api/table?unsubscribe=X`, settingsUrl: SET, seatsUrl: `${APP}/?p=seats`, creditsUrl: `${APP}/?p=credits` } as never), { stop: true });
  const off = `${APP}/api/alerts/off?t=X`;
  const g1 = { name: "Series B robotics", offUrl: off, lines: [{ text: "Larkfield Robotics posted a fractional CFO role", url: `${APP}/?c=a` }] };
  add("alert", "List alert, one line", "A member with an alert on", "Right away, daily or weekly", DG.renderAlertEmail({ name: "Sam Cole", every: "daily", groups: [g1], alertsUrl: `${APP}/?p=alerts`, appUrl: APP, unsubscribeUrl: off }), { stop: true });
  add("alerts", "List alerts, several lines", "A member with alerts on", "Right away, daily or weekly", DG.renderAlertEmail({ name: "Sam Cole", every: "daily", groups: [{ ...g1, lines: [...g1.lines, { text: "Halden Robotics has a new CEO", url: `${APP}/?c=b` }] }, { name: "Companies you follow", offUrl: off, lines: [{ text: "Cobalt Freight raised a Series B", url: `${APP}/?c=c` }] }], alertsUrl: `${APP}/?p=alerts`, appUrl: APP, unsubscribeUrl: off }), { stop: true });
  add("workflow", "Workflow ran", "A member with a workflow on", "The workflow runs", DG.renderAlertEmail({ name: "Sam Cole", every: "instant", groups: [{ name: "Be first in the door", offUrl: off, lines: [{ text: "A note waits for your tap: Larkfield Robotics posted a fractional CFO role", url: `${APP}/?m=1` }, { text: "Merlin added Larkfield Robotics to your targets", url: `${APP}/?p=alerts` }] }], alertsUrl: `${APP}/?p=alerts`, appUrl: APP, unsubscribeUrl: off, oneRun: true }), { stop: true });
  add("call-ready", "Drafts from a call", "A member with a call workflow on", "The call ends", await W.renderReadyEmail({ name: "Sam Cole", line: "Your follow-up email and deck outline for Larkfield Robotics are ready", company: "Larkfield Robotics", flow: "After a sales call", alertsUrl: `${APP}/?p=alerts`, appUrl: APP, lines: [{ kind: "followup" as never, label: "Follow-up email", href: "/?p=messages", url: `${APP}/?p=messages`, text: "Thanks for today\n\nHi Rhea, good to talk. I'll send the plan on Friday." }, { kind: "deck" as never, label: "Deck outline", href: "/?p=messages", url: `${APP}/?p=messages`, text: "1. Where cash stands\n2. The first 90 days" }] }), { stop: true });

  /* ---- signing in and the account ---- */
  add("signin", "Sign-in link and code", "A member", "They ask to sign in", S.oneTimeEmail("Sam Cole", K, "482913", "signin"), { fixed: true });
  add("join", "Finish joining", "A new member", "They join", S.oneTimeEmail("Sam Cole", K, "120734", "join"), { fixed: true });
  add("back", "Welcome back", "A member who joins again", "They use the join form", S.oneTimeEmail("Sam Cole", K, "774120", "back"), { fixed: true });
  add("signin-link", "Personal sign-in link", "A member", "They ask for their link", E.signInEmail("Sam Cole", K), { fixed: true });
  add("no-account", "No account yet", "An address with no account", "Someone asks to sign in with it", S.noAccountEmail(`${APP}/?join=sam@example.com`), { fixed: true });
  add("closed", "Account closed", "The member who closed it", "At once", A.closedEmail({ first: "Sam", link: `${APP}/api/account/restore?k=X`, purgeAt: "2027-01-21T00:00:00Z" }), { fixed: true });
  add("forget", "Remove my name", "The person who asked", "They use the page", F.forgetEmail(`${APP}/forget?c=X`), { fixed: true });

  /* ---- the plan ---- */
  const counts = { conversations: 2, invites: 1, unlocks: 0, roles: 6, function: "Finance", companiesFree: 16, notes: 3, proposalsOut: 1, savedViews: 2 };
  const plan = `${APP}/?p=billing&s=SIGNED`;
  add("trial-receipt", "Trial, 3 days left", "A member on the trial", "Day 11 of 14", B.trialReceiptEmail({ first: "Sam", days: 3, counts, rateLine: null, link: plan }), { fixed: true });
  add("trial-ending", "Trial, last day", "A member on the trial", "The day before it ends", B.trialEndingEmail({ first: "Sam", days: 1, notLooking: false, rateLine: null, link: plan }), { fixed: true });
  add("trial-soft", "Trial, not looking", "A member not looking for a client", "The day before it ends", B.trialEndingEmail({ first: "Sam", days: 1, notLooking: true, rateLine: null, link: plan }), { fixed: true });
  add("trial-over", "Trial over", "A member whose trial ended", "The day it ends", B.trialEndedEmail({ first: "Sam", counts, notLooking: false, rateLine: null, link: plan }), { fixed: true });
  add("renewal", "Plan renewed", "A paying member", "Each renewal", B.renewalEmail({ first: "Sam", counts, interval: "month", link: APP, tier: "pro" as never }), { fixed: true });
  add("payment-failed", "Payment didn't go through", "A paying member", "Once until one is paid", B.paymentFailedEmail({ first: "Sam", link: plan, tier: "pro" as never }), { fixed: true });
  add("ultra-ending", "Ultra stops on Pro", "A Pro member still on the Ultra trial", "3 days before, and the last day", B.closeEndingEmail({ first: "Sam", days: 3, endsOn: "December 25", link: plan }), { fixed: true });

  /* ---- proposals and documents ---- */
  const sign = `${APP}/sign/TOKEN`;
  const title = "Fractional finance leader";
  const hash = "9f2c".repeat(16);
  const x = "2027-01-21T00:00:00Z";
  add("proposal", "Proposal to sign", "The client", "The member sends it, and the reminder", PR.proposalEmail({ signer: "Rhea Stone", member: "Sam Cole", memberTitle: "Fractional CFO", title, company: "Larkfield Robotics", link: sign, expiresAt: x, note: "Two options inside, as we discussed." }), { fixed: true });
  add("proposal-code", "Code to sign", "The client", "They ask for a code", PR.codeEmail({ member: "Sam Cole", title, code: "550912" }), { fixed: true, noButton: true });
  add("proposal-signed", "Signed copy, to the client", "The client", "Everyone has signed", PR.signedEmail({ to: "signer", name: "Rhea Stone", member: "Sam Cole", signer: "Rhea Stone", title, signedAt: x, copy: `${APP}/signed/T`, hash, choice: "Operator ($6,000 a month)", sealed: { pdf: `${APP}/signed/T/pdf`, sha256: hash, check: `${APP}/verify`, attached: true } }), { fixed: true });
  add("proposal-signed-member", "Signed copy, to the member", "The member", "The client signs", PR.signedEmail({ to: "member", name: "Sam Cole", member: "Sam Cole", signer: "Rhea Stone", title, signedAt: x, copy: `${APP}/signed/T`, hash }), { fixed: true });
  add("countersign", "Countersign, to the member", "The member", "The client signs first", PR.countersignEmail({ to: "member", name: "Sam Cole", member: "Sam Cole", signer: "Rhea Stone", title, link: `${APP}/?p=proposals`, choice: "Operator ($6,000 a month)" }), { fixed: true });
  add("countersign-client", "Countersign, to the client", "The client", "They sign first", PR.countersignEmail({ to: "signer", name: "Rhea Stone", member: "Sam Cole", signer: "Rhea Stone", title, link: `${APP}/signed/T` }), { fixed: true });
  add("question", "Client's question", "The member", "The client asks", PR.questionEmail({ member: "Sam Cole", signer: "Rhea Stone", title, question: "Can we start on February 1?", link: `${APP}/?p=proposals` }), { fixed: true });
  add("handoff", "Passed to a new signer", "The new signer", "The client passes it on", PR.handoffEmail({ to: "signer", name: "Ken Oduya", from: "Rhea Stone", member: "Sam Cole", title, link: sign, expiresAt: x, note: "You sign these now." }), { fixed: true });
  add("handoff-member", "Passed on, to the member", "The member", "The client passes it on", PR.handoffEmail({ to: "member", name: "Sam Cole", from: "Rhea Stone", member: "Sam Cole", title, link: `${APP}/?p=proposals`, expiresAt: x, newSigner: "Ken Oduya" }), { fixed: true });
  add("declined", "Proposal declined", "The member", "The client declines", PR.declinedEmail({ member: "Sam Cole", signer: "Rhea Stone", title, reason: "The timing is off.", app: `${APP}/?p=proposals` }), { fixed: true });
  add("doc", "Document to sign", "Each signer, in turn", "Their turn, and the reminder", D.docInviteEmail({ signer: "Rhea Stone", member: "Sam Cole", memberTitle: "Fractional CFO", title: "msa", link: sign, expiresAt: x }), { fixed: true });
  add("doc-code", "Code to sign a document", "A signer", "They ask for a code", D.docCodeEmail({ member: "Sam Cole", title: "MSA", code: "301776" }), { fixed: true, noButton: true });
  add("doc-done", "Document signed by everyone", "Every signer and the member", "The last one signs", D.docDoneEmail({ name: "Rhea Stone", title: "MSA", signers: ["Rhea Stone", "Sam Cole"], completedAt: x, copy: `${APP}/signed/D`, download: `${APP}/signed/D/pdf`, sha256: hash, attached: true }), { fixed: true });
  add("doc-declined", "Document declined, to the member", "The member", "A signer declines", D.docDeclinedEmail({ member: "Sam Cole", signer: "Rhea Stone", title: "MSA", reason: "Legal needs changes.", app: `${APP}/?p=proposals` }), { fixed: true });
  add("doc-declined-signer", "Document declined, to a signer", "A signer who had signed", "Another signer declines", D.docDeclinedSignerEmail({ name: "Ken Oduya", decliner: "Rhea Stone", member: "Sam Cole", title: "MSA" }), { fixed: true, noButton: true });
  add("doc-canceled", "Document canceled", "A signer with a link", "The member cancels it", D.docCanceledEmail({ signer: "Rhea Stone", member: "Sam Cole", title: "MSA" }), { fixed: true, noButton: true });
  const facts = { item: "p1", what: "proposal", title, company: "Larkfield Robotics", signer: "Rhea Stone", url: `${APP}/?p=proposals&id=p1` };
  const alert = (f: object) => AL.alertWords({ ...facts, ...f } as never, SET).email!;
  add("opened", "Proposal opened", "The member", "The client's first open", alert({ kind: "open", device: "phone", afterMs: 7_200_000 }), { stop: true });
  add("reader", "New reader", "The member", "Someone else opens it", alert({ kind: "reader", readerN: 2, read: ["Pricing"], device: "computer" }), { stop: true });
  add("engaged", "Follow up now", "The member", "The client keeps coming back", alert({ kind: "engaged", visits: 3, opens: 3, totalMs: 540_000, pricing: { label: "Pricing", ms: 240_000 }, mostRead: "Pricing", looked: ["Operator", "Build"], suggestion: { key: "options", when: "Follow up tomorrow morning", why: "They are comparing two options.", draft: "Hi Rhea, want 15 minutes to pick between Operator and Build?" } }), { stop: true });
  add("term-ending", "Engagement ends soon", "The member", "Before the term ends", alert({ kind: "renewal", renewal: { days: 30, endWords: "January 21", terms: "Operator, $6,000 a month." } }), { stop: true });

  /* ---- the scheduled emails (lib/cadence, RN_EMAIL_CADENCE) ---- */
  const SC = await import("../lib/cadence/mail");
  const sch = { stopUrl: `${APP}/api/table/unsubscribe?m=X&s=Y&r=weekly` };
  const pick = (head: string, line: string, button: string, named: boolean) => ({ head, line, button, url: `${K}&c=x`, named });
  add("sched-crystal", "Crystal Ball, Mondays", "A member on Pro", "Mondays, 7 AM their time", SC.crystalMail({ date: "Monday, January 4", every: "weekly", picks: [pick("Larkspur Health is hiring a Head of Marketing.", "Lena Ortiz can introduce you.", "See the company", true), pick("Cedar and Pine lost its CMO.", "Ivo Brandt decides there.", "See the company", true), pick("Fernhill Data is hiring a Fractional VP Marketing.", "Noor Salem can introduce you.", "See the company", true)], ...sch }), { stop: true });
  add("sched-crystal-free", "Crystal Ball, Mondays, on Free", "A member on Free", "Mondays, 7 AM their time", SC.crystalMail({ date: "Monday, January 4", every: "weekly", picks: [pick("Larkspur Health is hiring a Head of Marketing.", "SaaS \u00b7 51\u2013200 \u00b7 TX", "Open it free", true), pick("This company is hiring a Fractional CMO.", "Fintech \u00b7 51\u2013200 \u00b7 TX", "Unlock this company", false), pick("This company lost its VP Marketing.", "SaaS \u00b7 11\u201350 \u00b7 OH", "Unlock this company", false)], ...sch }), { stop: true });
  const map = { paths: 40, fractionals: 9, newPaths: 6, newFr: 1 };
  const wk = { date: "Sunday, January 3", fn: "Marketing", lists: [], rolesUrl: K, mapUrl: K, ...sch };
  add("sched-weekly", "The weekly email, Sundays", "A member", "Sundays, 6 PM their time, with something new", SC.weeklyMail({ ...wk, n: 5, roles: [{ title: "Fractional CMO, 20 hours a week", line: "Larkspur Health \u00b7 Posted Tuesday", url: K, open: true }, { title: "Fractional Head of Growth", line: "Fintech, 51\u2013200 people \u00b7 Posted Friday", url: K, open: false }, { title: "VP Marketing", line: "Cedar and Pine \u00b7 Posted Monday", url: K, open: true }], map })!, { stop: true });
  add("sched-weekly-map", "The weekly email, the map alone", "A member", "A week with no new role, and a new warm path", SC.weeklyMail({ ...wk, n: 0, roles: [], map })!, { stop: true });
  add("sched-pod", "A pod that fits", "A member who has never been in a pod", "The first Wednesday, 9 AM their time", SC.podPickMail({ who: [{ name: "Theo Hale", first: "Theo", fn: "Finance" }, { name: "Priya Shah", first: "Priya", fn: "Sales" }], line: "You serve the same kind of company in different functions.", url: K, ...sch }), { stop: true });
  const inv = { url: K, ...sch };
  add("sched-invites", "Fractionals to invite", "A member whose contacts hold some", "The third Wednesday, 9 AM their time", G.monthlyInviteEmail({ n: 7, rows: [{ name: "Marco Silva", line: "Held a seat at Halden Robotics" }, { name: "Grace Liu", line: "Works with SaaS companies too" }, { name: "Omar Reed", line: "Fractional CFO at Reed Finance" }], more: 4, first: "Marco Silva held a seat at Halden Robotics.", ...inv }), { stop: true });
  add("sched-invites-unnamed", "Fractionals to invite, nobody named", "The same, known only from a calendar", "The third Wednesday, 9 AM their time", G.monthlyInviteEmail({ n: 3, rows: [{ name: "2 fractional CFOs in your contacts", line: null, mark: "CFO" }, { name: "A fractional CMO in your contacts", line: null, mark: "CMO" }], more: 0, first: null, ...inv }), { stop: true });

  /* ---- the notice that the policy changes (lib/policy, RN_POLICY_NOTICE) ---- */
  add("policy-notice", "The privacy policy changes", "Every active member, once", "December 28, 9 AM Eastern", (await import("../lib/policy/notice")).policyMail(APP, "2027-01-04"), { fixed: true });

  /* ---- the team's own ---- */
  add("errors", "Error alert", "The admins", "Too many errors, once an hour at most", ER.alertMail({ rate: 0.031, requests: 1200, errors: 37, top: [{ path: "/api/table", n: 30 }, { path: "/api/logo", n: 7 }] }, APP), { fixed: true });
  return out;
}

/** The line a mail app shows beside the subject: the hidden block at the top, without its filler. */
export const previewOf = (html: string): string =>
  (/<div style="display:none[^>]*>([\s\S]*?)<\/div>/.exec(html)?.[1] ?? "").replace(/&#8199;|&#65279;|&#847;/g, "").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").trim();
