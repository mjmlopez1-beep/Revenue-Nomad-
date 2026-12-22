/**
 * The scheduled emails' words (lib/cadence/run.ts decides who gets one and what is true of them), in the look every Merlin
 * email shares. Owner, Dec 22, 2026: an easy read that draws the eye to one logical button. So a headline, three short rows
 * at most ("and N more" says the rest), then the button. Nothing explains the email but the one line at its foot. Every line
 * comes in ready: a locked company has no name here, a person known only from a calendar or an email header is never named,
 * and there is never an address or a rate.
 */
import { MAIL, escHtml as esc, mailButton, mailFootLink, mailH, mailLabel, mailPeople, mailShell, mailSmall, footerNote, oneLine } from "../email";
import { fnWords } from "../growCore";
import type { Every } from "./core";

const FROM = "Merlin is where fractionals refer work to each other and collaborate, from Revenue Nomad.";
const n0 = (n: number) => n.toLocaleString("en-US");
export interface Mail {
  subject: string;
  text: string;
  html: string;
}
interface Foot {
  why: string;
  stopUrl: string;
}
const footText = (f: Foot) => ["--", f.why, `Stop this email: ${f.stopUrl}`, FROM, ...(footerNote() ? [footerNote()] : [])];
const footHtml = (f: Foot) => [esc(f.why), mailFootLink(f.stopUrl, "Stop this email"), esc(FROM), footerNote() ? esc(footerNote()) : ""].filter(Boolean);
const font = `font-family:${MAIL.font}`;
/** A small tag beside a row: "Open", "Locked". */
const tag = (text: string, quiet = false) => `<span class="cb-callout" style="display:inline-block;padding:3px 10px;border-radius:6px;background-color:${quiet ? MAIL.sand : MAIL.voltSoft};${font};font-size:12px;line-height:16px;font-weight:700;color:${MAIL.ink};white-space:nowrap">${esc(text)}</span>`;
/** One row: what it is in bold, a line under it, a tag on the right. */
const rowOf = (r: { title: string; line: string; url?: string; tag?: string; quiet?: boolean }) =>
  `<tr><td valign="middle" class="cb-line" style="padding:12px 12px 12px 0;border-bottom:1px solid ${MAIL.line};${font}">${r.url ? `<a href="${esc(r.url)}" class="cb-ink" style="font-size:16px;line-height:22px;font-weight:700;color:${MAIL.ink};text-decoration:none">${esc(r.title)}</a>` : `<span class="cb-ink" style="font-size:16px;line-height:22px;font-weight:700;color:${MAIL.ink}">${esc(r.title)}</span>`}${r.line ? `<br><span class="cb-muted" style="font-size:14px;line-height:20px;color:${MAIL.muted}">${esc(r.line)}</span>` : ""}</td>${r.tag ? `<td valign="middle" align="right" class="cb-line" style="padding:12px 0;border-bottom:1px solid ${MAIL.line}">${tag(r.tag, r.quiet)}</td>` : ""}</tr>`;
const table = (rows: string[], style: string) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="${style}">${rows.join("\n")}</table>`;

/** Rows one email lists. */
export const MAIL_ROWS = 3;

/* ---------- Crystal Ball ---------- */

export interface PickRow {
  /** What happened, as Home says it: "Larkspur Health is hiring a Head of Marketing." */
  head: string;
  /** The way in for a company the member sees, its free facts for one they don't. */
  line: string | null;
  button: string;
  url: string;
  /** The member's plan names it. */
  named: boolean;
}
/** "3 companies to target this week": the subject and the headline. Daily: "today". Twice a week: no span. */
export const crystalHead = (n: number, every: Every) => `${n0(n)} ${n === 1 ? "company" : "companies"} to target${every === "weekly" ? " this week" : every === "daily" ? " today" : ""}`;
const CRYSTAL_WHEN: Record<Every, string> = { weekly: "every Monday", twice: "on Mondays and Thursdays", daily: "on mornings with something new" };

export function crystalMail(o: { date: string; every: Every; picks: PickRow[]; stopUrl: string }): Mail {
  const subject = crystalHead(o.picks.length, o.every);
  const foot: Foot = { why: `You get this because Crystal Ball is on, ${CRYSTAL_WHEN[o.every]}.`, stopUrl: o.stopUrl };
  const text = [subject, "", ...o.picks.flatMap((p, k) => [`${k + 1}. ${p.head}`, ...(p.line ? [`   ${p.line}`] : []), `   ${p.button}: ${p.url}`, ""]), ...footText(foot)].join("\n");
  const card = (p: PickRow, k: number) =>
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 ${k === o.picks.length - 1 ? 0 : 12}px;border-collapse:separate"><tr><td class="${p.named ? "cb-line" : "cb-line cb-quiet"}" style="padding:16px;border:${p.named ? `2px solid ${MAIL.ember}` : `1px solid ${MAIL.line}`};border-radius:12px;background-color:${p.named ? "transparent" : MAIL.page}"><p class="cb-ink" style="margin:0 0 4px;${font};font-size:17px;line-height:24px;font-weight:700;color:${MAIL.ink}">${esc(p.head)}</p>${p.line ? mailSmall(esc(p.line), "margin:0 0 12px;") : ""}${mailButton(p.url, p.button, `margin:${p.line ? 0 : 12}px 0 0`, k === 0 ? "volt" : "outline")}</td></tr></table>`;
  const body = [mailLabel("Crystal Ball", "gold"), mailH(esc(subject), "margin-bottom:16px;"), ...o.picks.map(card)].join("\n");
  const html = mailShell({ title: subject, preheader: o.picks[0]?.head ?? subject, body, link: o.picks[0]?.url, art: "week", footer: footHtml(foot), right: esc(o.date) });
  return { subject, text, html };
}

