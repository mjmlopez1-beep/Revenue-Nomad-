/** Who a visitor of the private test copy can be (lib/demo/world.ts makes them, scripts/demo-gate.mjs signs them in, app/DemoSwitch.tsx asks). */
export const DEMO_WHO = ["vera", "fresh", "free", "dana"] as const;
export type DemoWho = (typeof DEMO_WHO)[number];
export const isDemoWho = (v: unknown): v is DemoWho => (DEMO_WHO as readonly unknown[]).includes(v);
/** As the switch says it. */
export const DEMO_NAMES: Record<DemoWho, { name: string; say: string }> = {
  vera: { name: "Vera Tran", say: "Fractional VP Sales, on Pro" },
  fresh: { name: "Avery Kline", say: "Signed up this morning" },
  free: { name: "Noor Salem", say: "Fractional CMO, on Free" },
  dana: { name: "Dana Whitfield", say: "Fractional CFO, four clients" },
};
/** The cookie that says who, for the page to read. It opens nothing. */
export const DEMO_COOKIE = "demo_who";
