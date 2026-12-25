/**
 * One person's work email from the member's own Clay, over Clay's MCP tools (email only: Clay's MCP has
 * no standard phone data point, and a Custom one came back with no phone and still cost credits, so a
 * phone is never asked for). The tool names are
 * read at run time (tools/list) and mapped defensively:
 *
 *   find     a named person at a company: "search-contacts-by-name" (contactIdentifiers:
 *            [{ contactName, companyIdentifier }]), else a tool whose name says it finds contacts by name
 *   enrich   add a data point to a found person: "add-contact-data-points" ({ taskId, entityIds,
 *            dataPoints: [{ type: "Email" }] })
 *   read     the task's state and values: "get-task-context" ({ taskId, entityIds }), polled until
 *            the data point is completed (or errored), up to the deadline
 *
 * Clay's contract (its tool descriptions): the search answers with a task ("mcp-task_…") and only
 * base fields; enrichment values are only in get-task-context, each { name, state: completed |
 * in-progress | error, value }, and a person is never "not found" without reading the task. So:
 * "none" only when Clay lists the name in notFoundContacts (or the task still has nobody after a
 * few reads), or the data point is completed with no value. Anything still running is polled.
 *
 * A missing tool is no_tool, in plain words. What goes to Clay: the person's name and the company's
 * website (its domain). Nothing else: no
 * title, email or phone. Clay finding more than one person by that name is said so, never guessed. Nothing here logs a name or a value.
 */
import { ClayError } from "./oauth";
import { codeOfToolError, type ClayMcp, type ToolAnswer, type ToolInfo } from "./mcp";
import type { ClayField } from "./types";
import { parseOwn } from "../ownKeys";

export interface Target {
  name: string;
  company: string;
  website: string | null;
}
export type Outcome = { kind: "found"; value: string } | { kind: "none" } | { kind: "several" } | { kind: "pending"; job: Job };
/** A lookup still running at Clay: what to read again. */
export interface Job {
  read: string;
  taskId: string;
  entityId: string;
}

