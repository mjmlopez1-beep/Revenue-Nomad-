"use client";

/** The Revenue Nomad link's review (RnLink.tsx), in the app's sheet. Loaded when it opens. */
import { useState, type ReactNode } from "react";
import { Sheet } from "../ui";
import { companyInitials } from "@/lib/initials";
import {
  RN_WORDS,
  monthsWords,
  seatSeen,
  skippedLine,
  type RnLinkWire,
  type RowKey,
} from "@/lib/rnlink/model";
import { call } from "./RnLink";

type Wire = RnLinkWire;
/** The review: a box on each row, on by default unless ambiguous. Add to Merlin sends only the keys of the rows left on. */
export default function RnReview({
  wire,
  hide,
  beforeClaim,
  onClose,
  onDone,
}: {
  wire: Wire;
  /** "Hide my name on my seats", above the button: set-up's and Settings'. */
  hide?: ReactNode;
  /** Saved before a seat is added. False: it did not save, and nothing is added. */
  beforeClaim?: () => Promise<boolean>;
  onClose: () => void;
  onDone: (w: Wire, message: string) => void | Promise<void>;
}) {
  const r = wire.review!;
  const [seats, setSeats] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(r.seats.map((s) => [s.key, s.on && !s.dupe])),
  );
  const [facts, setFacts] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(r.facts.map((f) => [f.key, f.on])),
  );
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const seatsOn = r.seats.some((s) => !s.dupe && seats[s.key]);
  const skipped = skippedLine(r.skipped);
  const add = async () => {
    setBusy(true);
    setErr(null);
    if (seatsOn && beforeClaim && !(await beforeClaim())) {
      setBusy(false);
      return setErr("That didn't save. Try again.");
    }
    const j = await call({
      op: "add",
      seats: Object.keys(seats).filter((k) => seats[k]),
      facts: Object.keys(facts).filter((k) => facts[k]) as RowKey[],
      seen: r.seats.map(seatSeen),
    });
    setBusy(false);
    if (!j?.rnlink || j.error)
      return setErr(j?.error ?? "That didn't go through. Try again.");
    await onDone(j.rnlink, j.message ?? "");
  };
  return (
    <Sheet
      title={RN_WORDS.sheet}
      onClose={onClose}
      dialog
      className="rnl-sheet"
      footer={
        <div className="ui3 u3 rnl-foot">
          {seatsOn ? hide : null}
          {err ? (
            <p className="rnl-err" role="alert">
              {err}
            </p>
          ) : null}
          <button
            type="button"
            className="m-btn m-btn-primary rnl-save"
            onClick={() => void add()}
            disabled={busy}
            aria-busy={busy}
          >
            {busy ? RN_WORDS.saving : RN_WORDS.save}
          </button>
        </div>
      }
    >
      <div className="ui3 u3 rnl-body">
        {r.seats.length ? (
          <fieldset className="rnl-group" data-rnlink-seats>
            <legend className="rnl-legend">{RN_WORDS.seats}</legend>
            <ul className="rnl-rows">
              {r.seats.map((s) => (
                <li key={s.key}>
                  <label
                    className={`rnl-row${s.dupe ? " dupe" : ""}`}
                    data-rnlink-seat={s.key}
                  >
                    <input
                      type="checkbox"
                      checked={!!seats[s.key]}
                      disabled={s.dupe || busy}
                      onChange={(e) =>
                        setSeats((x) => ({ ...x, [s.key]: e.target.checked }))
                      }
                    />
                    <span className="rnl-tile" aria-hidden>
                      {companyInitials(s.company).slice(0, 1)}
                    </span>
                    <span className="rnl-row-t">
                      <strong>{s.company}</strong>
                      <span>
                        {s.dupe
                          ? RN_WORDS.dupe
                          : [s.role ?? s.fn, monthsWords(s)]
                              .filter(Boolean)
                              .join(" · ")}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            {skipped ? <p className="rnl-note">{skipped}</p> : null}
          </fieldset>
        ) : skipped ? (
          <p className="rnl-note">{skipped}</p>
        ) : null}
        {r.facts.length ? (
          <fieldset className="rnl-group" data-rnlink-facts>
            <legend className="rnl-legend">{RN_WORDS.about}</legend>
            <ul className="rnl-rows">
              {r.facts.map((f) => (
                <li key={f.key}>
                  <label className="rnl-row" data-rnlink-fact={f.key}>
                    <input
                      type="checkbox"
                      checked={!!facts[f.key]}
                      disabled={busy}
                      onChange={(e) =>
                        setFacts((x) => ({ ...x, [f.key]: e.target.checked }))
                      }
                    />
                    <span className="rnl-row-t">
                      <span>{f.label}</span>
                      <strong>{f.value}</strong>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
        ) : null}
      </div>
    </Sheet>
  );
}
