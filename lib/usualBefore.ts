/** Who usually gets hired before each function. Here, apart from set-up's pages (app/onboard/firstView.ts), so the server's start can read it. No I/O. */
import { BEFORE_MAX } from "./tableTypes";

/**
 * The fractionals usually hired before each function, for when our data says too little: the
 * owner's examples (Sales, Marketing, Finance, RevOps) and the same reasoning for the rest.
 */
export const BEFORE_DEFAULTS: Record<string, string[]> = {
  Sales: ["Marketing", "RevOps", "Finance"],
  Marketing: ["Sales", "RevOps", "Product Marketing"],
  Finance: ["Sales", "Operations", "People"],
  RevOps: ["Sales", "Marketing", "Customer Success"],
  "Customer Success": ["Sales", "RevOps", "Marketing"],
  Partnerships: ["Sales", "Marketing", "Growth"],
  Growth: ["Marketing", "Sales", "Product Marketing"],
  "Product Marketing": ["Marketing", "Product", "Sales"],
  Enablement: ["Sales", "RevOps", "Customer Success"],
  "AI GTM": ["Marketing", "Sales", "RevOps"],
  Technology: ["Product", "Finance", "Operations"],
  Operations: ["Finance", "People", "Sales"],
  People: ["Finance", "Operations", "Sales"],
  Product: ["Technology", "Marketing", "Product Marketing"],
  Legal: ["Finance", "Operations", "People"],
};
/** A catch-all function (Executive, Other) or none: the fractionals hired most. */
export const FALLBACK = ["Sales", "Marketing", "Finance"];
/** The usual order for a function, before any data: up to BEFORE_MAX, never the function itself. */
export const usualBefore = (fn: string | null): string[] => ((fn && BEFORE_DEFAULTS[fn]) || FALLBACK).filter((f) => f !== fn).slice(0, BEFORE_MAX);
