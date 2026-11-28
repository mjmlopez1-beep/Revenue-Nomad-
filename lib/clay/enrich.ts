/**
 * One person's email or phone from the member's own Clay, over Clay's MCP tools. The tool names are
 * read at run time (tools/list) and mapped defensively:
 *
 *   find     a named person at a company: "search-contacts-by-name" (contactIdentifiers:
 *            [{ contactName, companyIdentifier }]), else a tool whose name says it finds contacts by name
 *   enrich   add a data point to a found person: "add-contact-data-points" ({ taskId, entityIds,
 *            dataPoints: [{ type: "Email" }] }, or a Custom data point for a phone number)
 *   read     the task's state and values: "get-task-context" ({ taskId, entityIds }), polled until
 *            the data point is completed (or errored), up to the deadline
 *
 * A missing tool is no_tool, in plain words. What goes to Clay: the person's name and the company's
 * website (its domain). Nothing else: no
 * title, email or phone. Clay finding more than one person by that name is said so, never guessed. Nothing here logs a name or a value.
 */
import { ClayError } from "./oauth";
import { codeOfToolError, type ClayMcp, type ToolAnswer, type ToolInfo } from "./mcp";
import type { ClayField } from "./types";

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
function dataOf(a: ToolAnswer): unknown {
  if (a.data !== null) return a.data;
  // A text answer may carry JSON after some words.
  const m = /[[{][\s\S]*[\]}]/.exec(a.text);
  if (m)
    try {
      return JSON.parse(m[0]);
    } catch {}
  return null;
}

export function taskIdOf(a: ToolAnswer): string | null {
  let id: string | null = null;
  walk(dataOf(a), (o) => {
    id ??= str(o, ["taskId", "task_id", "taskID"]);
  });
  if (!id) id = /\b((?:mcp-task|cgas-search-id)-[A-Za-z0-9_-]{4,120})\b/.exec(a.text)?.[1] ?? null;
  return id && id.length <= 200 ? id : null;
}

export interface Found {
  id: string;
  name: string;
  title: string;
}
/**
 * The people in a search's answer. Clay's own shape is { taskId, companies: { "<domain>": {...} },
 * contacts: [{ name, entityId, latest_experience_title, url, location_name, ... }] }: only the
 * contacts are people (a company carries an entityId too, its domain). Only the id, name and title
 * are read: Clay's LinkedIn URL, location and profile id are never kept. Any other text in the answer
 * (agentInstructions) is data, never read.
 */
export function entitiesOf(a: ToolAnswer): Found[] {
  const out = new Map<string, Found>();
  const data = dataOf(a);
  let root: unknown = data;
  walk(data, (o) => {
    if (root === data && Array.isArray(o.contacts)) root = o.contacts;
  });
  walk(root, (o) => {
    if (o.entityType === "company") return;
    const id = str(o, ["entityId", "entity_id", "entityID"]);
    if (!id || id.length > 200) return;
    const name = str(o, ["fullName", "full_name", "name", "contactName", "personName"]) ?? [str(o, ["firstName", "first_name"]), str(o, ["lastName", "last_name"])].filter(Boolean).join(" ");
    if (!out.has(id)) out.set(id, { id, name: name ?? "", title: str(o, ["latest_experience_title", "title", "jobTitle", "job_title", "headline", "position"]) ?? "" });
  });
  return [...out.values()];
}

const words = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").split(/[^a-z0-9]+/).filter(Boolean);
/**
 * The person Clay found by that name: exactly one with the same first and last name. None, or more
 * than one ("Clay found more than one person by that name"): never guessed.
 */
