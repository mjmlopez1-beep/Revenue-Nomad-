"use client";

/** Home's cards about a case study (RN_EVBANK): someone who wants to talk, and the newest reader. `lead`: Home says a message of theirs already. */
import { useCallback, useEffect, useState } from "react";
import type { EvHome } from "@/lib/evbank/store";
import { wantHead } from "@/lib/evbank/words";
import * as share from "../share/api";
import * as api from "./api";
import { Who } from "./art";
import { DealBtn, Reply, useDoes } from "./Reader";
import "./bank2.css";

export function EvHomeCards({ lead }: { lead: boolean }) {
  const [v, setV] = useState<EvHome | null>(null);
  const load = useCallback(() => void api.home().then((r) => share.failed(r) || setV(r)), []);
  useEffect(load, [load]);
  const does = useDoes(load);
  const want = v?.want && !(lead && v.want.lead) ? v.want : null;
  const r = v?.reader ?? null;
  if (!want && !r) return null;
  const put = async (id: string) => {
    setV((x) => x && { ...x, reader: null });
    await share.changeLink(id, { done: true });
    load();
  };
  return (
    <div className="evb-homes">
      {want ? (
        <section className="evb-hm lime" data-ev-home="want">
          <Who name={want.other ? null : want.name} co={want.co} s={84} />
          <div>
            <h2>{wantHead(want)}</h2>
            <p>{want.note ? `“${want.note}”` : want.role}</p>
            <div className="evb-acts">
              <Reply w={want} does={does} cls="evb-dk" />
              <DealBtn w={want} does={does} cls="evb-ln" />
            </div>
          </div>
        </section>
      ) : null}
      {r ? (
        <section className="evb-hm peach" data-ev-home="reader">
          <Who name={r.name} co={r.co} s={84} />
          <div>
            <h2>{r.head}</h2>
            <p>{r.line}</p>
            <div className="evb-acts">
              <button type="button" className="evb-go" onClick={() => (void share.changeLink(r.linkId!, { done: true }), void does.read(r))}>
                {r.btn!.t}
              </button>
              <button type="button" className="evb-ln" onClick={() => void put(r.linkId!)} data-not-now>
                Not now
              </button>
            </div>
          </div>
        </section>
      ) : null}
    </div>
  );
}
