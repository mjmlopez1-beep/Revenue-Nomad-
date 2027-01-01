/**
 * What app/Root.tsx hands set-up (app/onboard/Onboarding.tsx, the one onboarding: AutoSetup.tsx), and the member's own
 * country from their browser. Kept apart so Root reads the props' shape without loading set-up's code.
 */
import type { Act, View } from "../ui/shared";

export interface OnboardingProps {
  view: View;
  act: Act;
  /** Sign out from set-up's account menu (app/onboard/setupParts.tsx AccountMenu). */
  signOut?: () => Promise<void> | void;
  /** They came for a link (a company, a page): set-up can be put off. */
  wayOut?: boolean;
  /** `to`: the quiet link on set-up's last screen (Me.arrive.more), instead of Home. Call when the member finishes (after the profile action marks them onboarded). */
  onDone: (to?: string) => Promise<void> | void;
  /** Called first when the member finishes or puts set-up off, before the profile action reloads the view. */
  onSkip?: () => void;
  /**
   * The full view is in (default). False while only the join answer is (`view.companies` empty): the first screens work
   * without companies, and the review waits for them.
   */
  viewReady?: boolean;
  /**
   * "Looks right" sends the profile (that starts the trial): Root keeps set-up on screen, though the member reads as
   * onboarded, for step 4 (Connect Slack) until onDone.
   */
  onHold?: () => void;
}

/**
 * The member's own country, from the browser's language ("en-GB" is the United Kingdom), spelled as the company records
 * spell it. Null when the browser doesn't say. Their ideal client starts there; one tap makes it Anywhere.
 */
export function localCountry(): string | null {
  try {
    const langs = [...(navigator.languages ?? []), navigator.language];
    const tag = langs.find((l) => /-[a-z]{2}$/i.test(l ?? ""));
    const code = tag?.slice(-2).toUpperCase();
    if (!code) return null;
    const name = new Intl.DisplayNames(["en"], { type: "region" }).of(code);
    return name && name !== code ? name : null;
  } catch {
    return null;
  }
}
