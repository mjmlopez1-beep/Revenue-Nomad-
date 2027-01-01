/**
 * The new Evidence Bank's switches, all off unless set. Each needs the one before it, so a half-set list never opens a
 * later part on its own:
 *
 *   RN_PULSE_CASE=1    the case study page, a link for each buyer, case studies from Revenue Nomad reviews
 *   RN_PULSE_WINS=1    the record of wins, kept per client
 *   RN_PULSE=1         the weekly pulse and the client's email
 *   RN_PULSE_AUTO=1    "Send it by itself"
 *
 * Off, every page and answer is as it was before. Read on the server; a page learns it from the answer it reads.
 */
import { casesOn } from "../cases/flag";

const on = (name: string): boolean => /^(1|on|true)$/i.test((typeof process !== "undefined" ? (process.env[name] ?? "") : "").trim());

/** RN_PULSE_CASE on its own. */
export const pulsePageOn = (): boolean => on("RN_PULSE_CASE");
/** The page, the links and their opens. For one member ask lib/table.ts pulseCaseFor. The two-page case studies (RN_CASES) stand on them, so either switch opens them. */
export const pulseCaseOn = (): boolean => pulsePageOn() || casesOn();
export const pulseWinsOn = (): boolean => on("RN_PULSE_CASE") && on("RN_PULSE_WINS");
export const pulseOn = (): boolean => pulseWinsOn() && on("RN_PULSE");
export const pulseAutoOn = (): boolean => pulseOn() && on("RN_PULSE_AUTO");
