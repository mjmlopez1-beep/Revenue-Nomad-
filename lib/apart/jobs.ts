/** What the file process does (child.ts), by name. Everything here is pure: no state, no settings, no network. */
import { firstRead, secondRead } from "../moneySow/open";
import { readClients } from "../moneySow/sent";
import { readDoc } from "../proposals/reader";
import { readingOf } from "../proposals/p3/secondAsk";
import { applySecond } from "../proposals/reader/second";
import { templateOf } from "../proposals/reader/template";

export const JOBS = { firstRead, secondRead, readClients, readDoc, templateOf, applySecond, readingOf };
export type Jobs = typeof JOBS;
