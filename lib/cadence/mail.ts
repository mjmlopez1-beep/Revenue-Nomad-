/**
 * The scheduled emails' words (lib/cadence/run.ts decides who gets one and what is true of them), in the look every Merlin
 * email shares. One lime button leads each; the others are quiet. Every line comes in ready: a locked company has no name
 * here, a person known only from a calendar or an email header is never named, and there is never an address or a rate.
 */
import { MAIL, escHtml as esc, mailButton, mailCallout, mailFootLink, mailH, mailLabel, mailP, mailPeople, mailShell, mailSmall, footerNote, oneLine } from "../email";
import { fnWords } from "../growCore";
import { CAP_WORDS, type Every } from "./core";

const FROM = "Merlin is where fractionals refer work to each other and collaborate, from Revenue Nomad.";
const n0 = (n: number) => n.toLocaleString("en-US");
export interface Mail {
  subject: string;
  text: string;
  html: string;
}
interface Foot {
  why: string;
  settingsUrl: string;
  stopUrl: string;
}
const footText = (f: Foot) => ["--", f.why, `Stop this email: ${f.stopUrl}`, `Change your email settings: ${f.settingsUrl}`, FROM, ...(footerNote() ? [footerNote()] : [])];
const footHtml = (f: Foot) => [esc(f.why), mailFootLink(f.stopUrl, "Stop this email"), mailFootLink(f.settingsUrl, "Change your email settings"), esc(FROM), footerNote() ? esc(footerNote()) : ""].filter(Boolean);
const font = `font-family:${MAIL.font}`;
/** A small tag beside a row: "Open", "Locked". */
const tag = (text: string, quiet = false) => `<span class="cb-callout" style="display:inline-block;padding:3px 10px;border-radius:6px;background-color:${quiet ? MAIL.sand : MAIL.voltSoft};${font};font-size:12px;line-height:16px;font-weight:700;color:${MAIL.ink};white-space:nowrap">${esc(text)}</span>`;
/** One row: what it is in bold, a line under it, a tag on the right. */
const rowOf = (r: { title: string; line: string; url?: string; tag?: string; quiet?: boolean }) =>
  `<tr><td valign="middle" class="cb-line" style="padding:12px 12px 12px 0;border-bottom:1px solid ${MAIL.line};${font}">${r.url ? `<a href="${esc(r.url)}" class="cb-ink" style="font-size:16px;line-height:22px;font-weight:700;color:${MAIL.ink};text-decoration:none">${esc(r.title)}</a>` : `<span class="cb-ink" style="font-size:16px;line-height:22px;font-weight:700;color:${MAIL.ink}">${esc(r.title)}</span>`}${r.line ? `<br><span class="cb-muted" style="font-size:14px;line-height:20px;color:${MAIL.muted}">${esc(r.line)}</span>` : ""}</td>${r.tag ? `<td valign="middle" align="right" class="cb-line" style="padding:12px 0;border-bottom:1px solid ${MAIL.line}">${tag(r.tag, r.quiet)}</td>` : ""}</tr>`;
