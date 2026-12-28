/** What the file process does (child.ts), by name. Everything here is pure: no state, no settings, no network. */
import { firstRead, secondRead } from "../moneySow/open";
import { readClients } from "../moneySow/sent";
import { readDoc } from "../proposals/reader";
import { templateOf } from "../proposals/reader/template";

export const JOBS = { firstRead, secondRead, readClients, readDoc, templateOf };
export type Jobs = typeof JOBS;
