/**
 * The words and choices of a condition (Workflows v2, Advanced: If, Filter and Switch). Every field
 * a step can check, the operators that fit it, and every value it can take where the choices are
 * known (every function on Merlin, every pipeline stage), so a member picks instead of guessing.
 * A field Merlin doesn't list is still taken: "Another field" lets the member type its name (from
 * a webhook, or Read into fields).
 *
 * Pure, relative imports only: the canvas and the tests read it. The engine's own rules are in
 * graph.ts (holds1, conditionProblem).
 */
import { FUNCTIONS } from "../tableFields";
import { STAGE_WORDS, STAGES } from "../pipeline";
import { OPS, V2_LIMITS, type Condition, type Op } from "./graph";

export type FieldKind = "text" | "number" | "yesno" | "choice";
export interface CondField {
  /** The name saved inside members' workflows: it never changes. */
  name: string;
  /** What the page calls it, when that is not the saved name. */
  label?: string;
  kind: FieldKind;
  /** Every value it can take (choice), as stored and as said. */
  choices?: { value: string; label: string }[];
  /** One line under the field: where the value comes from. */
  hint: string;
}

const plain = (xs: readonly string[]) => xs.map((x) => ({ value: x, label: x }));

/** Every field a condition can check, in the order the picker lists them. */
export const COND_FIELDS: CondField[] = [
  { name: "Function", kind: "choice", choices: plain(FUNCTIONS), hint: "The function of the role, seat or new leader" },
  { name: "In my Crystal Ball", kind: "yesno", hint: "The company is in my Crystal Ball" },
  { name: "On my list", kind: "yesno", hint: "The company is on one of my saved lists" },
  { name: "I follow", kind: "yesno", hint: "I follow the company" },
  { name: "Company", kind: "text", hint: "The company's name, once it is open to me" },
  { name: "Title", kind: "text", hint: "The title, when there is one" },
  { name: "Ways in", kind: "number", label: "People I know there", hint: "How many people I know there (after Find who I know there)" },
  { name: "Google contacts there", kind: "number", hint: "How many people I know there (after Check my Google contacts)" },
  { name: "Pipeline stage", kind: "choice", choices: STAGES.map((s) => ({ value: s, label: STAGE_WORDS[s] })), hint: "Where the company is in my pipeline" },
  { name: "Proposal status", kind: "choice", choices: plain(["Unanswered", "Signed", "Declined", "Withdrawn"]), hint: "After Check the proposal" },
  { name: "Open roles", kind: "number", hint: "After Open roles there" },
  { name: "Opportunities", kind: "number", hint: "After My best opportunities" },
  { name: "Decision", kind: "text", hint: "The label Merlin: decide picked" },
];
/** The picker's last choice: a field Merlin doesn't list, typed by the member. */
export const OTHER_FIELD = "Another field";

export const fieldOf = (name: string): CondField => COND_FIELDS.find((f) => f.name === name) ?? { name, kind: "text", hint: "A field you named, from a webhook or Read into fields" };

/** The operators in words, as the picker says them. */
export const OP_WORDS: Record<Op, string> = { is: "is", isNot: "is not", contains: "contains", over: "is more than", under: "is less than", has: "has a value", hasNot: "is empty" };
/** The operators that fit a kind of field, in the picker's order. */
export function opsFor(kind: FieldKind): Op[] {
  if (kind === "yesno") return ["is"];
  if (kind === "number") return ["over", "under", "is", "isNot", "has", "hasNot"];
  if (kind === "choice") return ["is", "isNot", "has", "hasNot"];
  return ["is", "isNot", "contains", "has", "hasNot"];
}
export const needsValue = (op: Op) => op !== "has" && op !== "hasNot";

/** A new condition on a field: its first operator, and a value the member can change (Yes for a yes or no field). */
export function newCondition(name = "Function"): Condition {
  const f = fieldOf(name);
  const op = opsFor(f.kind)[0];
  return { field: f.name, op, value: f.kind === "yesno" ? "yes" : f.kind === "choice" ? (f.choices?.[0]?.value ?? "") : "" };
}
/** A condition moved to another field: the operator kept where it fits, the value reset where it no longer does. */
export function withField(c: Condition, name: string): Condition {
  const f = fieldOf(name);
  const ops = opsFor(f.kind);
  const op = ops.includes(c.op) ? c.op : ops[0];
  const value = f.kind === "yesno" ? (/^no$/i.test(c.value) ? "no" : "yes") : f.kind === "choice" ? (f.choices?.some((x) => x.value === c.value) ? c.value : (f.choices?.[0]?.value ?? "")) : fieldOf(c.field).kind === f.kind ? c.value : "";
  return { field: f.name, op, value };
}

/** "Function is Sales", "In my Crystal Ball is yes", "People I know there is more than 2". */
export function condWords(c: Condition): string {
  const f = fieldOf(c.field);
  const op = (OPS as readonly string[]).includes(c.op) ? c.op : "is";
  if (!needsValue(op)) return `${f.label ?? c.field} ${OP_WORDS[op]}`;
  const v = f.choices?.find((x) => x.value === c.value)?.label ?? c.value;
  return `${f.label ?? c.field} ${OP_WORDS[op]} ${v || "…"}`.trim();
}
/** The conditions in one line: "Function is Sales and People I know there is more than 2". */
export const condsWords = (cs: Condition[], match: "all" | "any") => cs.map(condWords).join(match === "any" ? " or " : " and ");

/** The most a step keeps, said at the moment the member reaches it. */
export const CONDITIONS_MAX = V2_LIMITS.conditions;
export const CASES_MAX = 6;
export const MAX_WORDS = { conditions: `Pick up to ${CONDITIONS_MAX} conditions.`, cases: `Pick up to ${CASES_MAX} cases. Anything else takes Other.` } as const;
