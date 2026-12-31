"use client";

/** Home's cards about a case study (RN_EVBANK): someone who wants to talk, and the newest reader. `lead`: Home says a message of theirs already.
 * One lime button on the page: the one to whoever wants to talk. Home's own turns dark while it is there (bank2.css). */
import { useCallback, useEffect, useState } from "react";
import type { EvHome } from "@/lib/evbank/store";
import { wantHead } from "@/lib/evbank/words";
import * as share from "../share/api";
import * as api from "./api";
import { Who } from "./art";
import { DealBtn, Reply, useDoes } from "./Reader";
import "./bank2.css";

/** `onTop`: the companies these cards are about, once they are in. */
export function EvHomeCards({ lead, onTop }: { lead: boolean; onTop: (cos: string[]) => void }) {
  const [v, setV] = useState<EvHome | null>(null);
  const [lost, setLost] = useState(false);
  const load = useCallback(() => void api.home().then((r) => (share.failed(r) ? setLost(true) : setV(r))), []);
  useEffect(load, [load]);
  const does = useDoes(load);
  const want = v?.want && !(lead && v.want.lead) ? v.want : null;
  const r = v?.reader ?? null;
  const cos = [want?.co?.id, r?.co?.id].filter(Boolean).join(" ");
  useEffect(() => {
    if (v || lost) onTop(cos.split(" "));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cos, !!v, lost]);
  if (!want && !r) return null;
  const put = async (id: string) => {
    setV((x) => x && { ...x, reader: null });
    await share.changeLink(id, { done: true });
    load();
  };
  return (
    <div className="evb-homes">
      {want ? (
        <section className="evb-hm hill" data-ev-home="want">
          <Who name={want.other ? null : want.name} co={want.co} s={84} />
          <div>
            <h2>{wantHead(want)}</h2>
            <p>{want.note ? `“${want.note}”` : want.role}</p>
            <div className="evb-acts">
              <Reply w={want} does={does} cls="evb-go" />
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
              <button type="button" className="evb-dk" onClick={() => (void share.changeLink(r.linkId!, { done: true }), void does.read(r))}>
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
