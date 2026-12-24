/** The member's own names, so the one who is paid is never taken for the client: theirs, their firm's, and their own site's. */
import { isFreeMail } from "../starter/types";
import type { Member, State } from "../table";
import type { Own } from "./names";

export function ownNames(s: State, me: Pick<Member, "id" | "name" | "email">): Own {
  const p = s.profiles[me.id] as { firm?: unknown; company?: unknown } | undefined;
  const host = me.email.split("@")[1]?.toLowerCase() ?? "";
  const firms = [p?.firm, p?.company, host && !isFreeMail(host) ? host.split(".").slice(-2, -1)[0] : "", ...(s.proposals ?? []).filter((x) => x.memberId === me.id).slice(-3).map((x) => x.fields["provider.company"])];
  return { people: [me.name], firms: [...new Set(firms.map((x) => String(x ?? "").trim()).filter((x) => x.length > 2))] };
}
