/** The member's own names, so the one who is paid is never taken for the client: theirs, their site's, and their firm's as their proposals say it. */
import { nameOfSite } from "../moneyTyped";
import { isFreeMail } from "../starter/types";
import type { Member, State } from "../table";
import type { Own } from "./names";

export function ownNames(s: State, me: Pick<Member, "id" | "name" | "email">): Own {
  const host = me.email.split("@")[1]?.toLowerCase() ?? "";
  const firms = [host && !isFreeMail(host) ? nameOfSite(host) : "", ...(s.proposals ?? []).filter((x) => x.memberId === me.id).slice(-3).map((x) => x.fields["provider.company"])];
  return { people: [me.name], firms: [...new Set(firms.map((x) => String(x ?? "").trim()).filter((x) => x.length > 2))] };
}
