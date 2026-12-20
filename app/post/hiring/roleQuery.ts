import { encodeFilters, type Filters, type Row } from "../model";
import type { HireChip, HireSort } from "./hiringModel";

export type RolePage = { query: string; keys: string[]; more: boolean };
export type RoleReturn = {
  filterKey: string; sort: HireSort; chips: HireChip[]; key: string; limit: number;
  data?: { rows: Row[]; more: boolean };
};
export const ROLE_PAGE_SIZE = 50;
export function roleQuery(filters: Filters, all: boolean, sort: HireSort, chips: Iterable<HireChip> = []) {
  return new URLSearchParams({
    f: encodeFilters(filters), scope: all ? "all" : "mine", sort, chips: [...chips].sort().join(","),
  }).toString();
}