export interface ToolMap {
  find: string;
  enrich: string;
  read: string;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");
/** The tools Merlin needs, by Clay's names first, then by what their names say. Null names the first one missing. */
export function pickTools(tools: ToolInfo[]): { ok: ToolMap } | { missing: "find" | "enrich" | "read" } {
  const names = tools.map((t) => t.name);
  const by = (exact: string, re: RegExp) => names.find((n) => n === exact) ?? names.find((n) => norm(n) === norm(exact)) ?? names.find((n) => re.test(n));
  const find = by("search-contacts-by-name", /(search|find|lookup).*(contact|person|people).*name/i);
  if (!find) return { missing: "find" };
  const enrich = by("add-contact-data-points", /(add|enrich).*(contact|person).*(data|point)|enrich.?contact/i);
  if (!enrich) return { missing: "enrich" };
  const read = by("get-task-context", /get.?task(.?context)?$/i);
  if (!read) return { missing: "read" };
  return { ok: { find, enrich, read } };
}

/**
 * A company's identifier for Clay: its website's domain ("stripe.com"), the only thing about the
 * company that leaves Merlin. Null when Merlin has no website for it: never the company's name (Clay
 * would have to guess) and never a LinkedIn address.
 */
export function companyIdentifier(t: Pick<Target, "website">): string | null {
  const w = String(t.website ?? "").trim();
  if (!w) return null;
  try {
    const host = new URL(/^https?:\/\//i.test(w) ? w : `https://${w}`).hostname.replace(/^www\./i, "").toLowerCase();
    return /^[a-z0-9.-]+\.[a-z]{2,}$/.test(host) && !/(^|\.)linkedin\.com$/.test(host) ? host : null;
  } catch {
    return null;
  }
}

/* ---------- reading Clay's answers, whatever their exact shape ---------- */

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => !!x && typeof x === "object" && !Array.isArray(x);
function walk(x: unknown, visit: (o: Obj) => void, depth = 0) {
  if (depth > 8) return;
  if (Array.isArray(x)) for (const v of x.slice(0, 500)) walk(v, visit, depth + 1);
  else if (isObj(x)) {
    visit(x);
    for (const v of Object.values(x)) walk(v, visit, depth + 1);
  }
}
const str = (o: Obj, keys: string[]): string | null => {
  for (const k of keys) if (typeof o[k] === "string" && (o[k] as string).trim()) return (o[k] as string).trim();
  return null;
};
/**
 * Every JSON body a tool's answer carries. Clay sends the task as JSON text (the answer this session
 * saw from search-contacts-by-name and get-task-context); an MCP answer may also carry
 * structuredContent (for a widget, say) that is not the task. Both are read: reading only
 * structuredContent when it was there lost the contacts and their enrichments.
 */
function datasOf(a: ToolAnswer): unknown[] {
  const out: unknown[] = [];
  if (a.data !== null && a.data !== undefined) out.push(a.data);
  const t = a.text.trim();
  for (const cand of [t, /[[{][\s\S]*[\]}]/.exec(t)?.[0]]) {
    if (!cand || !/^[[{]/.test(cand)) continue;
    try {
      out.push(parseOwn(cand));
      break;
    } catch {}
  }
  return out;
}

/** The task's id: Clay's are "mcp-task_…" (and legacy "cgas-search-id_…"); a hyphen is read too. */
export function taskIdOf(a: ToolAnswer): string | null {
  let id: string | null = null;
  for (const d of datasOf(a))
    walk(d, (o) => {
      id ??= str(o, ["taskId", "task_id", "taskID"]);
    });
  if (!id) id = /\b((?:mcp-task|cgas-search-id)[-_][A-Za-z0-9_-]{4,120})\b/.exec(a.text)?.[1] ?? null;
  return id && id.length <= 200 ? id : null;
}

export interface Found {
  id: string;
  name: string;
  title: string;
}
/** The answer's `contacts` list (Clay's people), or null when no part of the answer has one. */
function contactsOf(a: ToolAnswer): unknown[] | null {
  let best: unknown[] | null = null;
  for (const d of datasOf(a))
    walk(d, (o) => {
      if (Array.isArray(o.contacts) && (!best || (o.contacts as unknown[]).length > best.length)) best = o.contacts as unknown[];
    });
  return best;
}
/**
 * The people in a search's answer. Clay's own shape is { taskId, companies: { "<domain>": {...} },
 * contacts: [{ name, entityId, latest_experience_title, url, location_name, enrichments, ... }],
 * notFoundContacts: [{ contactName, companyIdentifier }] }: only the contacts are people (a company
 * carries an entityId too, its domain), and only the list's own items (never something nested in
 * one). Only the id, name and title are read: Clay's LinkedIn URL, location and profile id are never
 * kept. Any other text in the answer (agentInstructions) is data, never read. A contact without an
 * entityId keeps an empty id (it is then enriched as the task's only contact).
 */
export function entitiesOf(a: ToolAnswer): Found[] {
  const out = new Map<string, Found>();
  const list = contactsOf(a);
  const add = (o: Obj, nested: boolean) => {
    if (o.entityType === "company") return;
    const id = str(o, ["entityId", "entity_id", "entityID"]) ?? "";
    if (id.length > 200 || (nested && !id)) return;
    const name = str(o, ["fullName", "full_name", "name", "contactName", "personName"]) ?? [str(o, ["firstName", "first_name"]), str(o, ["lastName", "last_name"])].filter(Boolean).join(" ");
    const k = id || `#${out.size}`;
    if (!out.has(k)) out.set(k, { id, name: name ?? "", title: str(o, ["latest_experience_title", "title", "jobTitle", "job_title", "headline", "position"]) ?? "" });
  };
  if (list) for (const o of list.slice(0, 500)) isObj(o) && add(o, false);
  // No contacts list at all: whatever in the answer carries a person's entityId.
  else for (const d of datasOf(a)) walk(d, (o) => add(o, true));
  return [...out.values()];
}

/** Clay said in so many words that it found nobody by that name there (notFoundContacts). */
export function saidNotFound(a: ToolAnswer): boolean {
  let said = false;
  for (const d of datasOf(a))
    walk(d, (o) => {
      if (Array.isArray(o.notFoundContacts) && o.notFoundContacts.length) said = true;
    });
  return said;
}

const words = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").split(/[^a-z0-9]+/).filter(Boolean);
const HONORIFIC = /^(dr|mr|mrs|ms|mx|miss|prof|sir|dame)$/;
const SUFFIX = /^(jr|sr|ii|iii|iv|phd|md|mba|cpa|cfa|cfp|pe|esq|jd|pmp|cissp|shrm-?s?cp|cma|rn|ma|ms|msc|bsc|ba|bs)$/;
/**
 * A name as Clay searches it: the person's name alone, without what people add to it on a profile
 * (", MBA", "(she/her)", "Dr.", "| Fractional CFO"). Never anything else about them.
 */
export function cleanName(s: string): string {
  const base = s
    .replace(/\([^)]*\)|\[[^\]]*\]|"[^"]*"|“[^”]*”/g, " ")
    .split(/,|\s[|–—]\s|\s-\s|\|/)[0]
    .replace(/[^\p{L}\p{M}\s'’.-]/gu, " ");
  const toks = base.split(/\s+/).filter(Boolean);
  const key = (x: string) => x.toLowerCase().replace(/\./g, "");
  while (toks.length > 2 && HONORIFIC.test(key(toks[0]))) toks.shift();
  while (toks.length > 2 && SUFFIX.test(key(toks[toks.length - 1]))) toks.pop();
  return toks.join(" ").trim() || s.trim();
}
const nameWords = (s: string) => words(cleanName(s));
/**
 * The person Clay found by that name: exactly one with the same first and last name; else, when
 * Clay's answer is one person only, one who shares the last name (a nickname: "Bob" for "Robert") or
 * the first name and the last name's initial. Several, or none: said so, never guessed.
 */
export function matchOne(found: Found[], t: Pick<Target, "name">): Found | "none" | "several" {
  const want = nameWords(t.name);
  if (!want.length) return "none";
  const first = want[0];
  const last = want[want.length - 1];
  const same = found.filter((f) => {
    const w = nameWords(f.name);
    return !f.name || (w[0] === first && w[w.length - 1] === last);
  });
  if (same.length === 1) return same[0];
  if (same.length > 1) return "several";
  const near = found.filter((f) => {
    const w = nameWords(f.name);
    return w.length > 0 && (w[w.length - 1] === last || (w[0] === first && w.length > 1 && w[w.length - 1][0] === last[0]));
  });
  if (found.length === 1 && near.length === 1) return near[0];
  return near.length ? "several" : "none";
}

const EMAIL = /^[A-Za-z0-9._%+'-]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,24}$/;
const digits = (s: string) => s.replace(/\D/g, "").length;
export const cleanFound = (field: ClayField, v: unknown): string | null => {
  const s = String(v ?? "").trim();
  if (!s || s.length > 200) return null;
  if (field === "email") return EMAIL.test(s) ? s.toLowerCase() : null;
  return /^\+?[\d\s().-]{7,30}$/.test(s) && digits(s) >= 7 && digits(s) <= 15 ? s : null;
};
const fieldName = (field: ClayField) => (field === "email" ? /e-?mail/i : /phone|mobile|cell/i);
const PLAIN = { email: ["email", "workEmail", "work_email", "Email", "Work Email"], phone: ["phone", "phoneNumber", "phone_number", "mobile", "mobilePhone", "mobile_phone", "Mobile phone", "Phone"] } as const;

/** A data point's value: a string, or the address inside an object ({ email }, { value: { email } }, [..]). */
function valueIn(field: ClayField, v: unknown): string | null {
  // Clay's data point value is often JSON written as text: "{\"Work Email\":\"name@company.com\"}" (seen live, 2026-12-02).
  if (typeof v === "string" && /^\s*[[{]/.test(v)) {
    try {
      return valueIn(field, parseOwn(v));
    } catch {}
  }
  const direct = cleanFound(field, v);
  if (direct || v === null || typeof v !== "object") return direct;
  let got: string | null = null;
  // For a phone only keys that name one (a date is digits too); an email is its own proof.
  const keyOk = (k: string) => field === "email" || /phone|mobile|cell|number|value/i.test(k);
  walk(v, (o) => {
    for (const [k, x] of Object.entries(o)) if (!got && typeof x === "string" && keyOk(k)) got = cleanFound(field, x);
  });
  if (!got && Array.isArray(v)) for (const x of v) got ??= typeof x === "string" ? cleanFound(field, x) : null;
  return got;
}

/**
 * A data point's state, as Clay names them (get-task-context: "completed" / "in-progress" / "error";
 * its runner says SUCCESS / RUNNING). Anything not plainly finished or failed is still going: a data
 * point that is queued, not started yet, or has no state with no value is never "nothing found".
 */
function stateOf(o: Obj, hasValue: boolean): "done" | "pending" | "error" {
  const s = String(o.state ?? o.status ?? o.runnerStatus ?? "").toLowerCase().trim();
  if (/error|fail/.test(s)) return "error";
  if (/^(completed?|success(ful)?|succeeded|done|finished|ok|skipped|no.?result|not.?found|empty)$/.test(s)) return "done";
  if (!s) return hasValue ? "done" : "pending";
  return "pending";
}

/** The data point's state and value in a task's answer, for one person. */
export function readValue(a: ToolAnswer, field: ClayField, entityId: string): { state: "done"; value: string | null; seen: boolean } | { state: "pending" } | { state: "error"; why: string } {
  let pending = false;
  let done = false;
  let errored = false;
  let why = "";
  let value: string | null = null;
  const point = (o: Obj) => {
    const v = valueIn(field, o.value ?? o.result ?? o.data);
    const st = stateOf(o, v !== null);
    if (v) value ??= v;
    else if (st === "pending") pending = true;
    else if (st === "error") {
      errored = true;
      why ||= String(str(o, ["error", "message", "reason", "errorMessage"]) ?? (isObj(o.value) ? str(o.value as Obj, ["error", "message"]) : "") ?? "").slice(0, 300);
    } else done = true;
  };
  const scan = (root: unknown) =>
    walk(root, (o) => {
      // A data point: { name: "Email", state, value } (Clay's), or one keyed by its name ({ Email: { state, value } }).
      const name = str(o, ["name", "dataPointName", "dataPointType", "type", "field", "key", "label"]);
      const isPoint = "value" in o || "state" in o || "runnerStatus" in o;
      if (name && isPoint && !str(o, ["entityId", "entity_id"]) && fieldName(field).test(name)) point(o);
      for (const [k, x] of Object.entries(o)) if (fieldName(field).test(k) && isObj(x) && ("value" in x || "state" in x) && !str(x, ["name", "dataPointName"])) point(x);
      // A plain field on the person ({ email: "..." }, { phoneNumber: "..." }).
      for (const k of PLAIN[field]) {
        const v = cleanFound(field, o[k]);
        if (v) value ??= v;
      }
    });
  const datas = datasOf(a);
  // The person's own part of the answer when the answer lists several.
  let mine = false;
  if (entityId)
    for (const d of datas)
      walk(d, (o) => {
        if (!mine && str(o, ["entityId", "entity_id"]) === entityId) {
          mine = true;
          scan(o);
        }
      });
  if (!mine) for (const d of datas) scan(d);
  if (value) return { state: "done", value, seen: true };
  if (pending) return { state: "pending" };
  if (errored && !done) return { state: "error", why };
  return { state: "done", value: null, seen: done || errored };
}

/** A tool's answer, or its failure as a ClayError. */
async function call(c: ClayMcp, name: string, args: Record<string, unknown>): Promise<ToolAnswer> {
  const a = await c.tool(name, args);
  if (a.isError) throw new ClayError(codeOfToolError(a.text));
  return a;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/**
 * How Clay is read again. A search Clay answers before it is done (no contacts, and no
 * notFoundContacts either) is read with get-task-context up to `searchReads` times. A data point is
 * read every `pollMs`, more slowly after the first half minute, until it is done or the deadline.
 */
export const _enrichPace = { pollMs: 2_000, searchReads: 5 };
const waitFor = (i: number) => _enrichPace.pollMs * (i < 15 ? 1 : i < 40 ? 2.5 : 5);
const readArgs = (job: Job) => ({ taskId: job.taskId, ...(job.entityId ? { entityIds: [job.entityId] } : {}) });

/** Start the lookup: find the person, ask for the data point. Answers at once when the value is already there. */
export async function startLookup(c: ClayMcp, tools: ToolMap, t: Target, field: ClayField): Promise<Outcome> {
  // Email only: nothing goes to Clay for any other field (it would spend the member's Clay credits for nothing).
  if (field !== "email") throw new ClayError("no_tool");
  const company = companyIdentifier(t);
  if (!company) return { kind: "none" };
  const found = await call(c, tools.find, { contactIdentifiers: [{ contactName: cleanName(t.name), companyIdentifier: company }] });
  const taskId = taskIdOf(found);
  // No task in Clay's answer is not "nothing found": Clay's answer wasn't one Merlin can read.
  if (!taskId) throw new ClayError("bad_answer");
  let people = entitiesOf(found);
  // Clay: never say a person wasn't found without reading the task. Read it until the contacts show,
  // or Clay lists the name among notFoundContacts.
  for (let i = 0; !people.length && !saidNotFound(found) && i < _enrichPace.searchReads; i++) {
    if (i) await sleep(_enrichPace.pollMs);
    const ctx = await call(c, tools.read, { taskId });
    people = entitiesOf(ctx);
    if (!people.length && saidNotFound(ctx)) break;
  }
  if (!people.length) return { kind: "none" };
  const who = matchOne(people, t);
  // More than one person by that name in Clay's answer is said so: Merlin never picks one of them.
  if (who === "several" || who === "none") return { kind: who };
  // A contact without an entityId can only be enriched as the task's only contact.
  if (!who.id && people.length > 1) return { kind: "several" };
  const dataPoints = [{ type: "Email" }];
  const added = await call(c, tools.enrich, { taskId, ...(who.id ? { entityIds: [who.id] } : {}), dataPoints });
  const job: Job = { read: tools.read, taskId, entityId: who.id };
  const now = readValue(added, field, who.id);
  if (now.state === "done" && now.value) return { kind: "found", value: now.value };
  if (now.state === "error" && codeOfToolError(now.why) === "no_credits") throw new ClayError("no_credits");
  return { kind: "pending", job };
}

/**
 * Read the task again until the data point is done or the deadline passes. Done with no value is
 * "none"; still running (or not on the task yet) at the deadline is "pending": never "none".
 */
export async function poll(c: ClayMcp, job: Job, field: ClayField, deadlineMs: number): Promise<Outcome> {
  for (let i = 0; ; i++) {
    const a = await call(c, job.read, readArgs(job));
    const r = readValue(a, field, job.entityId);
    if (r.state === "done" && r.value) return { kind: "found", value: r.value };
    if (r.state === "done" && r.seen) return { kind: "none" };
    // A data point Clay couldn't run: out of credits says so; anything else found nothing.
    if (r.state === "error") {
      if (codeOfToolError(r.why) === "no_credits") throw new ClayError("no_credits");
      return { kind: "none" };
    }
    if (Date.now() + waitFor(i) > deadlineMs) return { kind: "pending", job };
    await sleep(waitFor(i));
  }
}
