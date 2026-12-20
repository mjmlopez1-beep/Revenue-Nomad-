import { Worker } from "node:worker_threads";
import path from "node:path";
import type { CompanyRec } from "./tableTypes";

type Result = CompanyRec[] | true | null;
const pending = new Map<number,(r:Result) => void>();
let seq = 0;
let worker: Worker | undefined;
let retryAfter = 0;
export const indexedHiring = () => process.env.RN_HIRING_DB === "1" && process.env.RN_HIRING_PAGED === "1";

// A busy, missing or incompatible worker must never prevent a live read.
function request(key: string, rows?: CompanyRec[], expires?: number): Promise<Result> {
  if (!indexedHiring() || pending.size >= 64 || Date.now() < retryAfter) return Promise.resolve(null);
  if (!worker) {
    try {
      const w = new Worker(path.join(process.cwd(),"scripts","hiring-read.mjs"), {
        env: {}, execArgv: [], resourceLimits: { maxOldGenerationSizeMb: 48 },
      });
      worker = w;
      w.on("message", ({ id, result }) => pending.get(id)?.(result));
      const stop = () => {
        if (worker !== w) return;
        worker = undefined;
        retryAfter = Date.now()+30000;
        for (const done of pending.values()) done(null);
      };
      w.once("error",stop);
      w.once("exit",stop);
      w.unref();
    } catch { retryAfter = Date.now()+30000; return Promise.resolve(null); }
  }
  const w = worker;
  const id = ++seq;
  return new Promise(resolve => {
    const done = (r:Result) => {
      clearTimeout(timer);
      pending.delete(id);
      if (!pending.size) w.unref();
      resolve(r);
    };
    const timer = setTimeout(() => done(null), rows ? 2000 : 200);
    pending.set(id,done);
    w.ref();
    try { w.postMessage({id,key,rows,expires}); } catch { done(null); }
  });
}

export function stageCompanies(key:string, rows:CompanyRec[], expires:number) {
  return request(key,rows,expires);
}
export async function readCompanies(key:string) {
  const result = await request(key);
  return Array.isArray(result) ? result : null;
}
