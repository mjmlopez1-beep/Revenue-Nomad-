/**
 * "Fractionals to invite", once a month (owner, Dec 22, 2026: "Build monthly fractionals to invite"), the pure half: when it
 * goes, what each person's line may say, and the counts. No I/O and no Node imports. lib/inviteMonthly.ts is the server's half.
 *
 *  When. The third Wednesday of the month, in the morning: from 13:00 UTC, the hour Crystal Ball and the morning alerts go
 *  (Merlin keeps no member's time zone), which is 8 AM Eastern in winter and 9 AM in summer. It is Wednesday at that hour
 *  everywhere in the United States. Past MONTHLY_TO_UTC nothing starts that day. A member whose 3 emails in 7 days are used
 *  up is tried again on the Thursday and the Friday, then the month is skipped.
 *
 *  Off unless RN_INVITE_MONTHLY=1.
 *
 *  A role is said in Merlin's own words (roleOf), never as the title was typed: a typed title can hold a name, an address or
 *  another site's name, and none of those may reach the email.
 */
import { fnWords } from "./growCore";
import { functionOf } from "./tableFields";

const DAY = 86_400_000;

/** People one email lists. The rest are counted: "and 3 more in your contacts". */
export const MONTHLY_PEOPLE = 3;
/** A person shown this many times with no invite from the member is not shown again. */
export const MONTHLY_SHOWS = 2;
/** The morning, in UTC hours: it starts at the first look from here, and never from MONTHLY_TO_UTC on. */
export const MONTHLY_FROM_UTC = 13;
export const MONTHLY_TO_UTC = 18;
/** The days it may go: the third Wednesday, the Thursday and the Friday after it. */
export const MONTHLY_DAYS = 3;

export const monthlyOn = (env: Record<string, string | undefined> = process.env) => env.RN_INVITE_MONTHLY === "1";

/** The day of the month of the third Wednesday (`month` 1 to 12). */
export function thirdWednesday(year: number, month: number): number {
  const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  return 1 + ((3 - first + 7) % 7) + 14;
}

/** The month ("2027-01") whose email may go at `nowMs`, or null when it isn't one of its mornings. */
export function monthlyDue(nowMs: number): string | null {
  const d = new Date(nowMs);
  const h = d.getUTCHours();
  if (h < MONTHLY_FROM_UTC || h >= MONTHLY_TO_UTC) return null;
  const since = d.getUTCDate() - thirdWednesday(d.getUTCFullYear(), d.getUTCMonth() + 1);
  return since >= 0 && since < MONTHLY_DAYS ? monthOf(nowMs) : null;
}
export const monthOf = (nowMs: number) => new Date(nowMs).toISOString().slice(0, 7);

/* ---------- a role, in Merlin's words ---------- */

export interface Role {
  /** "Fractional" or "Interim". */
  kind: "Fractional" | "Interim";
  /** "CFO", "VP Sales", "Head of People", "RevOps leader". Null: only that they are a fractional. */
  one: string | null;
  many: string | null;
  /** 2 or 3 letters for the round mark of someone the email doesn't name. */
  mark: string;
}

const CHIEF: [RegExp, string][] = [
  [/revenue/, "CRO"],
  [/marketing/, "CMO"],
  [/financ/, "CFO"],
  [/operating|operations/, "COO"],
  [/information security|security/, "CISO"],
  [/technology|technical/, "CTO"],
  [/information/, "CIO"],
  [/product/, "CPO"],
  [/human resources|people/, "CHRO"],
];
const AREA: [RegExp, string][] = [
  [/customer success/, "Customer Success"],
  [/product marketing/, "Product Marketing"],
  [/sales|revenue/, "Sales"],
  [/marketing/, "Marketing"],
  [/finance/, "Finance"],
  [/people|human resources|hr/, "People"],
  [/operations|ops/, "Operations"],
  [/product/, "Product"],
  [/engineering/, "Engineering"],
  [/growth/, "Growth"],
];
const areaOf = (t: string) => AREA.find(([re]) => new RegExp(`^(?:${re.source})\\b`).test(t))?.[1] ?? null;

