import { runSliced } from "../radar/steps";
import { runSync, type Steps } from "../stepping";

/**
 * The connector and the server's one thread (Dec 24, 2026: an assistant paging through search_companies stopped everyone
 * else for about a second, again and again). Its read tools work in steps and give the thread back between them.
 *
 * RN_CONN_FAST=off: as they were before that, the answers are the same. Read at each call, so it needs no new build.
 */
export const connFast = (): boolean => process.env.RN_CONN_FAST !== "off";

/** One of the connector's own passes over the table: in steps, or in one go with the switch off. `name`: for the log (a fixed name). */
export const inSteps = async <T>(g: Steps<T>, name: string): Promise<T> => (connFast() ? runSliced(g, name) : runSync(g));
