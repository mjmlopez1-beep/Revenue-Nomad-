/**
 * What the privacy page promises about what admins see (app/privacy/Privacy.tsx, "How we use it"): Merlin counts how it is
 * used "as totals only", and never shows an admin a member's network, pipeline or notes.
 *
 * So a deal step (a company added to the pipeline, a note sent, a reply, a meeting, a proposal, a win) never shows beside a
 * member's name to an admin, and nothing says a named member has none. Totals over every member stay.
 *
 * Only wording members were told about changes this. scripts/test-admin-promise.mts fails when named steps are on while the
 * page still says totals only.
 */
export const namedStepsInForce = (_nowMs: number = Date.now()): boolean => false; // eslint-disable-line @typescript-eslint/no-unused-vars
