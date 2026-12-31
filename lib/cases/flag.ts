/**
 * Case studies, version 1 (RN_CASES=1, or owner for the owner and the test members the owner made; off by default): built with the member's own Claude or ChatGPT or by answering seven
 * questions, both ending on the same two-page case study. Off, every page and answer is as it was before.
 *
 * On, it carries the links for each buyer of lib/pulse/flags.ts pulseCaseOn, which it needs. Nothing of the weekly pulse opens.
 *
 * On is not for everyone at once: whether one member has it is lib/table.ts casesFor (./who.ts). Ask that wherever a member is known.
 */
export const casesOn = (): boolean => !!switchSays("RN_CASES");
/** What a switch of the case studies says: on for everyone it may be for, "owner" for the owner and the test members the owner made (lib/table.ts getsOwners), or off. */
export const switchSays = (k: "RN_CASES" | "RN_CASE_PAGES" | "RN_CASE_TALK", env: Record<string, string | undefined> = typeof process !== "undefined" ? process.env : {}): "all" | "owner" | null =>
  ((v) => (/^(1|on|true)$/i.test(v) ? "all" : v === "owner" ? "owner" : null))((env[k] ?? "").trim());
/** Merlin's own form behind "Talk to <first name>" on a private link (RN_CASE_TALK: 1, or owner; off by default). Whether one member has it is lib/table.ts caseTalkFor. Off, the button opens their booking page or an email, as before. */
export const caseTalkEnv = (): "all" | "owner" | null => switchSays("RN_CASE_TALK");
