/**
 * Why now, in a list's row: the company record's own sentence and its signal's age (lib/company/record.ts reasonOf), worked
 * out from what the row already has, so it is there at once and says what Home and the company page say. Null with no signal
 * and no open role on file.
 */
import { reasonOf, type CompanyRecord } from "@/lib/company/record";
import { buildMove } from "@/lib/moves";
import type { RadarRow } from "@/lib/radar/types";
import type { Me } from "@/lib/tableTypes";
import type { CoInfo } from "../model";

export function reasonFor(i: CoInfo, row: RadarRow | null, me: Me, today: string, name: string | null = i.c.hidden ? row?.name ?? i.c.shownName ?? null : i.c.name): CompanyRecord["reason"] {
  const move = buildMove(i.c, row ?? { id: i.c.id, kinds: [], lines: [] }, undefined, me, true);
  return reasonOf({ name, rec: i.c, row, me, today }, move.open ?? null);
}