/** What a title or a seat's role says they do, in Merlin's words. `fn`: the function on record, when the title says nothing. */
export function roleOf(title: string | null | undefined, fn?: string | null): Role {
  const t = ` ${String(title ?? "").toLowerCase().replace(/\s+/g, " ")} `;
  const kind = /\binterim\b/.test(t) && !/\bfractional\b/.test(t) ? "Interim" : "Fractional";
  const out = (one: string, many: string, mark: string): Role => ({ kind, one, many, mark });
  const c = /\bv?(cfo|cmo|cro|coo|cto|cio|ciso|cpo|chro)s?\b/.exec(t);
  const chief = /\bchief ([a-z ]{4,30}?) officer\b/.exec(t);
  const short = c && (!chief || c.index < chief.index) ? c[1].toUpperCase() : chief ? CHIEF.find(([re]) => re.test(chief[1]))?.[1] : undefined;
  if (short) return out(short, `${short}s`, short.length <= 3 ? short : short.slice(0, 2));
  const lead = /\b(vp|vice president|head)(?: of|,)? /.exec(t);
  const area = lead ? areaOf(t.slice(lead.index + lead[0].length)) : null;
  if (lead && area) return lead[1] === "head" ? out(`Head of ${area}`, `Heads of ${area}`, "HD") : out(`VP ${area}`, `VPs of ${area}`, "VP");
  const f = fnWords(functionOf(title) ?? null) ?? fnWords(fn);
  return f ? out(`${f} leader`, `${f} leaders`, "FR") : { kind, one: null, many: null, mark: "FR" };
}
/** "Fractional CFO", "Interim COO", "Fractional". */
export const roleWords = (r: Role) => (r.one ? `${r.kind} ${r.one}` : r.kind);
/** Someone the email doesn't name: "A fractional CFO in your contacts", "2 fractional CFOs in your contacts". */
export function unnamedWords(r: Role, n = 1): string {
  const kind = r.kind.toLowerCase();
  const what = n === 1 ? `${kind === "interim" ? "An" : "A"} ${kind}${r.one ? ` ${r.one}` : kind === "interim" ? " leader" : ""}` : `${n} ${r.many ? `${kind} ${r.many}` : kind === "interim" ? "interim leaders" : "fractionals"}`;
  return `${what} in your contacts`;
}

/**
 * An industry of the member's ideal client their title says they work for ("Fractional CFO for Healthcare companies"), or
 * null. Only a title that says who it is for: a past job or a plain keyword is not a claim.
 */
export function buyersIn(title: string | null | undefined, industries: readonly string[]): string | null {
  const t = String(title ?? "");
  const said = /\b(?:for|serving|helping|to)\s+(.{2,60})$/i.exec(t)?.[1] ?? "";
  if (!said || /\b(?:ex|former|formerly)\b/i.test(t)) return null;
  return industries.find((x) => x.length > 2 && new RegExp(`(^|[^\\p{L}])${x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s*")}($|[^\\p{L}])`, "iu").test(said)) ?? null;
}

/* ---------- who goes in, and in what order ---------- */

/** Why someone shows, strongest first: 4 held a seat at one of their targets, 3 held a seat on file, 2 the same buyers, 1 their function. */
export type Tier = 1 | 2 | 3 | 4;
/** The people one email lists: those not shown before first (so the list changes month to month), then the strongest reason, then the order the invite screen has. Drawn strongest reason first. */
export function monthlyPick<P extends { tier: Tier; shown: number; name: string | null }>(people: readonly P[], n = MONTHLY_PEOPLE): P[] {
  const at = new Map(people.map((p, i) => [p, i]));
  const strong = (a: P, b: P) => b.tier - a.tier || Number(!!b.name) - Number(!!a.name) || at.get(a)! - at.get(b)!;
  return [...people].sort((a, b) => a.shown - b.shown || strong(a, b)).slice(0, n).sort(strong);
}

/* ---------- what is kept (GrowState.monthly) and the counts ---------- */

/** One member's email of one month. Kept before it goes, so it never goes twice. */
export interface MonthSent {
  /** "2027-01" */
  m: string;
  at: string;
  /** going: marked, on its way (or the process ended there: it is not sent again). sent. again: the mailer refused it, tried on another day. */
  s: "going" | "sent" | "again";
  /** Who it showed, as ids that mean something for this member alone (lib/grow.ts candId). */
  p: string[];
  /** The button was opened. */
  opened?: string;
}
/** Emails kept per member. */
export const MONTHLY_KEEP = 24;
export const monthsOf = (g: { monthly?: Record<string, MonthSent[]> } | undefined, id: string): MonthSent[] => g?.monthly?.[id] ?? [];

/** Admin's counts: emails sent, how many opened the button, the invites sent from it and who joined from those. Never who. */
export function monthlyHealth(g: { monthly?: Record<string, MonthSent[]>; invites?: { mm?: string; joined?: string; failed?: true }[] } | undefined): { sent: number; opened: number; invites: number; joined: number } {
  const all = Object.values(g?.monthly ?? {}).flat().filter((x) => x.s === "sent");
  const inv = (g?.invites ?? []).filter((x) => x.mm && !x.failed);
  return { sent: all.length, opened: all.filter((x) => x.opened).length, invites: inv.length, joined: inv.filter((x) => x.joined).length };
}
/** An invite sent this long after the button was opened still counts as from the email. */
export const MONTHLY_FROM_DAYS = 30;
/** The month a member's invite came from, when they opened the email's button lately. */
export function monthlyFrom(g: { monthly?: Record<string, MonthSent[]> } | undefined, id: string, nowMs: number): string | null {
  const x = monthsOf(g, id).filter((y) => y.s === "sent" && y.opened && nowMs - Date.parse(y.opened) < MONTHLY_FROM_DAYS * DAY).pop();
  return x?.m ?? null;
}
