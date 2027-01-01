/** The message a member sends to whoever looks after their website: the two records of their Proof page's address, and what to do. Pure. */
import type { HostView } from "./domains";

export function webNote(h: Pick<HostView, "name" | "records">): string {
  const site = h.name.split(".").slice(1).join(".");
  return [
    "Hi,",
    `Please add these two DNS records to ${site}. They put my case studies at ${h.name}.`,
    ...h.records.map((r) => `${r.type} record\nName: ${r.name}\nValue: ${r.value}`),
    "Please leave every other record as it is. Tell me when both are added.",
    "Thank you",
  ].join("\n\n");
}
