/**
 * Case studies, version 1 (RN_CASES=1, off by default): built with the member's own Claude or ChatGPT or by answering seven
 * questions, both ending on the same two-page case study. Off, every page and answer is as it was before.
 *
 * On, it carries the links for each buyer of lib/pulse/flags.ts pulseCaseOn, which it needs. Nothing of the weekly pulse opens.
 *
 * On is not for everyone at once: whether one member has it is lib/table.ts casesFor (./who.ts). Ask that wherever a member is known.
 */
export const casesOn = (): boolean => /^(1|on|true)$/i.test((typeof process !== "undefined" ? (process.env.RN_CASES ?? "") : "").trim());
