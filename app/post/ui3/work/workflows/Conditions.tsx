"use client";

/**
 * Workflows, Advanced: what an If, a Filter or a Switch checks. Big rows a member reads aloud:
 * "Function is Sales". Every field is a pick from a list (every function on Merlin, every pipeline
 * stage), the operator fits the field, and the value is a pick where the choices are known. A field
 * Merlin doesn't list can still be typed (Another field). The most a step keeps is said the moment
 * the member reaches it ("Pick up to 6 conditions."), and a step that can't pick a path says why
 * in plain words (graph.ts conditionProblem): the engine refuses it at save, publish and run.
 */
import type { Condition, GNode } from "@/lib/workflows/graph";
import { CASES_MAX, COND_FIELDS, CONDITIONS_MAX, MAX_WORDS, OP_WORDS, OTHER_FIELD, condsWords, fieldOf, needsValue, newCondition, opsFor, withField, type CondField } from "@/lib/workflows/conditions";
import { WIc } from "../icons";

const listed = (name: string) => COND_FIELDS.some((f) => f.name === name);

function FieldPick({ value, label, onPick }: { value: string; label: string; onPick: (name: string) => void }) {
  const other = !!value && !listed(value);
  return (
    <>
      <label className="w-field">
        <span>{label}</span>
        <select className="w-sel" value={other ? OTHER_FIELD : value} onChange={(e) => onPick(e.target.value === OTHER_FIELD ? "" : e.target.value)}>
          {!value && <option value="">Pick what it checks</option>}
          {COND_FIELDS.map((f) => (
            <option key={f.name} value={f.name}>
              {f.label ?? f.name}
            </option>
          ))}
          <option value={OTHER_FIELD}>{OTHER_FIELD}</option>
        </select>
      </label>
      {(other || value === "") && (
        <label className="w-field">
          <span>The field&apos;s name</span>
          <input className="w-in" value={value} maxLength={60} placeholder="Like Budget, from your webhook" onChange={(e) => onPick(e.target.value)} />
        </label>
      )}
      {value && listed(value) && <p className="m-small wf3-cond-hint">{fieldOf(value).hint}</p>}
    </>
  );
}

