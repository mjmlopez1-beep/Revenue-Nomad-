/**
 * One action set, in one order, on every company surface (competitive audit 2026-12-06, the Linear gap): a member who
 * learns it on Crystal Ball meets the same words in the same places on Companies, Lookalikes, Act now and the
 * company page. Everything else (Watch, Hide, Not now, Find my warmest introduction) sits after these, or in the row's
 * "More" menu.
 *
 *   open      Open: a locked company opens first (its price, or free on the plan)
 *   pipeline  Add to targets, or In your targets once it is there: the company goes into the pipeline's first stage,
 *             Target, and shows under Companies' Your targets (owner 2026-12-11: "add to target ... I'm actively
 *             moving into the targeting stage of pipeline"). The one verb: never Save, Add to pipeline or target list.
 *   draft     Write a note ("Write to Ana" wherever the person is named: lib/company/record.ts)
 *   refer     Refer it (to a peer)
 *
 * Each button carries data-co-act with its key, so a check can read the order off any page. A surface leaves out an
 * action that can't apply there (a locked company has nothing to add or draft yet), never reorders them.
 */
export const CO_ACTS = ["open", "pipeline", "draft", "refer"] as const;
export type CoAct = (typeof CO_ACTS)[number];
export const CO_ACT_WORDS: Record<CoAct, string> = { open: "Open", pipeline: "Add to targets", draft: "Write a note", refer: "Refer it" };
/** The same two, as a member's screen says them. `pipe` (Me.pipeStart, RN_PIPE_START; owner, Dec 31, 2026): the pipeline by its name, on every page. */
export const addWords = (pipe?: boolean): { add: string; in: string; added: string } => (pipe ? { add: "Add to pipeline", in: "In your pipeline", added: "Added to your pipeline." } : { add: CO_ACT_WORDS.pipeline, in: IN_PIPELINE, added: "Added to your targets." });
/** The state once added, in the same place as Add to targets. */
export const IN_PIPELINE = "In your targets";
/** True when the keys read in CO_ACTS order (gaps allowed, no repeats). */
export const inActOrder = (keys: string[]) => keys.every((k, n) => CO_ACTS.indexOf(k as CoAct) >= 0 && (n === 0 || CO_ACTS.indexOf(k as CoAct) > CO_ACTS.indexOf(keys[n - 1] as CoAct)));
