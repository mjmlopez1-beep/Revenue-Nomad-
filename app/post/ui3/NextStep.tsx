"use client";

/** Open the one next step of any company on a page (NextStepSheet.tsx), loaded when it opens. */
import { useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { useRecords } from "./recordStore";

export { stepWords } from "./dealState";
export const NextStepSheet = dynamic(() => import("./NextStepSheet").then((m) => m.NextStepSheet), { ssr: false });

/** The records of the companies on the page, and `go(id)`: open that company's next step. Draw `sheet` once. */
export function useNextStep(ids: readonly string[]) {
  const records = useRecords(ids);
  const [open, setOpen] = useState<string | null>(null);
  const sheet: ReactNode = open ? <NextStepSheet key={open} id={open} rec={records.get(open) ?? null} onClose={() => setOpen(null)} /> : null;
  return { records, go: (id: string) => setOpen(id), sheet };
}
