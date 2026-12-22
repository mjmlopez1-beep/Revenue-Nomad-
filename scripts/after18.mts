/** Imported first by a suite that runs once Privacy 1.8 is in effect (scripts/policyOn.mts POLICY_ON): the clock starts no earlier than January 20, 2027. */
const Real = Date;
export const SKEW = Math.max(0, Real.parse("2027-01-20T15:00:00Z") - Real.now());
class AfterDate extends Real {
  constructor(...a: unknown[]) {
    if (a.length) super(...(a as [string]));
    else super(Real.now() + SKEW);
  }
  static now() {
    return Real.now() + SKEW;
  }
}
globalThis.Date = AfterDate as unknown as DateConstructor;
