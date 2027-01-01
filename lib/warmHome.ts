/**
 * Home's first screen, worked out ahead (finish set-up to Home was 11.3 s in production). Once set-up saves the member's
 * ideal client, this runs what Home asks for on arrival (lib/today.ts todayView: Today's moves and Crystal Ball's day;
 * lib/firstWinView.ts firstWinView: the reveal and its three best) in the background, through their own per-member
 * paths, so the work they keep is ready when Finish opens Home. Nothing here is kept or changed: it only reads, early.
 *
 * One run per member at a time; answers saved while one runs ask for one more run after it (the latest answers win).
 * scripts/bench-finish-home.mts measures it.
 */
const running = new Map<string, { again: boolean }>();
/** The gap before a run, so the answer to the save goes out first. */
export const WARM_AFTER_MS = 50;

export function warmHome(token: string, memberId: string): void {
  const r = running.get(memberId);
  if (r) {
    r.again = true;
    return;
  }
  const me = { again: false };
  running.set(memberId, me);
  const run = async () => {
    try {
      const [{ todayView }, { firstWinView }] = await Promise.all([import("./today"), import("./firstWinView")]);
      await todayView(token);
      await firstWinView(token);
    } catch (e) {
      console.error("warmHome", e instanceof Error ? e.message : e);
    }
    if (me.again) {
      me.again = false;
      setTimeout(run, WARM_AFTER_MS);
    } else running.delete(memberId);
  };
  setTimeout(run, WARM_AFTER_MS);
}

/** A profile save with answers Home reads (the function or the ideal client), set-up's own: not "Finish later". */
export const warmsHome = (a: { type: string; function?: unknown; icp?: unknown; setupLater?: unknown }) => a.type === "profile" && !a.setupLater && (a.function !== undefined || a.icp !== undefined);

/** Whether a run is going for the member (for checks). */
export const warming = (memberId: string) => running.has(memberId);