function ValuePick({ f, value, label, onPick }: { f: CondField; value: string; label: string; onPick: (v: string) => void }) {
  if (f.kind === "yesno")
    return (
      <div className="w-field">
        <span>{label}</span>
        <span className="m-seg wf3-yesno" role="group" aria-label={label}>
          {["yes", "no"].map((v) => (
            <button key={v} type="button" aria-pressed={(value || "yes").toLowerCase() === v} onClick={() => onPick(v)}>
              {v === "yes" ? "Yes" : "No"}
            </button>
          ))}
        </span>
      </div>
    );
  if (f.kind === "choice")
    return (
      <label className="w-field">
        <span>{label}</span>
        <select className="w-sel" value={value} onChange={(e) => onPick(e.target.value)}>
          {!f.choices?.some((c) => c.value === value) && <option value={value}>{value || "Pick one"}</option>}
          {f.choices?.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
      </label>
    );
  return (
    <label className="w-field">
      <span>{label}</span>
      <input className="w-in" inputMode={f.kind === "number" ? "numeric" : undefined} value={value} maxLength={120} placeholder={f.kind === "number" ? "A number, like 2" : "Like Sales"} onChange={(e) => onPick(e.target.value)} />
    </label>
  );
}

/** If and Filter: the conditions, All or Any, each one a row. */
export function ConditionEditor({ n, set }: { n: GNode; set: (s: Record<string, unknown>) => void }) {
  const conds = (Array.isArray(n.settings.conditions) ? n.settings.conditions : []) as Condition[];
  const match = n.settings.match === "any" ? "any" : "all";
  const put = (cs: Condition[], m: "all" | "any" = match) => set({ ...n.settings, conditions: cs, match: m });
  const full = conds.length >= CONDITIONS_MAX;
  const passes = n.type === "logic.filter" ? "Fits" : "Yes";
  return (
    <div className="wf3-cond" aria-label="Conditions">
      <b className="wf3-cond-h">{n.type === "logic.filter" ? "Carry on only when" : "Take the Yes path when"}</b>
      {conds.length > 1 && (
        <div className="w-field">
          <span>Which must be true</span>
          <span className="m-seg wf3-match" role="group" aria-label="Which must be true">
            <button type="button" aria-pressed={match === "all"} onClick={() => put(conds, "all")}>
              All of these
            </button>
            <button type="button" aria-pressed={match === "any"} onClick={() => put(conds, "any")}>
              Any of these
            </button>
          </span>
        </div>
      )}
      <ol className="wf3-cond-rows">
        {conds.map((c, i) => {
          const f = fieldOf(c.field);
          const edit = (next: Condition) => put(conds.map((x, j) => (j === i ? next : x)));
          return (
            <li key={i} className="wf3-cond-row">
              {i > 0 && <span className="wf3-cond-join">{match === "any" ? "or" : "and"}</span>}
              <FieldPick value={c.field} label={`Condition ${i + 1}: what it checks`} onPick={(name) => edit(name && listed(name) ? withField(c, name) : { ...c, field: name })} />
              {c.field && (
                <label className="w-field">
                  <span>How it compares</span>
                  <select className="w-sel" value={opsFor(f.kind).includes(c.op) ? c.op : opsFor(f.kind)[0]} onChange={(e) => edit({ ...c, op: e.target.value as Condition["op"] })}>
                    {opsFor(f.kind).map((op) => (
                      <option key={op} value={op}>
                        {OP_WORDS[op]}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {c.field && needsValue(c.op) && <ValuePick f={f} value={c.value} label="The value" onPick={(v) => edit({ ...c, value: v })} />}
              <button type="button" className="m-btn m-btn-sm m-btn-ghost w-btn-danger wf3-cond-x" onClick={() => put(conds.filter((_, j) => j !== i))}>
                <WIc n="trash" /> Remove this condition
              </button>
            </li>
          );
        })}
      </ol>
      <button type="button" className="m-btn m-btn-secondary wf3-cond-add" disabled={full} aria-describedby={full ? `max-${n.id}` : undefined} onClick={() => put([...conds, newCondition()])}>
        <WIc n="plus" /> Add a condition
      </button>
      {full && (
        <p className="m-small" id={`max-${n.id}`} role="status">
          {MAX_WORDS.conditions}
        </p>
      )}
      {conds.length > 0 && conds.every((c) => c.field) && (
        <p className="wf3-cond-say">
          {passes} when {condsWords(conds, match)}. Anything else takes No.
        </p>
      )}
    </div>
  );
}

/** Switch: one field, a path for each case, Other for anything else. */
export function SwitchEditor({ n, set, onRemoveCase }: { n: GNode; set: (s: Record<string, unknown>) => void; onRemoveCase: (i: number) => void }) {
  const field = String(n.settings.field ?? "");
  const cases = (Array.isArray(n.settings.cases) ? n.settings.cases : []).map((c) => String((c as { value?: unknown })?.value ?? c ?? "")) as string[];
  const f = fieldOf(field);
  const put = (next: { field?: string; cases?: string[] }) => set({ ...n.settings, field: next.field ?? field, cases: (next.cases ?? cases).map((value) => ({ value })) });
  const full = cases.length >= CASES_MAX;
  const firstFree = () => f.choices?.find((c) => !cases.includes(c.value))?.value ?? "";
  return (
    <div className="wf3-cond" aria-label="Cases">
      <b className="wf3-cond-h">Pick a path by</b>
      <FieldPick value={field} label="What it looks at" onPick={(name) => put({ field: name, cases: name && listed(name) && fieldOf(name).kind === "choice" ? cases.filter((v) => fieldOf(name).choices?.some((c) => c.value === v)) : cases })} />
      <ol className="wf3-cond-rows">
        {cases.map((v, i) => (
          <li key={i} className="wf3-cond-row">
            <ValuePick f={f.kind === "yesno" ? { ...f, kind: "text" } : f} value={v} label={`Path ${i + 1}: when it is`} onPick={(x) => put({ cases: cases.map((y, j) => (j === i ? x : y)) })} />
            <button type="button" className="m-btn m-btn-sm m-btn-ghost w-btn-danger wf3-cond-x" onClick={() => onRemoveCase(i)}>
              <WIc n="trash" /> Remove this path
            </button>
          </li>
        ))}
      </ol>
      <button type="button" className="m-btn m-btn-secondary wf3-cond-add" disabled={full || !field} onClick={() => put({ cases: [...cases, firstFree()] })}>
        <WIc n="plus" /> Add a path
      </button>
      <p className="m-small" role="status">
        {full ? MAX_WORDS.cases : !field ? "Pick what it looks at first." : "Anything that matches no path takes Other."}
      </p>
    </div>
  );
}
