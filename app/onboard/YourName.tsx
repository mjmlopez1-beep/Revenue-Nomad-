"use client";

/** "Your first and last name", asked where a client is added when the name they joined with is one word or not a name (lib/tableFields.ts holderNameOk). */
import { useId } from "react";

export const NAME_ASK = "Add your first and last name, so Merlin can add your clients.";
export function YourName({ value, onChange, bad }: { value: string; onChange: (v: string) => void; /** What is wrong with it, said under the box. */ bad: string | null }) {
  const id = useId();
  return (
    <label className="as-field" data-your-name>
      <span>Your first and last name</span>
      <input type="text" className="as-input" autoComplete="name" maxLength={60} placeholder="Like Vera Tran" value={value} aria-invalid={!!bad} aria-describedby={id} onChange={(e) => onChange(e.target.value)} />
      <span id={id} className={`m-small${bad ? " as-bad" : ""}`} role={bad ? "alert" : undefined}>
        {bad ?? ""}
      </span>
    </label>
  );
}
