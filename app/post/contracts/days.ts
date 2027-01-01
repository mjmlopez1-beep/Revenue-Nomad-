/**
 * How the Contracts pages say a day. What is printed on a signed paper reads as the paper has it (lib/documents/pdf.ts,
 * lib/proposals/pdf.ts: UTC), so a signed PDF and its page never disagree. Everything else is on the member's own day.
 */
import { dayAt, PAPER_ZONE } from "@/lib/localDay";

type At = string | null | undefined;
const say = (iso: string, tz?: string) => new Date(`${dayAt(iso, tz)}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
/** "Dec 29", the member's day. */
export const dayShort = (iso: At) => (iso ? say(iso) : "");
/** "Dec 29, 8:00 PM", on the member's clock. */
export const when = (iso: At) => (iso ? new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "");
/** "Dec 30", the day on the signed paper. */
export const paperShort = (iso: At) => (iso ? say(iso, PAPER_ZONE) : "");
/** "Dec 30, 4:00 AM UTC", as the signed paper's audit page has it. */
export const paperWhen = (iso: At) => (iso ? `${new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: PAPER_ZONE })} UTC` : "");
/** A row's day: a completed one says the day it was signed, as on the paper. */
export const rowDay = (r: { status: string; at: string }) => (r.status === "completed" ? paperShort(r.at) : dayShort(r.at));
