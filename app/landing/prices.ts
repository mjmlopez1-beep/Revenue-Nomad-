/**
 * What the landing page says is free and what costs a credit (the matrix under "How it works"),
 * read from the field definitions so the page can't drift from what the table does, with each
 * locked chip named by what one credit opens. Pure, so scripts/test-prices.mts can check it.
 */
import * as FIELDS from "@/lib/tableFields";
import { GROUPS, type Entity } from "@/lib/tableFields";
import { COMPANY_SAY, CREDIT_RULES, CONTACT_SAY } from "@/lib/priceWords";

/**
 * lib/tableFields SEAT_SCAN_ROLE_FREE, the owner's switch: true when the role of a seat Revenue
 * Nomad found with nobody named is free to see. Read by name, so this builds whether or not the
 * switch is there, and says "1 credit" (as the table does) until it is set.
 */
export const SCAN_ROLE_FREE = (FIELDS as unknown as Record<string, unknown>)[["SEAT", "SCAN", "ROLE", "FREE"].join("_")] === true;

export interface PriceRow {
  entity: Entity;
  label: string;
  free: string[];
  /** One chip per purchase, 1 credit each unless `price` says otherwise. */
  locked: string[];
  /** What opens with the company on Free (owner decision, Dec 16, 2026): no credit of its own. */
  withCompany: string[];
  /** What Free never shows, even with the company open: rates (owner decision, Dec 16, 2026). On the trial and Pro. */
  onPro: string[];
  /** What the row's locked chips cost, where it isn't "1 credit each" ("3 credits" for a company). */
  price?: string;
  note?: string;
}

/**
 * The matrix (owner decision, Dec 16, 2026). On Free a company's unlock (COMPANY_PRICE) opens
 * everything on it: every seat fact and its people's names, titles and profile links. Those open
 * with the company (withCompany), never one at a time. A person's email and phone are the only
 * purchases of their own, 1 credit each, and only once the company is open. A seat's end month is
 * free while the seat is going. Rates never show on Free (onPro): they are on the trial and Pro.
 */
export function priceMatrix(scanRoleFree = SCAN_ROLE_FREE, peersFree = FIELDS.PEERS_FREE): PriceRow[] {
  /** What one credit opens, where it isn't the field itself. Null leaves the field out (it comes with another). */
  const PURCHASE: Partial<Record<Entity, Record<string, string | null>>> = {
    engagement: {
      // Fellow fractionals are free (PEERS_FREE): who held a seat moves to the free side.
      operator: peersFree ? null : "Who held it, with the role they held",
      role: scanRoleFree ? null : "Role of a seat with nobody named",
      end: "End month of a seat that ended",
    },
    // The landing page never names LinkedIn: a person's profile link is said as that.
    contact: { name: "Name and title", title: null, linkedin: "Profile link" },
  };
  /**
   * Fields that open with the company's name (the 2-credit unlock, "Name and website"), so they
   * are not on the free side: its website and its profile link.
   */
  const WITH_NAME: Partial<Record<Entity, string[]>> = { company: ["website", "linkedin"] };
  const rows: { entity: Entity; label: string; freeFirst?: string[]; freeLast?: string[]; lockedFirst?: string[]; price?: string; note?: string }[] = [
    {
      entity: "company",
      label: "The company",
      lockedFirst: ["Name and website"],
      price: COMPANY_SAY,
      note: `Every company's name, website and profile links are locked until you unlock it. Its logo and About show (the About without its name, web address or links). ${COMPANY_SAY} open the company with everything on it: who held each seat, end months, job postings and its people. Emails and phones are never part of it, and rates are on Pro. ${CREDIT_RULES.warm} Type a company's full name or website in search to find one you already know. The preview on this page names a few hiring companies as a sample.`,
    },
    {
      entity: "engagement",
      label: "The seat",
      freeLast: [...(peersFree ? ["Who held it, with the role they held"] : []), "End month while the seat is going", ...(scanRoleFree ? ["Role of a seat with nobody named"] : []), "Title of an open role", "Open and closed dates"],
      note: `${peersFree ? "Who held a seat and the role they held are free once you can see the company: fellow fractionals never cost a credit." : "Who held a seat and the role they held open with the company."} An open role's title is free while it is open. Its job posting and hours open with the company. Seat and posted rates are on Pro.`,
    },
    {
      entity: "contact",
      label: "A hiring contact",
      price: `${CONTACT_SAY} each`,
      note: `A person at the company, like the hiring exec: their name, title and profile link open with the company. Their email and phone are ${CONTACT_SAY} each, where one is on file, once the company is open.`,
    },
  ];
  return rows.map((row) => {
    const fields = (GROUPS.find((g) => g.entity === row.entity)?.fields ?? []).filter((f) => !f.identity && !f.system);
    const named = PURCHASE[row.entity] ?? {};
    const gated = fields.filter((f) => f.gated);
    /** A person's email and phone: the only purchases of their own (lib/tableFields.ts PAID_DETAILS). */
    const own = (f: { key: string }) => row.entity === "contact" && (FIELDS.PAID_DETAILS as readonly string[]).includes(f.key);
    const named_ = (fs: typeof gated) =>
      [...fs.filter((f) => f.key === "operator"), ...fs.filter((f) => f.key !== "operator")].map((f) => (f.key in named ? named[f.key] : f.label)).filter((x): x is string => !!x);
    return {
      entity: row.entity,
      label: row.label,
      free: [...(row.freeFirst ?? []), ...fields.filter((f) => !f.gated && !(WITH_NAME[row.entity] ?? []).includes(f.key)).map((f) => f.label), ...(row.freeLast ?? [])],
      // Who held a seat first: it is the one most members come for.
      locked: [...(row.lockedFirst ?? []), ...named_(gated.filter(own))],
      withCompany: named_(gated.filter((f) => !own(f) && f.key !== "rate")),
      onPro: named_(gated.filter((f) => f.key === "rate")),
      ...(row.price ? { price: row.price } : {}),
      note: row.note,
    };
  });
}
