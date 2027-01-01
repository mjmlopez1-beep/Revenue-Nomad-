"use client";

/**
 * "Check your inbox" signs itself in (owner audit 2026-12-03): while a join form or the sign-in dialog waits on the
 * emailed link, this asks the server every 3 seconds whether that link was opened, and signs this browser in once it
 * was (POST { signInWait: true }, app/api/table/route.ts, lib/signin.ts claimWait).
 *
 * Nothing secret passes through here. The server knows which waiting browser this is by an HttpOnly cookie it set
 * when it sent the email (rn_wait), which this code never reads. The link opened in this same browser signs it in at
 * once. Opened on another device, that device is signed in, and this one follows only after the person there taps
 * "Yes, sign it in" (approveWait): nobody's link signs in a browser they didn't approve.
 */
import { useEffect, useRef } from "react";
import { post } from "../ui/shared";

/** How often the waiting screen asks. */
export const WAIT_POLL_MS = 3000;
/** How long it keeps asking: the link's own 15 minutes (lib/signin.ts SIGNIN_TTL_MS). */
export const WAIT_FOR_MS = 15 * 60 * 1000;

/** While `active`, ask every WAIT_POLL_MS; call `onIn` once when the server says this browser is signed in. */
export function useLinkWait(active: boolean, onIn: () => void | Promise<void>) {
  const cb = useRef(onIn);
  cb.current = onIn;
  useEffect(() => {
    if (!active) return;
    let done = false;
    let busy = false;
    const until = Date.now() + WAIT_FOR_MS;
    const ask = async () => {
      if (done || busy) return;
      if (Date.now() > until) return stop();
      busy = true;
      const r = await post<{ in?: boolean }>({ signInWait: true });
      busy = false;
      if (done || r.error || !r.in) return;
      stop();
      await cb.current();
    };
    const timer = setInterval(ask, WAIT_POLL_MS);
    // Back on this tab after reading the email elsewhere: ask at once rather than at the next tick.
    const back = () => {
      if (document.visibilityState === "visible") void ask();
    };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    function stop() {
      done = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("focus", back);
    }
    return stop;
  }, [active]);
}
