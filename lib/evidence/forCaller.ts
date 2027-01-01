/** A case as the app calling now may be given it (./printed.ts withoutListing). Apart from printed.ts, which lib/table.ts loads: the listings on file read the table's own rules. */
import { isPlain } from "../mcp/apps";
import { unclearedOn } from "../scan/clearedOnFile";
import type { Seed, State } from "../table";
import { withoutListing } from "./printed";
import type { EvidenceCase } from "./types";

export const forCaller = (seed: Seed, s: State, c: EvidenceCase): EvidenceCase => (isPlain() ? withoutListing(seed, s, c, unclearedOn(seed, s)) : c);
