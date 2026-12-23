/**
 * A tap on Sign in before the page is ready. The words arrive in the page's first HTML, so on a slow phone the button can be
 * tapped before its code is up, and the tap was lost. This line, in that same HTML, remembers it; the landing page asks for it
 * once, when it is ready, and opens Sign in. A later tap anywhere else forgets it.
 */
declare global {
  interface Window {
    lpTap?: { signIn: boolean; ready: boolean };
  }
}

export const EARLY_TAP = `(function(){var s=window.lpTap={signIn:false,ready:false};addEventListener("click",function f(e){if(s.ready)return removeEventListener("click",f,true);s.signIn=!!(e.target&&e.target.closest&&e.target.closest("[data-sign-in]"))},true)})()`;

/** True once: Sign in was tapped before the page was ready. */
export function tappedEarly(): boolean {
  const s = window.lpTap;
  if (!s || s.ready) return false;
  s.ready = true;
  return s.signIn;
}
