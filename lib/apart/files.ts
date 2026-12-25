/**
 * What is read out of a file a member uploads, off the server's own thread (apart.ts): the reader, and every rule that reads its
 * words. A made-up file of 100 KB held all of Merlin for minutes when they ran here (2026-12-24).
 *
 *   await aside("readDoc", [name, buf], { late: () => new NotRead("..."), who: member })
 *
 * is `await readDoc(name, buf)`, with the same answer and the same NotRead, NoText and Locked, and what `late` makes when it is stopped.
 */
import path from "node:path";
import { apart } from "./apart";
import type { Jobs, Said } from "./jobs";
import { Locked, NoText, NotRead } from "../proposals/reader/doc";

/** How long one file may take. A full SOW of 60 pages takes about a second. */
export const FILE_MS = 10_000;
/** Files waiting for their turn on the whole server. */
export const FILES_WAITING_MOST = 60;

declare const __webpack_require__: unknown;
/** The built app starts the file next.config.ts built. Under tsx (the checks) there is none, and it is read as it is written. */
const code = () =>
  typeof __webpack_require__ === "function"
    ? [path.join(process.cwd(), ".next", "server", "fileprocess.js")]
    : ["--import", "tsx", path.join(process.cwd(), "lib", "apart", "child.ts")];

const files = apart<{ job: keyof Jobs; args: unknown[]; ms: number }, { got: unknown } | Said>({
  name: "files",
  start: () => ["--max-old-space-size=512", ...code()],
  ms: FILE_MS,
  waiting: FILES_WAITING_MOST,
});
export const filePid = files.pid;

type Out<J extends keyof Jobs> = Awaited<ReturnType<Jobs[J]>>;
const SAID = { Locked, NoText, NotRead };
/**
 * `late`: what to throw for a file that was stopped. `full`: for one too many waiting. Without it, `late`'s.
 * Anything else that goes wrong is thrown as an error that names the job and nothing of the file.
 */
export async function aside<J extends keyof Jobs>(job: J, args: Parameters<Jobs[J]>, no: { late: () => Error; full?: () => Error; who?: string }): Promise<Out<J>> {
  const a = await files.ask({ job, args, ms: FILE_MS }, no.who);
  if (a.why === "late") throw no.late();
  if (a.why === "full") throw (no.full ?? no.late)();
  if (a.why) throw new Error(`file process: ${job} ${a.why}`);
  const out = a.out!;
  if ("said" in out) throw new SAID[out.said](out.words);
  return out.got as Out<J>;
}
