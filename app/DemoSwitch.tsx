"use client";

/**
 * The private test copy's own small switch (RN_DEMO=1, scripts/demo-gate.mjs): who you are in the made-up world, and "Start over". A tab on
 * the page's right edge, where nothing of Merlin's stands. Nothing at all shows without the cookie the copy's private link sets, so a
 * page of Merlin's is never changed by it. Only on the branch the test copy is built from.
 *
 * Each button is a plain form: the copy's own page answers, forgets what the browser kept of the last person, and opens Home.
 */
import { useEffect, useState } from "react";
import { DEMO_COOKIE, DEMO_NAMES, DEMO_WHO, isDemoWho, type DemoWho } from "@/lib/demo/who";

const INK = "#0B1D18";
const LINE = "#DFE3DF";
const row: React.CSSProperties = { display: "block", width: "100%", minHeight: 60, padding: "10px 16px", textAlign: "left", font: "inherit", fontSize: 16, lineHeight: 1.35, color: INK, background: "#fff", border: `1px solid ${LINE}`, borderRadius: 14, cursor: "pointer" };

export function DemoSwitch() {
  const [who, setWho] = useState<DemoWho | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const said = document.cookie.split(/;\s*/).find((c) => c.startsWith(`${DEMO_COOKIE}=`))?.slice(DEMO_COOKIE.length + 1);
    if (isDemoWho(said)) setWho(said);
  }, []);
  useEffect(() => {
    if (!open) return;
    const close = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    addEventListener("keydown", close);
    return () => removeEventListener("keydown", close);
  }, [open]);
  if (!who) return null;
  const initials = DEMO_NAMES[who].name.split(" ").map((w) => w[0]).join("");
  return (
    <div data-demo style={{ fontFamily: '"Plus Jakarta Sans Variable", system-ui, sans-serif' }}>
      <button
        type="button"
        aria-label={`Test copy: you are ${DEMO_NAMES[who].name}. Switch or start over`}
        onClick={() => setOpen(true)}
        style={{ position: "fixed", right: 0, top: "44%", zIndex: 2147483000, width: 28, height: 56, padding: 0, border: 0, borderRadius: "12px 0 0 12px", background: INK, color: "#C8F24B", font: "inherit", fontSize: 13, fontWeight: 700, cursor: "pointer", opacity: 0.92 }}
      >
        {initials}
      </button>
      {open && (
        <div role="dialog" aria-modal="true" aria-label="Test copy" onClick={(e) => e.target === e.currentTarget && setOpen(false)} style={{ position: "fixed", inset: 0, zIndex: 2147483001, display: "flex", alignItems: "flex-end", justifyContent: "center", background: "rgba(11,29,24,.45)" }}>
          <div style={{ width: "100%", maxWidth: 480, maxHeight: "92dvh", overflowY: "auto", padding: "20px 16px 24px", background: "#FAF9F4", color: INK, borderRadius: "20px 20px 0 0" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 14 }}>
              <strong style={{ fontSize: 22, lineHeight: 1.2 }}>You are {DEMO_NAMES[who].name}.</strong>
              <button type="button" autoFocus onClick={() => setOpen(false)} style={{ minWidth: 44, minHeight: 44, border: 0, background: "none", font: "inherit", fontSize: 16, color: INK, cursor: "pointer" }}>
                Close
              </button>
            </div>
            <div style={{ display: "grid", gap: 8 }}>
              {DEMO_WHO.filter((w) => w !== who).map((w) => (
                <form key={w} method="post" action={`/demo/as/${w}`}>
                  <button type="submit" data-demo-as={w} style={row}>
                    <b>Be {DEMO_NAMES[w].name}</b>
                    <br />
                    {DEMO_NAMES[w].say}
                  </button>
                </form>
              ))}
              <form method="post" action="/demo/over">
                <button type="submit" data-demo-over style={{ ...row, background: INK, color: "#fff", borderColor: INK }}>
                  <b>Start over</b>
                  <br />
                  Everything goes back to how it was made.
                </button>
              </form>
            </div>
            <p style={{ margin: "14px 0 0", fontSize: 15, lineHeight: 1.45 }}>Every company and person here is made up. Email, Google, payments and anything read from the web are off.</p>
          </div>
        </div>
      )}
    </div>
  );
}
