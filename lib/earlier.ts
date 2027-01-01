/** What "new since your last visit" counts at a company. Pure, for the browser and the server. */
import type { CompanyRec } from "./tableTypes";

/** Something changed there since (ISO). Not when all that is new is an older posting the scan found late (CompanyRec.earlier). */
export const movedSince = (c: Pick<CompanyRec, "updatedAt" | "earlier">, since: string | null | undefined): boolean => !!since && !!c.updatedAt && c.updatedAt > since && !c.earlier;
