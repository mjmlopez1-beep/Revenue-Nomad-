/**
 * A server on another day, for suites whose screens hang on the calendar: `Date` moves so that now is RN_TEST_NOW, and runs on
 * from there. Loaded before the app, in a test's own server only:
 *
 *   NODE_OPTIONS="--require <repo>/scripts/shiftClock.cjs" RN_TEST_NOW=2027-01-04T15:00:00Z next start
 *
 * Nothing in the app reads RN_TEST_NOW, and nothing loads this file but a test. shiftClock(at) is the same as a string, for a browser.
 */
const shift = (at) => {
  const Real = globalThis.Date;
  const off = at - Real.now();
  const now = () => Real.now() + off;
  globalThis.Date = new Proxy(Real, {
    construct: (t, a, n) => Reflect.construct(t, a.length ? a : [now()], n),
    apply: () => new Real(now()).toString(),
    get: (t, k, r) => (k === "now" ? now : Reflect.get(t, k, r)),
  });
};
const at = Date.parse(process.env.RN_TEST_NOW ?? "");
if (Number.isFinite(at)) shift(at);
module.exports = { shiftClock: (ms) => `(${shift})(${ms});` };