const table = (rows: string[], style: string) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="${style}">${rows.join("\n")}</table>`;

/* ---------- Crystal Ball ---------- */

export interface PickRow {
  /** What happened, as one sentence with the company in it: "Larkspur Health is hiring a Head of Marketing." */
  head: string;
  /** The way in for a company the member sees, its free facts for one they don't. */
  line: string | null;
  button: string;
  url: string;
  /** The member's plan names it. */
  named: boolean;
}
export interface BallRow {
  title: string;
  line: string;
  url: string;
}
/** "3 companies to target this week": the subject and the headline. Daily: "today". Twice a week: no span. */
export const crystalHead = (n: number, every: Every) => `${n0(n)} ${n === 1 ? "company" : "companies"} to target${every === "weekly" ? " this week" : every === "daily" ? " today" : ""}`;
const CRYSTAL_WHEN: Record<Every, string> = { weekly: "every Monday", twice: "on Mondays and Thursdays", daily: "on mornings with something new" };

export function crystalMail(o: { date: string; every: Every; picks: PickRow[]; ball: BallRow[]; ballUrl: string; settingsUrl: string; stopUrl: string }): Mail {
  const subject = crystalHead(o.picks.length, o.every);
  const foot: Foot = { why: `You get this because Crystal Ball is on, ${CRYSTAL_WHEN[o.every]}.`, settingsUrl: o.settingsUrl, stopUrl: o.stopUrl };
  const note = o.every === "weekly" ? "Crystal Ball comes Mondays. Raise it to twice a week or daily in Settings." : CAP_WORDS;
  const text = [
    subject,
    "",
    ...o.picks.flatMap((p, k) => [`${k + 1}. ${p.head}`, ...(p.line ? [`   ${p.line}`] : []), `   ${p.button}: ${p.url}`, ""]),
    ...(o.ball.length ? ["More in your Crystal Ball", ...o.ball.map((b) => `- ${b.title}. ${b.line}`), ""] : []),
    `Open Crystal Ball: ${o.ballUrl}`,
    "",
    note,
    "",
    ...footText(foot),
  ].join("\n");
  const card = (p: PickRow, k: number) =>
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 12px;border-collapse:separate"><tr><td class="${p.named ? "cb-line" : "cb-line cb-quiet"}" style="padding:16px;border:${p.named ? `2px solid ${MAIL.ember}` : `1px solid ${MAIL.line}`};border-radius:12px;background-color:${p.named ? "transparent" : MAIL.page}"><p class="cb-ink" style="margin:0 0 4px;${font};font-size:17px;line-height:24px;font-weight:700;color:${MAIL.ink}">${esc(p.head)}</p>${p.line ? mailSmall(esc(p.line), "margin:0 0 12px;") : ""}${mailButton(p.url, p.button, `margin:${p.line ? 0 : 12}px 0 0`, k === 0 ? "volt" : "outline")}</td></tr></table>`;
  const body = [
    mailLabel("Crystal Ball", "gold"),
    mailH(esc(subject), "margin-bottom:16px;"),
    ...o.picks.map(card),
    o.ball.length ? `<p class="cb-label" style="margin:20px 0 0;${font};font-size:13px;line-height:18px;font-weight:700;color:${MAIL.voltInk}">More in your Crystal Ball</p>${table(o.ball.map((b) => rowOf(b)), "margin:0 0 16px")}` : "",
    mailButton(o.ballUrl, "Open Crystal Ball", "margin:16px 0", "outline"),
    mailSmall(esc(note), "margin:0;"),
  ]
    .filter(Boolean)
    .join("\n");
  const html = mailShell({ title: subject, preheader: o.picks[0]?.head ?? subject, body, link: o.ballUrl, art: "week", footer: footHtml(foot), right: esc(o.date) });
  return { subject, text, html };
}

/* ---------- the weekly email ---------- */

