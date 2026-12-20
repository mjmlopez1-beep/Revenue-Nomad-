import { isHome } from "@/app/post/place";
import { firstPage, hiringView } from "./firstPage";
import type { View } from "./tableTypes";
import { inSlot } from "./viewQueue";

// Called after request limits, authentication and all due grants. No HTTP
// state or member cache here. Only the route owns session-specific keys.
export async function readFirstScreen(
  token: string, q: URLSearchParams, asMember: boolean, retain: (view: View, hiring: boolean) => void,
) {
  const place = q.get("place") ?? "";
  const hiring = q.get("roles") === "1";
  const home = isHome(place);
  const asked = performance.now();
  let started = asked, stateReady = asked, assembled = asked;
  const read = () => firstPage(token, place, {
    hiring, visibleOnly: process.env.RN_HIRING_START !== "off", asMember,
    off: q.get("off"), since: q.get("since"), from: Number(q.get("from") ?? 0),
    stateReady: () => { stateReady = performance.now(); },
    built: v => {
      retain(hiring ? hiringView(v) : v, hiring);
      assembled = performance.now();
    },
  });
  const answer = home ? await read() : await inSlot(read, () => { started = performance.now(); }, "screen");
  return { answer, home, asked, started, stateReady, assembled };
}
