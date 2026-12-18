"use client";

/**
 * Investors you work with (lib/investors): the private equity and venture firms that know the member.
 * A company one of them buys reaches the member the same day, as a High move. Set-up's step 2 and
 * Settings, Your profile. The list is private to the member.
 *
 * The field takes a firm's name or website in any form and suggests firms on file as they type
 * (GET /api/table/lookup?firm=). A firm Merlin has never seen is added, never refused.
 */
import { useEffect, useState } from "react";
import "./investors.css";
import { type Act } from "../ui/shared";
import { HowThis } from "./HowThis";
import type { InvestorRel, InvestorView } from "@/lib/investors/types";
import { INVESTORS_LINE, INVESTORS_MAX, INVESTORS_MAX_SAY, INVESTORS_TITLE, INVESTOR_FIELD_LABEL, INVESTOR_FIELD_PLACEHOLDER, INVESTOR_RELS, INVESTOR_REL_WORDS } from "@/lib/investors/types";

interface FirmHit {
  id: string;
  name: string;
  website: string | null;
}

/** The relationship buttons: one tap picks, the chosen one is pressed. */
function RelPick({ rel, onPick, busy, label }: { rel: InvestorRel; onPick: (r: InvestorRel) => void; busy: boolean; label: string }) {
  return (
    <div className="inv-rels" role="radiogroup" aria-label={label}>
      {INVESTOR_RELS.map((r) => (
        <button key={r} type="button" role="radio" aria-checked={rel === r} className={`inv-rel${rel === r ? " inv-rel-on" : ""}`} disabled={busy} onClick={() => onPick(r)}>
          {INVESTOR_REL_WORDS[r]}
        </button>
      ))}
    </div>
  );
}

export function InvestorsCard({ investors, act }: { investors: readonly InvestorView[] | undefined; act: Act }) {
  const [list, setList] = useState<InvestorView[]>(() => [...(investors ?? [])]);
  const [typed, setTyped] = useState("");
  const [rel, setRel] = useState<InvestorRel>("know");
  const [hits, setHits] = useState<FirmHit[]>([]);
  const [busy, setBusy] = useState(false);
  const [say, setSay] = useState<{ t: string; err?: boolean } | null>(null);
  useEffect(() => {
    if (investors) setList([...investors]);
  }, [investors]);
  const q = typed.trim();
  useEffect(() => {
    if (q.length < 2) {
      setHits([]);
      return;
    }
    const t = setTimeout(() => {
      void fetch(`/api/table/lookup?firm=${encodeURIComponent(q)}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((j: { matches?: FirmHit[] } | null) => setHits(Array.isArray(j?.matches) ? j!.matches!.filter((h) => !list.some((x) => x.id === h.id)).slice(0, 5) : []))
        .catch(() => setHits([]));
    }, 200);
    return () => clearTimeout(t);
  }, [q, list]);
  const full = list.length >= INVESTORS_MAX;
  const add = async (hit?: FirmHit) => {
    if (busy || (!hit && !q)) return;
    setBusy(true);
    setSay(null);
    const looksLikeSite = !hit && /\.[a-z]{2,}(?:\/|$)/i.test(q) && !/\s/.test(q);
    const r = await act(hit ? { type: "investor", op: "add", firmId: hit.id, rel } : { type: "investor", op: "add", ...(looksLikeSite ? { website: q } : { name: q }), rel }, { quiet: true, silentError: true });
    setBusy(false);
    setSay({ t: r.message, err: !r.ok });
    if (!r.ok) return;
    const id = r.id ?? hit?.id;
    if (id && !list.some((x) => x.id === id)) setList((l) => [...l, { id, name: hit?.name ?? q, website: hit?.website ?? null, rel, companies: 0 }]);
    else if (id) setList((l) => l.map((x) => (x.id === id ? { ...x, rel } : x)));
    setTyped("");
    setHits([]);
  };
  const change = async (f: InvestorView, r: InvestorRel) => {
    if (r === f.rel) return;
    setBusy(true);
    const res = await act({ type: "investor", op: "rel", firmId: f.id, rel: r }, { quiet: true, silentError: true });
    setBusy(false);
    if (res.ok) setList((l) => l.map((x) => (x.id === f.id ? { ...x, rel: r } : x)));
    else setSay({ t: res.message, err: true });
  };
  const remove = async (f: InvestorView) => {
    setBusy(true);
    const res = await act({ type: "investor", op: "remove", firmId: f.id }, { quiet: true, silentError: true });
    setBusy(false);
    setSay({ t: res.message, err: !res.ok });
    if (res.ok) setList((l) => l.filter((x) => x.id !== f.id));
  };
  return (
    <section className="inv-card" aria-label={INVESTORS_TITLE}>
      <span className="inv-tab">Investors</span>
      <h3 className="inv-head">{INVESTORS_TITLE}</h3>
      <p className="inv-line">{INVESTORS_LINE}</p>
      {list.length ? (
        <ul className="inv-list">
          {list.map((f) => (
            <li key={f.id} className="inv-firm">
              <span className="inv-firm-name">{f.name}</span>
              <RelPick rel={f.rel} busy={busy} label={`How you know ${f.name}`} onPick={(r) => void change(f, r)} />
              <button type="button" className="btn inv-remove" disabled={busy} aria-label={`Remove ${f.name}`} onClick={() => void remove(f)}>
                Remove firm
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {full ? (
        <p className="inv-note" role="status">
          {INVESTORS_MAX_SAY}
        </p>
      ) : (
        <div className="inv-add">
          <label className="inv-field">
            <span className="inv-field-l">{INVESTOR_FIELD_LABEL}</span>
            <input
              className="input"
              value={typed}
              maxLength={120}
              autoComplete="off"
              placeholder={INVESTOR_FIELD_PLACEHOLDER}
              onChange={(e) => setTyped(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void add();
                }
              }}
            />
          </label>
          {hits.length ? (
            <ul className="inv-hits" aria-label="Firms on Merlin">
              {hits.map((h) => (
                <li key={h.id}>
                  <button type="button" className="inv-hit" disabled={busy} onClick={() => void add(h)}>
                    <strong>{h.name}</strong>
                    {h.website ? <span>{h.website}</span> : null}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          <RelPick rel={rel} busy={busy} label="How you know this firm" onPick={setRel} />
          <button type="button" className="btn btn-pine inv-go" disabled={busy || !q} aria-busy={busy} onClick={() => void add()}>
            Add the firm
          </button>
        </div>
      )}
      {say ? (
        <p className={`inv-say${say.err ? " inv-say-err" : ""}`} role={say.err ? "alert" : "status"}>
          {say.t}
        </p>
      ) : null}
      <HowThis>
        <p>Merlin reads each firm&apos;s portfolio page every day. A company the firm adds shows up as a High move that same day, with the firm named as your way in.</p>
        <p>Only you see this list. Firms Merlin has not seen yet are added for you.</p>
      </HowThis>
    </section>
  );
}