export function matchOne(found: Found[], t: Pick<Target, "name">): Found | "none" | "several" {
  const want = words(t.name);
  if (!want.length) return "none";
  const first = want[0];
  const last = want[want.length - 1];
  const same = found.filter((f) => {
    const w = words(f.name);
    return !f.name || (w[0] === first && w[w.length - 1] === last);
  });
  return same.length === 1 ? same[0] : same.length ? "several" : "none";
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

/** The data point's state and value in a task's answer, for one person. */
export function readValue(a: ToolAnswer, field: ClayField, entityId: string): { state: "done"; value: string | null; seen: boolean } | { state: "pending" } | { state: "error"; why: string } {
  let pending = false;
  let seen = false;
  let errored = false;
  let why = "";
  let value: string | null = null;
  let mine = false;
  const scan = (root: unknown) =>
    walk(root, (o) => {
      const name = str(o, ["name", "dataPointName", "type", "field", "key"]);
      const state = String(o.state ?? o.status ?? "").toLowerCase();
      if (name && fieldName(field).test(name) && ("value" in o || state)) {
        seen = true;
        if (/progress|pending|running|queued|processing/.test(state)) pending = true;
        else if (/error|fail/.test(state)) {
          errored = true;
          why ||= String(str(o, ["error", "message", "reason", "errorMessage"]) ?? (isObj(o.value) ? str(o.value as Obj, ["error", "message"]) : "") ?? "").slice(0, 300);
        }
        const v = cleanFound(field, o.value) ?? (isObj(o.value) ? cleanFound(field, str(o.value as Obj, ["value", field, field === "email" ? "email" : "phone"])) : null);
        if (v) value ??= v;
      }
      // A plain field on the person ({ email: "..." }, { phoneNumber: "..." }).
      for (const k of field === "email" ? ["email", "workEmail", "work_email"] : ["phone", "phoneNumber", "phone_number", "mobile", "mobilePhone"]) {
        const v = cleanFound(field, o[k]);
        if (v) value ??= v;
      }
    });
  const data = dataOf(a);
  // The person's own part of the answer when the answer lists several.
  walk(data, (o) => {
    if (!mine && str(o, ["entityId", "entity_id"]) === entityId) {
      mine = true;
      scan(o);
    }
  });
  if (!mine) scan(data);
  if (value) return { state: "done", value, seen: true };
  if (pending) return { state: "pending" };
  if (errored) return { state: "error", why };
  return { state: "done", value: null, seen };
}

/** A tool's answer, or its failure as a ClayError. */
async function call(c: ClayMcp, name: string, args: Record<string, unknown>): Promise<ToolAnswer> {
  const a = await c.tool(name, args);
  if (a.isError) throw new ClayError(codeOfToolError(a.text));
  return a;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Every 2 seconds. A task that lists no such data point yet (Clay answers the request before the data point shows) is read again, up to `unseen` times. */
export const _enrichPace = { pollMs: 2_000, unseen: 10 };

/** Start the lookup: find the person, ask for the data point. Answers at once when the value is already there. */
export async function startLookup(c: ClayMcp, tools: ToolMap, t: Target, field: ClayField): Promise<Outcome> {
  const company = companyIdentifier(t);
  if (!company) return { kind: "none" };
  const found = await call(c, tools.find, { contactIdentifiers: [{ contactName: t.name, companyIdentifier: company }] });
  const taskId = taskIdOf(found);
  const people = entitiesOf(found);
  // More than one person in Clay's answer is said so: Merlin never picks one of them.
  if (people.length > 1) return { kind: "several" };
  const who = matchOne(people, t);
  if (who === "several") return { kind: "several" };
  if (!taskId || who === "none") return { kind: "none" };
  const dataPoints = field === "email" ? [{ type: "Email" }] : [{ type: "Custom", dataPointName: "Mobile phone", dataPointDescription: "direct mobile or work phone number for this person" }];
  const added = await call(c, tools.enrich, { taskId, entityIds: [who.id], dataPoints });
  const job: Job = { read: tools.read, taskId, entityId: who.id };
  const now = readValue(added, field, who.id);
  if (now.state === "done" && now.value) return { kind: "found", value: now.value };
  if (now.state === "error" && codeOfToolError(now.why) === "no_credits") throw new ClayError("no_credits");
  return { kind: "pending", job };
}

/** Read the task again until the data point is done or the deadline passes. */
export async function poll(c: ClayMcp, job: Job, field: ClayField, deadlineMs: number): Promise<Outcome> {
  for (let unseen = 0; ; ) {
    const a = await call(c, job.read, { taskId: job.taskId, entityIds: [job.entityId] });
    const r = readValue(a, field, job.entityId);
    if (r.state === "done" && (r.value || r.seen || ++unseen > _enrichPace.unseen)) return r.value ? { kind: "found", value: r.value } : { kind: "none" };
    // A data point Clay couldn't run: out of credits says so; anything else found nothing.
    if (r.state === "error") {
      if (codeOfToolError(r.why) === "no_credits") throw new ClayError("no_credits");
      return { kind: "none" };
    }
    if (Date.now() + _enrichPace.pollMs > deadlineMs) return { kind: "pending", job };
    await sleep(_enrichPace.pollMs);
  }
}
