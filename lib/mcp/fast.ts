/**
 * The connector and the server's one thread (Dec 24, 2026: an assistant paging through search_companies stopped everyone
 * else for about a second, again and again). Its read tools work in steps and give the thread back between them.
 *
 * RN_CONN_FAST=off: as they were before that, the answers are the same. Read at each call, so it needs no new build.
 */
export const connFast = (): boolean => process.env.RN_CONN_FAST !== "off";