export interface RoleRow {
  title: string;
  /** "Larkspur Health · Posted Tuesday", or "This company: Fintech, 51 to 200 people · Posted Wednesday". */
  line: string;
  url: string;
  open: boolean;
}
export interface WeeklyIn {
  date: string;
  /** The member's function, or null. */
  fn: string | null;
  /** New roles in it since last Sunday, and the first of them. */
  n: number;
  roles: RoleRow[];
  /** Companies those roles are at, and how many are locked to the member. */
  cos: number;
  locked: number;
  /** What a company costs to open, in words. */
  price: string;
  /** Real counts (lib/growCore.ts mapWeekWords): the map's line, what is new, each a whole number. Null: nothing new on it. */
  map: { line: string; fresh: string; newPaths: number; newFr: number } | null;
  /** The member's own saved lists with something new. */
  lists: { name: string; n: number }[];
  rolesUrl: string;
  mapUrl: string;
  settingsUrl: string;
  stopUrl: string;
}
export function weeklyMail(o: WeeklyIn): Mail | null {
  const fw = fnWords(o.fn);
  const many = o.n === 1 ? "role" : "roles";
  const listN = o.lists.reduce((a, x) => a + x.n, 0);
  const head = o.n
    ? `${n0(o.n)} new fractional ${fw ? `${fw} ` : ""}${many} this week`
    : o.map
      ? o.map.newPaths
        ? `${n0(o.map.newPaths)} new warm ${o.map.newPaths === 1 ? "path" : "paths"} this week`
        : `${n0(o.map.newFr)} new ${o.map.newFr === 1 ? "fractional" : "fractionals"} on your map this week`
      : listN
        ? `${n0(listN)} new on your lists this week`
        : null;
  if (!head) return null;
  const lead = !o.n || !o.locked ? "" : o.cos === 1 ? `The company is locked. Unlock it for ${o.price} to see which company is hiring.` : `${o.locked === o.cos ? `${o.cos === 2 ? "Both" : `All ${n0(o.cos)}`} companies are` : `${n0(o.locked)} of the ${n0(o.cos)} companies ${o.locked === 1 ? "is" : "are"}`} locked. Unlock one for ${o.price} to see which company is hiring.`;
  const more = o.n > o.roles.length ? `and ${n0(o.n - o.roles.length)} more ${o.n - o.roles.length === 1 ? "role" : "roles"}` : "";
  const foot: Foot = { why: "You get this because the weekly email is on, Sundays with something new.", settingsUrl: o.settingsUrl, stopUrl: o.stopUrl };
  const note = o.n ? "Only roles opened this week. A week with nothing new sends no email." : "A week with nothing new sends no email.";
  const text = [
    head,
    ...(lead ? ["", lead] : []),
    ...(o.n ? ["", ...o.roles.map((r) => `- ${r.title}. ${r.line} (${r.open ? "Open" : "Locked"}): ${r.url}`), ...(more ? [`  ${more}`] : [])] : []),
    ...(o.lists.length ? ["", "Your lists", ...o.lists.map((l) => `- ${l.name}: ${n0(l.n)} new`)] : []),
    ...(o.map ? ["", o.map.line, o.map.fresh] : []),
    "",
    ...(o.n || !o.map ? [`See the roles: ${o.rolesUrl}`] : []),
    ...(o.map ? [`See your map: ${o.mapUrl}`] : []),
    "",
    note,
    "",
    ...footText(foot),
  ].join("\n");
  const body = [
    mailLabel("Your week"),
    mailH(esc(head)),
    lead ? mailP(esc(lead)) : "",
    o.n ? table(o.roles.map((r) => rowOf({ title: r.title, line: r.line, url: r.url, tag: r.open ? "Open" : "Locked", quiet: !r.open })), `margin:0 0 ${more ? 8 : 16}px`) : "",
    more ? mailSmall(esc(more), "margin:0 0 16px;") : "",
    o.lists.length ? table(o.lists.map((l) => rowOf({ title: l.name, line: "Your list", tag: `${n0(l.n)} new` })), "margin:0 0 16px") : "",
    o.map ? mailCallout(`<strong>${esc(o.map.line)}</strong><br>${esc(o.map.fresh)}`, "sand") : "",
    o.n || !o.map ? mailButton(o.rolesUrl, "See the roles", "margin:0 0 12px") : "",
    o.map ? mailButton(o.mapUrl, "See your map", "margin:0 0 16px", o.n ? "outline" : "volt") : "",
    mailSmall(esc(note), "margin:0;"),
  ]
    .filter(Boolean)
    .join("\n");
  // What the subject doesn't say: the map's line under roles, else what is new on it.
  const pre = o.n ? (o.map?.line ?? lead) || (o.roles[0] ? `${o.roles[0].title}. ${o.roles[0].line}` : "") : (o.map?.line ?? `${o.lists[0]?.name}: ${n0(o.lists[0]?.n ?? 0)} new`);
  const html = mailShell({ title: head, preheader: pre, body, link: o.rolesUrl, art: "week", footer: footHtml(foot), right: esc(o.date) });
  return { subject: head, text, html };
}

/* ---------- a pod that fits ---------- */

export function podPickMail(o: { who: { name: string; first: string; fn: string }[]; fn: string; line: string; url: string; settingsUrl: string; stopUrl: string }): Mail {
  const names = o.who.map((x) => x.first).join(" and ");
  const subject = `You, ${names} would make a good pod`;
  const lead = "A pod is a small group of fractionals who pass each other leads and intros.";
  const foot: Foot = { why: "You get this once a month until you join your first pod.", settingsUrl: o.settingsUrl, stopUrl: o.stopUrl };
  const note = `The button opens Merlin, where you start the pod. ${names} join only if they say yes.`;
  const cta = "Start this pod";
  const rows = [...o.who.map((x) => ({ name: x.name, line: `Fractional ${x.fn}` })), { name: "You", line: `Fractional ${o.fn}` }];
  const text = [subject, "", lead, "", ...rows.map((r) => `- ${r.name}, ${r.line}`), "", o.line, "", `${cta}: ${oneLine(o.url)}`, "", note, "", ...footText(foot)].join("\n");
  const body = [mailLabel("Pods"), mailH(esc(subject)), mailP(esc(lead)), mailPeople(rows), mailCallout(esc(o.line)), mailButton(o.url, cta, "margin:0 0 16px"), mailSmall(esc(note), "margin:0;")].join("\n");
  const html = mailShell({ title: subject, preheader: o.line, body, link: o.url, art: "letter", footer: footHtml(foot) });
  return { subject, text, html };
}