/* ---------- the weekly email ---------- */

export interface RoleRow {
  title: string;
  /** "Larkspur Health \u00b7 Posted Tuesday", or a locked one's free facts: "Fintech, 51 to 200 people \u00b7 Posted Friday". */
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
  /** The map's own counts (lib/grow.ts), or null with nothing new on it. */
  map: { paths: number; fractionals: number; newPaths: number; newFr: number } | null;
  /** The member's own saved lists with something new: said only in a week with no new role. */
  lists: { name: string; n: number }[];
  rolesUrl: string;
  mapUrl: string;
  stopUrl: string;
}
const count = (n: number, one: string, many: string) => `${n0(n)} ${n === 1 ? one : many}`;
/** "Your map: 40 warm paths, 6 new." */
export const mapLine = (m: NonNullable<WeeklyIn["map"]>) => (m.newPaths ? `Your map: ${count(m.paths, "warm path", "warm paths")}, ${n0(m.newPaths)} new.` : `Your map: ${count(m.fractionals, "fractional", "fractionals")}, ${n0(m.newFr)} new.`);

export function weeklyMail(o: WeeklyIn): Mail | null {
  const fw = fnWords(o.fn);
  const listN = o.lists.reduce((a, x) => a + x.n, 0);
  const kind = o.n ? "roles" : o.map ? "map" : listN ? "lists" : null;
  if (!kind) return null;
  const head =
    kind === "roles"
      ? `${n0(o.n)} new fractional ${fw ? `${fw} ` : ""}${o.n === 1 ? "role" : "roles"} this week`
      : kind === "map"
        ? o.map!.newPaths
          ? `${count(o.map!.newPaths, "new warm path", "new warm paths")} this week`
          : `${count(o.map!.newFr, "new fractional", "new fractionals")} on your map this week`
        : `${n0(listN)} new on your lists this week`;
  const roles = o.roles.slice(0, MAIL_ROWS);
  const left = o.n - roles.length;
  const more = left > 0 ? `and ${n0(left)} more` : "";
  // The headline already says what is new: the map alone says the whole.
  const map = !o.map ? "" : kind === "map" ? (o.map.newPaths ? `Your map now has ${count(o.map.paths, "warm path", "warm paths")}.` : `Your map now has ${count(o.map.fractionals, "fractional", "fractionals")}.`) : mapLine(o.map);
  const cta = kind === "map" ? { label: "See your map", url: o.mapUrl } : { label: "See the roles", url: o.rolesUrl };
  const foot: Foot = { why: "You get this because the weekly email is on, Sundays with something new.", stopUrl: o.stopUrl };
  const lists = kind === "lists" ? o.lists.slice(0, MAIL_ROWS) : [];
  const text = [
    head,
    "",
    ...roles.map((r) => `- ${r.title}. ${r.line} (${r.open ? "Open" : "Locked"}): ${r.url}`),
    ...lists.map((l) => `- ${l.name}: ${n0(l.n)} new`),
    ...(more ? [`  ${more}`] : []),
    ...(map ? [...(roles.length ? [""] : []), map] : []),
    "",
    `${cta.label}: ${cta.url}`,
    "",
    ...footText(foot),
  ].join("\n");
  const rows = [...roles.map((r) => rowOf({ title: r.title, line: r.line, url: r.url, tag: r.open ? "Open" : "Locked", quiet: !r.open })), ...lists.map((l) => rowOf({ title: l.name, line: "", tag: `${n0(l.n)} new` }))];
  const body = [
    mailLabel("Your week"),
    mailH(esc(head)),
    rows.length ? table(rows, `margin:0 0 ${more || map ? 10 : 20}px`) : "",
    more ? mailSmall(esc(more), `margin:0 0 ${map ? 4 : 20}px;`) : "",
    map ? `<p class="cb-ink" style="margin:${rows.length ? 6 : 4}px 0 20px;${font};font-size:16px;line-height:24px;font-weight:700;color:${MAIL.ink}">${esc(map)}</p>` : "",
    mailButton(cta.url, cta.label, "margin:0"),
  ]
    .filter(Boolean)
    .join("\n");
  const pre = kind === "roles" ? `${roles[0].title}. ${roles[0].line}` : kind === "map" ? map : `${lists[0].name}: ${n0(lists[0].n)} new`;
  const html = mailShell({ title: head, preheader: pre, body, link: cta.url, art: "week", footer: footHtml(foot), right: esc(o.date) });
  return { subject: head, text, html };
}

/* ---------- a pod that fits ---------- */

export function podPickMail(o: { who: { name: string; first: string; fn: string }[]; line: string; url: string; stopUrl: string }): Mail {
  const subject = `You, ${o.who.map((x) => x.first).join(" and ")} would make a good pod`;
  const foot: Foot = { why: "You get this once a month until you join your first pod.", stopUrl: o.stopUrl };
  const cta = "Start this pod";
  const rows = o.who.map((x) => ({ name: x.name, line: x.fn }));
  const text = [subject, "", ...rows.map((r) => `- ${r.name}, ${r.line}`), "", o.line, "", `${cta}: ${oneLine(o.url)}`, "", ...footText(foot)].join("\n");
  const body = [mailLabel("Pods"), mailH(esc(subject)), mailPeople(rows, "margin:0 0 8px"), mailSmall(esc(o.line), "margin:0 0 20px;"), mailButton(o.url, cta, "margin:0")].join("\n");
  const html = mailShell({ title: subject, preheader: o.line, body, link: o.url, art: "letter", footer: footHtml(foot) });
  return { subject, text, html };
}
