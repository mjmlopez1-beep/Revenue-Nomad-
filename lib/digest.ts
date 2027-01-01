/**
 * The weekly email: new open roles in the member's function, what closed, and what they can
 * add. One member's numbers only. It never names a company, since open roles keep the company
 * hidden until the member unlocks it.
 *
 * It leads with the count, then up to 5 of the roles it counts in free facts only (title,
 * function, industry, size, region, the day it was listed), each linked to its record, and the
 * one button, which opens the list it counted (Hiring now in the member's function). The
 * breakdown and the member's own numbers come after, for whoever reads on. The frame is shared
 * with the sign-in email (lib/email.ts).
 *
 * RN_EMAIL_FOOTER   optional line for the footer, such as the sender's postal address
 */
import { COMPANY_SAY, LOW_CREDITS } from "./priceWords";
import { roleDateWords } from "./roleDates";
import { webLink } from "./links";
import type { DigestData, DigestHireRow, DigestHires, DigestRole } from "./scanTypes";
import { MAIL, escHtml as esc, footerNote as footerLine, mailButton, mailCallout, mailFootLink, mailH, mailLabel, mailP, mailShell, oneLine } from "./email";
import { hiresLine, startWords } from "./hired";
import { askAbout, askLinks, askRole } from "./agentAsk";
import { withCommas } from "./withCommas";
import { mapWeekWords } from "./growCore";

/**
 * "Ask Claude · Ask ChatGPT" under an item, for members with agent access (DigestData.ask, AlertMailData.ask):
 * each opens a new chat with a question about that item filled in (lib/agentAsk.ts), in words the email
 * already shows the member. The member sends it themselves.
 */
export function askHtml(q: string): string {
  const l = askLinks(q);
  const a = (href: string, label: string) => `<a href="${esc(href)}" style="color:${MAIL.muted};text-decoration:underline">${label}</a>`;
  return `<br><span style="font-size:13px;line-height:20px;color:${MAIL.muted}">${a(l.claude, "Ask Claude")} · ${a(l.chatgpt, "Ask ChatGPT")}</span>`;
}
export function askText(q: string): string[] {
  const l = askLinks(q);
  return [`  Ask Claude: ${l.claude}`, `  Ask ChatGPT: ${l.chatgpt}`];
}

/** How many functions the list shows before the rest fold into one line. */
const MAX_FUNCTIONS = 6;
/** How many of the week's roles the email lists. */
export const DIGEST_ROLES = 5;
/** Saved views that follow hires the email covers, and the companies it lists for each. */
export const DIGEST_HIRE_VIEWS = 3;
export const DIGEST_HIRE_ROWS = 5;
/** A company that is locked for the member is never named: it has an open role, so it reads as one. */
export const LOCKED_HIRER = "A locked company";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-11-17" -> "Nov 17". */
const dayOf = (iso: unknown) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(oneLine(iso));
  return m && Number(m[2]) >= 1 && Number(m[2]) <= 12 ? `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}` : "";
};

/** A whole number of things, never negative, never NaN. */
const count = (n: unknown) => (typeof n === "number" && Number.isFinite(n) && n > 0 ? Math.round(n) : 0);
/** Only web links go in an href (escaped where used). A scheme-less "merlin.example.com/x" gets https://; javascript: and data: never pass. */
const link = (u: unknown) => (/^https?:\/\/\S+$/i.test(oneLine(u)) ? oneLine(u) : webLink(oneLine(u)) ?? "");
const plural = (n: number, one: string, many = one + "s") => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/** A new hire's question: the company by name only when the email names it (never a locked one). */
const hireAsk = (company: string, meta: string) =>
  askAbout({ company: company && company !== LOCKED_HIRER ? company : null, about: company === LOCKED_HIRER ? meta || null : null, what: `a new fractional hire${meta ? ` (${meta})` : ""}` });

