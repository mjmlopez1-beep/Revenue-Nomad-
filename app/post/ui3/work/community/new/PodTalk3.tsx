"use client";

/**
 * A pod's messages in the look of Dec 28, 2026 (RN_COMM3): the same thread, sends and private rate as pods/PodMore.tsx Talk, drawn
 * with the bubbles and the box of Messages. The draft in the box is the one Messages keeps for this pod.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { firstOrFormer } from "@/lib/formerName";
import { clientKinds } from "@/lib/partners";
import { count } from "@/lib/pods/core";
import { draftMessage } from "@/lib/messagesDraft";
import { useMessageAi } from "../../../../messages/ai";
import { Composer } from "../../../../messages/Composer";
import { linesOf, timeOf } from "../../../../messages/lines";
import type { PodPageView } from "../../../../pods/api";
import { EarlierTalk, PitchMine } from "../../../../pods/PodMore";
import type { Run } from "../../../../pods/parts";
import { useApp } from "../../../../shell/pages";
import { Av } from "../../parts";
import "../../../../messages/messages2.css";
import "./messages3.css";

export function PodTalk3({ pod, run }: { pod: PodPageView; run: Run }) {
  const { me, phone } = useApp();
  const [ai, setAi] = useMessageAi();
  const [asking, setAsking] = useState<string | null>(null);
  const [gone, setGone] = useState<string[]>([]);
  const talk = pod.talk.filter((m) => !gone.includes(m.id));
  const byId = useMemo(() => new Map(pod.talk.map((m) => [m.id, m])), [pod.talk]);
  // `who` is the pod-mate's id while the lines are made, so two pod-mates of one name never share a group.
  const lines = linesOf(talk.map((m) => ({ id: m.id, mine: m.mine, at: m.at, text: m.text, who: m.mine ? "You" : m.mate })));
  const unsend = async (id: string) => {
    setAsking(null);
    setGone((g) => [...g, id]);
    const r = await run({ op: "unsend", pod: pod.id, id });
    if (!r) setGone((g) => g.filter((x) => x !== id));
  };
  // New messages are marked read as they show. The page keeps the pod fresh (PodsPage).
  const seen = useRef("");
  const last = pod.talk[pod.talk.length - 1]?.id ?? "";
  useEffect(() => {
    if (seen.current === `${pod.id}:${last}`) return;
    seen.current = `${pod.id}:${last}`;
    void run({ op: "read", pod: pod.id });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pod.id, last]);
  // It opens on the newest message, and stays there while the member is at the end. Someone reading further up is never moved.
  const sc = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  useLayoutEffect(() => {
    if (sc.current && atEnd.current) sc.current.scrollTop = sc.current.scrollHeight;
  }, [pod.id, last]);
  const people = [...pod.members].sort((a, b) => Number(b.me) - Number(a.me));
  return (
    <div className="ms2 cx3-talk">
      <div className="ms2-cols cx3-ms">
        <section className="ms2-th" aria-label={`Messages in ${pod.name}`}>
          <div ref={sc} className="ms2-sc" tabIndex={0} role="log" aria-label={`Messages in ${pod.name}`} onScroll={(e) => void (atEnd.current = e.currentTarget.scrollHeight - e.currentTarget.scrollTop - e.currentTarget.clientHeight < 80)}>
            <div className="ms2-sc-in">
              {!talk.length && <p className="ms2-context">{pod.size > 1 ? "Write the first message to your pod." : "You can write once somebody has joined."}</p>}
              <EarlierTalk pod={pod} cls="bi-btn low" />
              {lines.map((l) =>
                l.is === "day" ? (
                  <h3 key={l.key} className="ms2-day">{l.text}</h3>
                ) : l.is === "group" ? (
                  <Group key={l.key} mine={l.mine} at={l.at} mate={l.mine ? null : pod.members.find((m) => m.id === l.who) ?? null} who={byId.get(l.first.id)?.who ?? "A former pod-mate"}>
                    {l.list.map((x) => {
                      const m = byId.get(x.id)!;
                      return (
                        <div key={m.id} className="ms2-m">
                          <div className="ms2-b" title={timeOf(m.at)}>{m.text}</div>
                          {m.pitch && <PitchMine key={`${m.pitch.id}:${m.pitch.rate?.amount ?? ""}:${m.pitch.rate?.unit ?? ""}`} pod={pod} p={m.pitch} run={run} />}
                          {m.mine && !m.pitch && !/^I started a pod proposal for /.test(m.text) &&
                            (asking === m.id ? (
                              <span className="cx3-sure">
                                Delete this message?
                                <button type="button" className="bi-btn low" onClick={() => void unsend(m.id)}>Yes</button>
                                <button type="button" className="bi-btn low" onClick={() => setAsking(null)}>No</button>
                              </span>
                            ) : (
                              <button type="button" className="bi-lk cx3-del" onClick={() => setAsking(m.id)}>
                                Delete<span className="sr-only"> {m.text.slice(0, 40)}</span>
                              </button>
                            ))}
                        </div>
                      );
                    })}
                  </Group>
                ) : null,
              )}
            </div>
          </div>
          <div className="ms2-cp">
            <Composer
              key={pod.id}
              k={`pod_${pod.id}`}
              label="Write to your pod"
              to="Your pod"
              canSend
              ai={ai}
              setAi={setAi}
              conversationId={`pod_${pod.id}`}
              template={(short) => draftMessage({ reason: "reply", to: pod.name, me: { first: firstOrFormer(me.name, me.name), name: me.name, title: me.title || null, clients: clientKinds(me.icp) }, company: null, kind: "team", mine: pod.isLeader, lead: null }, me.voice ?? null, short)}
              onSend={async (text) => {
                atEnd.current = true;
                return (await run({ op: "talk", pod: pod.id, text })) ? null : "Didn't send. Try again.";
              }}
              focus={!phone}
            />
          </div>
        </section>
        <aside className="cx3-side" aria-label="People in this pod">
          <h2>{count(pod.size, "person", "people")}</h2>
          <ul>
            {people.map((m) => (
              <li key={m.id} className="cx3-p">
                <Av name={m.name} id={m.id} pic={m.pic} s={36} />
                <span>
                  <b>{m.name}</b>
                  <small>{[m.me ? "You" : "", m.fn ? (m.me ? m.fn.toLowerCase() : m.fn) : ""].filter(Boolean).join(", ")}</small>
                </span>
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </div>
  );
}

function Group({ mine, at, mate, who, children }: { mine: boolean; at: string; mate: PodPageView["members"][number] | null; who: string; children: React.ReactNode }) {
  return (
    <div className={`ms2-grp${mine ? " me" : ""}`}>
      {!mine && (mate ? <Av name={mate.name} id={mate.id} pic={mate.pic} s={36} /> : <Av name="?" s={36} hid />)}
      <div className="ms2-grp-in">
        <p className="ms2-gh">
          {!mine && <b>{who}</b>}
          {mine && <span className="sr-only">You </span>}
          <time dateTime={at}>{timeOf(at)}</time>
        </p>
        {children}
      </div>
    </div>
  );
}
