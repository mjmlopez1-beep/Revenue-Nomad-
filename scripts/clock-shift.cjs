/**
 * EXPERIMENT, never merged. Loaded before a program (NODE_OPTIONS=--require=.../clock-shift.cjs, CLOCK_OFF=<ms>): its clock runs that
 * many milliseconds off, and so does the clock of every program and every browser page it starts. Timers are not touched.
 */
const OFF = Number(process.env.CLOCK_OFF || 0);
if (OFF && !globalThis.__clockOff) {
  globalThis.__clockOff = OFF;
  const shift = (off) => {
    if (globalThis.__clockOffPage) return;
    if (typeof window !== "undefined") Object.defineProperty(globalThis, "__clockOffPage", { value: off });
    const R = Date;
    const real = R.now;
    const now = () => real.call(R) + off;
    // On the constructor itself, so that a suite that puts a clock of its own in its place (Date.now = ...) still can.
    R.now = now;
    const P = new Proxy(R, {
      construct: (t, a, nt) => Reflect.construct(t, a.length ? a : [now()], nt === P ? R : nt),
      apply: () => new R(now()).toString(),
    });
    R.prototype.constructor = P;
    globalThis.Date = P;
  };
  shift(OFF);

  // A program started with an environment made by hand gets the two settings too.
  const cp = require("node:child_process");
  const need = `--require=${__filename}`;
  const more = (env) => ({ ...env, CLOCK_OFF: String(OFF), NODE_OPTIONS: String(env.NODE_OPTIONS ?? "").includes(need) ? env.NODE_OPTIONS : `${env.NODE_OPTIONS ?? ""} ${need}`.trim() });
  for (const k of ["spawn", "spawnSync", "fork", "exec", "execSync", "execFile", "execFileSync"]) {
    const f = cp[k];
    cp[k] = function (...a) {
      return f.apply(this, a.map((x) => (x && typeof x === "object" && !Array.isArray(x) && x.env && typeof x.env === "object" ? { ...x, env: more(x.env) } : x)));
    };
  }
  const Module = require("node:module");
  Module.syncBuiltinESMExports();

  // Each page a suite opens runs on the same clock.
  const done = new WeakSet();
  const patch = (type) => {
    if (done.has(type)) return;
    done.add(type);
    const launch = type.launch;
    type.launch = async function (...a) {
      const b = await launch.apply(this, a);
      const make = b.newContext;
      b.newContext = async function (...o) {
        const c = await make.apply(this, o);
        await c.addInitScript(shift, OFF);
        return c;
      };
      return b;
    };
  };
  const load = Module._load;
  Module._load = function (...a) {
    const x = load.apply(this, a);
    try {
      if (x && (typeof x === "object" || typeof x === "function") && x.chromium && typeof x.chromium.launch === "function") patch(x.chromium);
    } catch {}
    return x;
  };
}