export function renderDigest(d: DigestData): { subject: string; text: string; html: string } {
  const first = oneLine(d.name).split(" ")[0].slice(0, 40) || "there";
  const fn = oneLine(d.function).slice(0, 40);
  const newRoles = count(d.newRoles);
  // "Other" is a bucket, not a function anyone searches by, so it gets the general wording.
  const mine = fn && fn !== "Other" ? count(d.newRolesMine) : 0;
  const hidden = Math.min(count(d.newRolesMineHidden), mine);
  const closed = count(d.closedRoles);
  const missing = count(d.seatFactsMissing);
  const credits = count(d.credits);
  const appUrl = link(d.appUrl);
  // The button opens the list the headline counts. An older caller without one opens the app.
  const rolesUrl = link(d.rolesUrl) || appUrl;
  const unsubscribeUrl = link(d.unsubscribeUrl);
  const settingsUrl = link(d.settingsUrl);
  const seatsUrl = link(d.seatsUrl);
  const creditsUrl = link(d.creditsUrl);
  const footerNote = footerLine();
  // The roles it counts, in free facts only. A field that isn't text is left out.
  const roles = (Array.isArray(d.roles) ? d.roles : [])
    .slice(0, DIGEST_ROLES)
    .map((r: Partial<DigestRole>) => ({
      title: oneLine(r?.title).slice(0, 90),
      meta: [oneLine(r?.through).slice(0, 80).replace(/^t/, "T"), oneLine(r?.industry).slice(0, 60), oneLine(r?.employees) ? `${oneLine(r?.employees).slice(0, 20)} employees` : "", oneLine(r?.region).slice(0, 60)].filter(Boolean).join(" · "),
      day: dayOf(r?.listed),
      dates: roleDateWords(dayOf(r?.posted) ? oneLine(r?.posted) : null, dayOf(r?.listed) ? oneLine(r?.listed) : null, dayOf) ?? "",
      url: link(r?.url),
    }))
    .filter((r) => r.title)
    .map((r) => ({ ...r, q: d.ask === true ? askRole({ title: r.title, meta: r.meta }) : "" }));
  // Saved views that follow hires, with what newly matches each: free facts only, a locked company unnamed, never who held the seat.
  const hires = (Array.isArray(d.hires) ? d.hires : [])
    .map((h: Partial<DigestHires>) => ({
      name: oneLine(h?.name).slice(0, 120),
      n: count(h?.n),
      functions: (Array.isArray(h?.functions) ? h.functions : []).map((x) => oneLine(x).slice(0, 40)).filter(Boolean),
      inProfile: h?.inProfile === true,
      url: link(h?.url),
      rows: (Array.isArray(h?.rows) ? h.rows : []).slice(0, DIGEST_HIRE_ROWS).map((r: Partial<DigestHireRow>) => ({
        company: oneLine(r?.company).slice(0, 80) || LOCKED_HIRER,
        // When the hire started (it was added to Merlin this week, the hire itself may be older).
        meta: [oneLine(r?.function).slice(0, 40), startWords(oneLine(r?.start)) ? `started ${startWords(oneLine(r?.start))}` : ""].filter(Boolean).join(" · "),
        url: link(r?.url),
      })).map((r) => ({ ...r, q: d.ask === true ? hireAsk(r.company, oneLine(r.meta)) : "" })),
    }))
    .filter((h) => h.n > 0)
    .slice(0, DIGEST_HIRE_VIEWS);
  // No new open role this week, only new hires for a saved view: the email leads with the first view's line.
  const hireOnly = newRoles === 0 && hires.length > 0;

  /* ---- the words ---- */

  // The headline is a number and what it counts, so the subject and the top of the email match.
  const heroCount = hireOnly ? hires[0].n : mine > 0 ? mine : newRoles;
  const heroLabel = hireOnly
    ? hiresLine(hires[0].n, hires[0].functions, hires[0].inProfile, true).replace(/^\d+ /, "")
    : mine > 0
      ? `new ${fn} ${mine === 1 ? "role" : "roles"} this week`
      : `new fractional ${newRoles === 1 ? "role" : "roles"} this week`;
  const subject = heroCount > 0 ? `${heroCount} ${heroLabel}` : "No new fractional roles this week";
  const hireCta = "Open the list";

  // How a locked company opens, as the member's plan has it: never "2 credits" to a member whose first company each day is free.
  const plan = d.unlock === "pro" || d.unlock === "day" ? d.unlock : "credits";
  const FIRST_FREE = "Your first company each day opens free";
  const opensWords = (one: boolean) =>
    plan === "pro"
      ? `${FIRST_FREE}, and so does any company in your Crystal Ball.`
      : plan === "day"
        ? `${FIRST_FREE}, then each is ${COMPANY_SAY}.`
        : `Unlock ${one ? "it" : "one"} for ${COMPANY_SAY} to see which company is hiring.`;
  let lead: string;
  if (mine > 0) {
    if (hidden === 0) lead = mine === 1 ? "You can already see the company." : mine === 2 ? "You can already see both companies." : `You can already see all ${withCommas(mine)} companies.`;
    else if (mine === 1) lead = `The company is locked. ${opensWords(true)}`;
    else if (hidden === mine) lead = `${mine === 2 ? "Both companies are" : `All ${withCommas(mine)} companies are`} locked. ${opensWords(false)}`;
    else if (hidden === 1) lead = `1 of the ${withCommas(mine)} companies is locked. ${opensWords(true)}`;
    else lead = `${hidden} of the ${withCommas(mine)} companies are locked. ${opensWords(false)}`;
  } else if (newRoles > 0) {
    const none = fn && fn !== "Other" ? (newRoles === 1 ? `It is not in ${fn}. ` : `None are in ${fn}. `) : "";
    const stays = `${newRoles === 1 ? "The" : "Each"} company stays locked until you`;
    lead = plan === "credits" ? `${none}${stays} unlock it for ${COMPANY_SAY}.` : `${none}${stays} open it. ${opensWords(newRoles === 1)}`;
  } else if (hireOnly) {
    // Why this email came: the view the member saved, by its own name.
    lead = hires[0].name ? `From your list “${hires[0].name}”.` : "";
  } else {
    lead = "The roles that were already open are still listed.";
  }

  const all = (Array.isArray(d.byFunction) ? d.byFunction : [])
    .map((r) => ({ function: oneLine(r?.function).slice(0, 40), n: count(r?.n) }))
    .filter((r) => r.function && r.n > 0)
    .sort((a, b) => b.n - a.n);
  // "Other" is no function: it goes in with the rest, so the list never shows two "Other" lines.
  const rows = all.filter((r) => r.function !== "Other");
  const shown = rows.slice(0, MAX_FUNCTIONS);
  const rest = rows.slice(MAX_FUNCTIONS).reduce((sum, r) => sum + r.n, 0) + all.filter((r) => r.function === "Other").reduce((sum, r) => sum + r.n, 0);
  // A list with one line that repeats the headline adds nothing.
  const showList = newRoles > 0 && shown.length > 0 && !(shown.length === 1 && rest === 0 && shown[0].n === heroCount);

  // Saved searches with new matches this week, most first. Names only, never a company.
  const alerts = (Array.isArray(d.alerts) ? d.alerts : [])
    .map((a) => ({ name: oneLine(a?.name).slice(0, 120), n: count(a?.n) }))
    .filter((a) => a.name && a.n > 0)
    .sort((a, b) => b.n - a.n)
    .slice(0, 10);
  const alertsTitle = "Your lists";
  const alertNew = (n: number) => `${n} new`;

  const closedLine =
    closed === 0 ? "" : closed === 1 ? "1 role closed this week. Its company is visible again." : `${withCommas(closed)} roles closed this week. Their companies are visible again.`;
  // The seats line and the credits line, each with the words that link (Your seats, Your credits: signed in).
  const seatsParts: [string, string, string] | null =
    missing === 0
      ? null
      : missing === 1
        ? ["1 thing is still missing on your seats. ", "Add it", " and you earn a credit."]
        : [`${missing} things are still missing on your seats. `, "Add one", " and you earn a credit."];
  const seatsLine = seatsParts ? seatsParts.join("") : "";
  // Low on credits: say how to earn, unless the seats line just did.
  const creditsParts: [string, string, string] =
    credits === 0
      ? seatsLine
        ? ["You have ", "0 credits", "."]
        : ["You have 0 credits. ", "Add a fact you know", " and you earn one."]
      : credits <= LOW_CREDITS
        ? seatsLine
          ? ["You have ", plural(credits, "credit"), " left."]
          : [`You have ${plural(credits, "credit")} left. `, "Add a fact you know", " and you earn another."]
        : ["You have ", `${credits} credits`, " to spend."];
  const creditsLine = creditsParts.join("");
  // The member's map this week (lib/growCore.ts mapWeekWords): one line, only when something on it is new, real counts only.
  const mapUrl = link(d.map?.url);
  const mapW = d.map ? mapWeekWords(d.map) : null;
  // A week with nothing new: the button says what it shows, the roles already open (never "this week's").
  const cta = heroCount > 0 ? "See this week's roles" : "See all open roles";
  const why = `You get this once a week because you're a Merlin member.${settingsUrl ? " Choose which emails you get in Notifications." : ""}`;
  const listTitle = "New roles by function";
  const restLabel = "Other functions";

  /* ---- plain text ---- */

  const roleMeta = (r: (typeof roles)[number]) => [r.meta, r.dates].filter(Boolean).join(" · ");
  const text = [
    `Hi ${first},`,
    "",
    hireOnly
      ? `${heroCount} ${heroLabel}.${lead ? " " + lead : ""}`
      : heroCount > 0
        ? `${heroCount} ${heroLabel.replace(" this week", " opened this week")}.${lead ? " " + lead : ""}`
        : `No new fractional roles opened this week. ${lead}`,
    ...(roles.length ? ["", ...roles.flatMap((r) => [r.title, ...(roleMeta(r) ? [`  ${roleMeta(r)}`] : []), ...(r.url ? [`  ${r.url}`] : []), ...(r.q ? askText(r.q) : [])])] : []),
    ...(rolesUrl && !hireOnly ? ["", cta, rolesUrl] : []),
    // Each saved view that follows hires: its line (the first one is the headline in a week with no new roles), the companies, the view.
    ...hires.flatMap((h, k) => [
      ...(hireOnly && k === 0 ? [] : ["", `${hiresLine(h.n, h.functions, h.inProfile, true)}.`]),
      ...(h.name && !(hireOnly && k === 0) ? [`  From your list “${h.name}”`] : []),
      "",
      ...h.rows.flatMap((r) => [`${r.company}${r.meta ? ` · ${r.meta}` : ""}`, ...(r.url ? [`  ${r.url}`] : []), ...(r.q ? askText(r.q) : [])]),
      ...(h.url ? ["", hireCta, h.url] : []),
    ]),
    ...(showList ? ["", listTitle, ...shown.map((r) => `  ${r.function}  ${r.n}`), ...(rest ? [`  ${restLabel}  ${rest}`] : [])] : []),
    ...(alerts.length ? ["", alertsTitle, ...alerts.map((a) => `  ${a.name}  ${alertNew(a.n)}`)] : []),
    ...(mapW ? ["", mapW.line, ...(mapUrl ? [`${mapW.cta}: ${mapUrl}`] : [])] : []),
    ...(closedLine ? ["", closedLine] : []),
    ...(seatsLine ? ["", seatsLine, ...(seatsUrl ? [seatsUrl] : [])] : []),
    "",
    creditsLine,
    ...(creditsUrl ? [creditsUrl] : []),
    "",
    "--",
    why,
    ...(settingsUrl ? ["Notifications", settingsUrl] : []),
    ...(unsubscribeUrl ? ["To stop these emails, open this link", unsubscribeUrl] : []),
    ...(footerNote ? [footerNote] : []),
  ].join("\n");

  /* ---- HTML ---- */

  const num = "font-variant-numeric:tabular-nums;";
  // The one ember element: a 10px dot before the count of roles live this week. The count itself is ember-ink, the ember for text on white.
  // New hires are no live opening: their count is ink, with no dot.
  const hero =
    heroCount > 0
      ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 12px"><tr>
${hireOnly ? "" : `<td valign="middle" style="padding:0 8px 0 0;font-size:0;line-height:0"><span style="display:inline-block;width:10px;height:10px;border-radius:5px;background:${MAIL.ember}"></span></td>\n`}<td valign="middle" class="${hireOnly ? "cb-ink" : "cb-ember"}" style="padding:0 12px 0 0;font-family:${MAIL.font};font-size:48px;line-height:52px;font-weight:800;letter-spacing:-0.03em;${num}color:${hireOnly ? MAIL.ink : MAIL.emberInk}">${heroCount}</td>
<td valign="middle" class="cb-ink" style="font-family:${MAIL.font};font-size:22px;line-height:26px;font-weight:800;letter-spacing:-0.02em;color:${MAIL.ink}">${esc(heroLabel)}</td>
</tr></table>`
      : `<p class="cb-ink" style="margin:0 0 12px;font-family:${MAIL.font};font-size:22px;line-height:28px;font-weight:800;letter-spacing:-0.02em;color:${MAIL.ink}">No new fractional roles this week</p>`;

  const cell = (body: string, align: "left" | "right", bold: boolean) =>
    `<td align="${align}" class="cb-ink" style="padding:10px 0;border-top:1px solid ${MAIL.line};font-family:${MAIL.font};font-size:15px;line-height:20px;${align === "right" ? `${num}white-space:nowrap;padding-left:12px;` : ""}color:${MAIL.ink};font-weight:${bold ? 700 : 400}">${body}</td>`;
  const list = showList
    ? `<p class="cb-muted" style="margin:0 0 8px;font-family:${MAIL.font};font-size:13px;line-height:20px;font-weight:700;color:${MAIL.muted}">${listTitle}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px;border-bottom:1px solid ${MAIL.line}">
${shown.map((r) => `<tr>${cell(esc(r.function), "left", r.function === fn)}${cell(String(r.n), "right", true)}</tr>`).join("\n")}${
        rest ? `\n<tr>${cell(restLabel, "left", false)}${cell(String(rest), "right", true)}</tr>` : ""
      }
</table>`
    : "";

  const alertList = alerts.length
    ? `<p class="cb-muted" style="margin:0 0 8px;font-family:${MAIL.font};font-size:13px;line-height:20px;font-weight:700;color:${MAIL.muted}">${alertsTitle}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px;border-bottom:1px solid ${MAIL.line}">
${alerts.map((a) => `<tr>${cell(esc(a.name), "left", false)}${cell(alertNew(a.n), "right", true)}</tr>`).join("\n")}
</table>`
    : "";

  // Each role: its title as a link to its record, its free facts under it, and the day it was listed.
  const roleList = roles.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px;border-bottom:1px solid ${MAIL.line}">
${roles
  .map(
    (r) => `<tr>
<td valign="top" style="padding:12px 12px 12px 0;border-top:1px solid ${MAIL.line};font-family:${MAIL.font}">${
      r.url
        ? `<a href="${esc(r.url)}" class="cb-ink" style="font-size:16px;line-height:22px;font-weight:700;color:${MAIL.ink};text-decoration:underline">${esc(r.title)}</a>`
        : `<span class="cb-ink" style="font-size:16px;line-height:22px;font-weight:700;color:${MAIL.ink}">${esc(r.title)}</span>`
    }${r.meta ? `<br><span style="font-size:14px;line-height:20px;color:${MAIL.muted}">${esc(r.meta)}</span>` : ""}${r.q ? askHtml(r.q) : ""}</td>
<td valign="top" align="right" style="padding:13px 0 12px;border-top:1px solid ${MAIL.line};font-family:${MAIL.font};font-size:14px;line-height:20px;${num}white-space:nowrap;color:${MAIL.muted}">${esc(r.day)}</td>
</tr>`,
  )
  .join("\n")}
</table>`
    : "";

  // A saved view that follows hires: its line in bold (the headline already says it in a week with no new roles), the
  // companies that newly match (each a link to its record, never a locked company's name, never who held the seat), and a
  // button to the view: the email's filled button in a week with no new roles, an outlined one under the roles' button
  // otherwise (and for a second view), so the email still has one main button.
  const outlineButton = (href: string, label: string) => mailButton(href, label, "margin:0 0 32px", "outline");
  const hireBlocks = hires
    .map((h, k) => {
      const lead0 = hireOnly && k === 0;
      const head = lead0
        ? ""
        : `<p class="cb-ink" style="margin:0 0 4px;font-family:${MAIL.font};font-size:17px;line-height:24px;font-weight:800;letter-spacing:-0.01em;color:${MAIL.ink}">${esc(hiresLine(h.n, h.functions, h.inProfile, true))}</p>${
            h.name ? `\n<p class="cb-muted" style="margin:0 0 12px;font-family:${MAIL.font};font-size:14px;line-height:20px;color:${MAIL.muted}">From your list “${esc(h.name)}”</p>` : ""
          }`;
      const list = h.rows.length
        ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 16px;border-bottom:1px solid ${MAIL.line}">
${h.rows
  .map(
    (r) => `<tr><td valign="top" style="padding:12px 0;border-top:1px solid ${MAIL.line};font-family:${MAIL.font}">${
      r.url
        ? `<a href="${esc(r.url)}" class="cb-ink" style="font-size:16px;line-height:22px;font-weight:700;color:${MAIL.ink};text-decoration:underline">${esc(r.company)}</a>`
        : `<span class="cb-ink" style="font-size:16px;line-height:22px;font-weight:700;color:${MAIL.ink}">${esc(r.company)}</span>`
    }${r.meta ? `<br><span style="font-size:14px;line-height:20px;${num}color:${MAIL.muted}">${esc(r.meta)}</span>` : ""}${r.q ? askHtml(r.q) : ""}</td></tr>`,
  )
  .join("\n")}
</table>`
        : "";
      const way = !h.url ? "" : hireOnly && k === 0 ? mailButton(h.url, hireCta, "margin:0 0 32px") : outlineButton(h.url, hireCta);
      return [head, list, way].filter(Boolean).join("\n");
    })
    .join("\n");

  // A line with its link words linked (signed in), or plain when there is no link.
  const linked = (parts: [string, string, string], href: string) =>
    href ? `${esc(parts[0])}<a href="${esc(href)}" class="cb-ink" style="color:${MAIL.ink};font-weight:700;text-decoration:underline">${esc(parts[1])}</a>${esc(parts[2])}` : esc(parts.join(""));
  const seats = seatsParts ? mailCallout(linked(seatsParts, seatsUrl), "mint") : "";

  // The headline, then the roles it counts (each one a link), then the one button, which opens that list in the app.
  const body = [
    mailP(`Hi ${esc(first)},`),
    hero,
    lead ? mailP(esc(lead), rolesUrl || roles.length || hires.length ? "margin-bottom:24px;" : "margin-bottom:32px;") : "",
    roleList,
    rolesUrl && !hireOnly ? mailButton(rolesUrl, cta, "margin:0 0 32px") : "",
    hireBlocks,
    list,
    alertList,
    mapW ? mailCallout(`${esc(mapW.line)}${mapUrl ? ` <a href="${esc(mapUrl)}" class="cb-ink" data-map-line style="color:${MAIL.ink};font-weight:700;text-decoration:underline;white-space:nowrap">${esc(mapW.cta)}</a>` : ""}`, "mint") : "",
    closedLine ? mailP(esc(closedLine)) : "",
    seats,
    mailP(linked(creditsParts, creditsUrl), "margin-bottom:0;"),
  ]
    .filter(Boolean)
    .join("\n");

  const html = mailShell({
    title: subject,
    art: "week",
    link: appUrl || unsubscribeUrl,
    preheader: oneLine([lead, creditsLine].filter(Boolean).join(" ")),
    body,
    footer: [
      esc(why),
      [
        settingsUrl ? mailFootLink(settingsUrl, "Notifications") : "",
        unsubscribeUrl ? mailFootLink(unsubscribeUrl, "Unsubscribe") : "",
      ]
        .filter(Boolean)
        .join(" · "),
      footerNote ? esc(footerNote) : "",
    ],
  });

  return { subject: oneLine(subject), text, html };
}

/* ---------- a list alert's email (Stage 7a): a seat ended, a new leader, a fact changed, funding, someone you know ---------- */

/** One alert's news in the email: its name (the list, or "Companies you follow"), its lines, its link off. */
export interface AlertMailGroup {
  name: string;
  /** Each line as the member sees Merlin (a locked company described, never named), with its link (signed in). */
  lines: { text: string; url: string; ask?: string }[];
  /** One click turns this alert off (signed for the member and the alert). */
  offUrl: string;
}
export interface AlertMailData {
  name: string;
  every: "instant" | "daily" | "weekly";
  groups: AlertMailGroup[];
  /** Alerts and workflows in the app, signed in. */
  alertsUrl: string;
  appUrl: string;
  /** The link a mail app's own unsubscribe button posts to: every alert in this email off. */
  unsubscribeUrl: string;
  /** One workflow run: the subject is what happened (its first line), not a count of its lines. */
  oneRun?: boolean;
}
/** Lines an alert's group lists before "And N more". */
export const ALERT_MAIL_LINES = 8;

/** The email for one or more list alerts: what happened at the companies on the list, in free words, each line a link. */
export function renderAlertEmail(d: AlertMailData): { subject: string; text: string; html: string } {
  const first = oneLine(d.name).split(" ")[0].slice(0, 40) || "there";
  const groups = (Array.isArray(d.groups) ? d.groups : [])
    .map((g) => ({
      name: oneLine(g?.name).slice(0, 120),
      // `ask`: the member has agent access and the line may be asked about (lib/notify/events.ts): Ask Claude · Ask ChatGPT under it.
      lines: (Array.isArray(g?.lines) ? g.lines : []).map((l) => ({ text: oneLine(l?.text).slice(0, 240), url: link(l?.url), ask: oneLine(l?.ask) })).filter((l) => l.text),
      offUrl: link(g?.offUrl),
    }))
    .filter((g) => g.name && g.lines.length);
  const n = groups.reduce((a, g) => a + g.lines.length, 0);
  const when = d.every === "daily" ? "this morning" : d.every === "weekly" ? "this week" : "just now";
  // One workflow run: a short subject, the first clause of what happened and the workflow's name ("A note waits for your tap · Be first in the door").
  const runSubject = d.oneRun && groups.length === 1 ? `${groups[0].lines[0].text.split(/[:.](?:\s|$)/)[0].trim()} · ${groups[0].name}` : null;
  const subject = runSubject ?? (n === 1 ? groups[0].lines[0].text : `${n} alerts ${when}: ${groups.map((g) => g.name).slice(0, 2).join(", ")}${groups.length > 2 ? " and more" : ""}`);
  const alertsUrl = link(d.alertsUrl);
  const unsubscribeUrl = link(d.unsubscribeUrl);
  const footerNote = footerLine();
  // A workflow's email speaks of the workflow, in the new names (Workflows, in-app notifications).
  const why = d.oneRun ? "You get this because one of your workflows is on. Pause it, or choose in-app notifications only, in Workflows." : "You get this because an alert of yours is on. Each alert has its own link to turn it off, and every alert is in Alerts and workflows.";
  const pageName = d.oneRun ? "Workflows" : "Alerts and workflows";
  const offWords = d.oneRun ? "Pause this workflow" : "Turn this alert off";
  const text = [
    `Hi ${first},`,
    "",
    ...groups.flatMap((g) => [
      g.name,
      ...g.lines.slice(0, ALERT_MAIL_LINES).flatMap((l) => [`  ${l.text}`, ...(l.url ? [`  ${l.url}`] : []), ...(l.ask ? askText(l.ask) : [])]),
      ...(g.lines.length > ALERT_MAIL_LINES ? [`  And ${g.lines.length - ALERT_MAIL_LINES} more in Merlin.`] : []),
      ...(g.offUrl ? [`  ${offWords}: ${g.offUrl}`] : []),
      "",
    ]),
    "--",
    why,
    ...(alertsUrl ? [pageName, alertsUrl] : []),
    ...(footerNote ? [footerNote] : []),
  ].join("\n");
  // The headline: the one line itself, what the workflow's run did, or how many there are. What it says is not said again
  // under it, and the button opens that line; several alerts share one button, to their page.
  const top = groups[0].lines[0];
  const run = !!runSubject;
  const clause = run ? top.text.split(/[:.](?:\s|$)/)[0].trim() : "";
  const head = n === 1 && !run ? top.text : run ? clause : `${n} alerts ${when}`;
  const rowOf = (l: { text: string; url: string; ask: string }) =>
    `<tr><td style="padding:12px 0;border-top:1px solid ${MAIL.line};font-family:${MAIL.font};font-size:15px;line-height:22px">${
      l.url ? `<a href="${esc(l.url)}" class="cb-ink" style="color:${MAIL.ink};font-weight:700;text-decoration:underline">${esc(l.text)}</a>` : `<span class="cb-ink" style="color:${MAIL.ink};font-weight:700">${esc(l.text)}</span>`
    }${l.ask ? askHtml(l.ask) : ""}</td></tr>`;
  // One alert: its link off sits under the button, never above it.
  let offOne = "";
  const blocks = groups
    .map((g, k) => {
      const lines = g.lines.slice(0, ALERT_MAIL_LINES).map((l, q) => {
        if (k || q || (n > 1 && !run)) return l;
        const rest = run ? l.text.slice(clause.length).replace(/^[:.\s]+/, "") : "";
        return { ...l, text: rest ? rest.charAt(0).toUpperCase() + rest.slice(1) : "" };
      });
      const rows = lines.filter((l) => l.text).map(rowOf).join("\n");
      const asks = lines.filter((l) => !l.text && l.ask).map((l) => askHtml(l.ask)).join("");
      const more = g.lines.length > ALERT_MAIL_LINES ? mailP(esc(`And ${g.lines.length - ALERT_MAIL_LINES} more in Merlin.`)) : "";
      const off = g.offUrl ? `<p style="margin:${groups.length === 1 ? "0" : "0 0 20px"};font-family:${MAIL.font};font-size:13px;line-height:20px;color:${MAIL.muted}"><a href="${esc(g.offUrl)}" style="color:${MAIL.muted};text-decoration:underline">${offWords}</a></p>` : "";
      if (groups.length === 1) offOne = off;
      const name = groups.length > 1 ? `<p class="cb-muted" style="margin:0 0 8px;font-family:${MAIL.font};font-size:13px;line-height:20px;font-weight:700;color:${MAIL.muted}">${esc(g.name)}</p>\n` : "";
      return `${asks ? mailP(asks) : ""}${name}${rows ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 ${groups.length === 1 ? 16 : 8}px;border-bottom:1px solid ${MAIL.line}">\n${rows}\n</table>\n` : ""}${more}${groups.length > 1 ? off : ""}`;
    })
    .join("\n");
  const pageWords = d.oneRun ? "Open Workflows" : "Open your alerts";
  const oneUrl = run || n === 1 ? top.url : "";
  // One lime button: the one alert, else the page. Past 4 lines it sits above them, so it is on a phone's first screen.
  const button = oneUrl ? mailButton(oneUrl, "See the details", "margin:4px 0 16px") : alertsUrl ? mailButton(alertsUrl, pageWords, "margin:4px 0 16px") : "";
  const above = n > 4;
  const body = [groups.length === 1 ? mailLabel(groups[0].name) : "", mailH(esc(head)), above ? button : "", blocks, above ? "" : button, offOne].filter(Boolean).join("\n");
  const html = mailShell({
    title: subject,
    art: "week",
    link: d.appUrl || alertsUrl,
    // What the subject doesn't say: the alert it came from, or what else the run did.
    preheader: oneLine(n === 1 && !run ? `From your alert ${groups[0].name}, ${when}.` : run ? groups[0].lines.map((l, k) => (k ? l.text : l.text.slice(clause.length).replace(/^[:.\s]+/, ""))).filter(Boolean).join(". ") || `Your workflow ${groups[0].name} ran.` : groups.map((g) => `${g.name}: ${g.lines[0]?.text ?? ""}`).join(" · ")).slice(0, 180),
    body,
    footer: [esc(why), [alertsUrl ? mailFootLink(alertsUrl, pageName) : "", unsubscribeUrl ? mailFootLink(unsubscribeUrl, "Unsubscribe") : ""].filter(Boolean).join(" · "), footerNote ? esc(footerNote) : ""],
  });
  return { subject: oneLine(subject).slice(0, 160), text, html };
}
