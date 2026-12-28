"use client";

/** Open the one next step of any company on a page (NextStepSheet.tsx), loaded when it opens. */
import { useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import onDemand from "../onDemand";
import { useRecords } from "./recordStore";

export { stepWords } from "./dealState";
export const NextStepSheet = onDemand((loading) => dynamic(() => import("./NextStepSheet").then((m) => m.NextStepSheet), { ssr: false, loading }));

/** The records of the companies on the page, and `go(id)`: open that company's next step. Draw `sheet` once. */
export function useNextStep(ids: readonly string[]) {
  const records = useRecords(ids);
  const [open, setOpen] = useState<string | null>(null);
  const sheet: ReactNode = open ? <NextStepSheet key={open} id={open} rec={records.get(open) ?? null} onClose={() => setOpen(null)} /> : null;
  return { records, go: (id: string) => setOpen(id), sheet };
}
/** Its code and every note's, before anyone taps (Home's plan). In the browser alone: a sheet's code stays out of the server's files. */
export const stepAhead = (): Promise<unknown> => (typeof window !== "undefined" ? import("./NextStepSheet").then((m) => m.notesAhead()) : Promise.resolve());
