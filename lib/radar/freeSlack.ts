/** One company a day in Slack on Free, described and never named (lib/radar/one.ts). Off unless RN_FREE_SLACK=1. */
export const freeSlackOn = (env: Record<string, string | undefined> = typeof process === "undefined" ? {} : process.env): boolean => env.RN_FREE_SLACK === "1";
