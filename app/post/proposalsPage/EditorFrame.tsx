"use client";

/**
 * One proposal in the new look (ProposalEditor.dc.html), in three columns under the shell's header:
 *
 *   the top       the title (edited in place), the status, the company, the version and whether it
 *                 is saved; See it as the client will; More (Duplicate, Delete, Void); the one main
 *                 button (Send for signature, Countersign, or Sent to them)
 *   the outline   every section with its state (Ready, 2 blanks, Changed, 2 cases from Evidence Bank),
 *                 the picked one moves up or down or goes; Add a block with why; what good looks like
 *                 for the picked one; the linked deal
 *   the document  as the client reads it: tap a section to edit it in place; the options and add-ons
 *                 after the investment; Proof shows the Evidence Bank cases it holds, Swap case, Add a
 *                 case and Send without Proof (ProofPanel.tsx; Close only)
 *   the right     Change it (Merlin; the versions with Compare and Bring back; what was kept from the
 *                 call), Pricing (what to charge, the options and add-ons), Send (who signs, your
 *                 signature, the link's length, reminders, alerts) or, once sent, its status and activity
 *
 * The saving, the revision check and the two-tab banner, the offline retry and the leave guards are
 * the editor's own (Proposals.tsx Editor); this file only places what it hands over.
 */
import { trialEnd } from "@/lib/trialEnd";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { ProposalBlock, ProposalRec, ProposalsView } from "@/lib/proposals/types";
import { priced } from "@/lib/proposals/pricing";
import { PRICES, TRIAL_NAME } from "@/lib/billing/rules";
import { useAppMaybe } from "../shell/pages";
import { ProposalStatus } from "../ProposalParts";
import { openPlans } from "../Billing";
import { IconChevron, IconPlus, IconX } from "../../ui/shared";
import { blockState, firstName } from "./model";
import { ClientPreview } from "./ClientPreview";
import { ProofPanel } from "./ProofPanel";
import { Sheet } from "../ui";
import "./proposalsPage.css";

export type SideTab = "change" | "pricing" | "send";

export interface EditorFrameProps {
  p: ProposalRec;
  data: ProposalsView;
  readOnly: boolean;
  locked: boolean;
  signed: boolean;
  out: boolean;
  changing: boolean;
  save: "saved" | "saving" | "retrying" | "error";
  /** The blocks as they read now (with a change shown, as they would after it), the fields they fill from, the ones a change marks. */
  blocks: ProposalBlock[];
  fields: Record<string, string>;
  marked: Set<string>;
  previewing: boolean;
  editing: string | null;
  setEditing: (id: string | null) => void;
  onTitle: (v: string) => void;
  move: (from: number, to: number) => void;
  removeBlock: (id: string) => void;
  /** The section, as the editor draws it (read, or open to edit in place). */
  section: (b: ProposalBlock) => ReactNode;
  guide: (b: ProposalBlock) => ReactNode;
  /** Add a block, with why (AddBlock), and the peers' Your team offer, and Add a section. */
  addBlock: ReactNode;
  teamOffer: ReactNode;
  onAddSection: () => void;
  /** The banners above the columns: the two-tab conflict, not linked, Close, read only, signed, a change saved. */
  banners: ReactNode;
  fixLine: ReactNode;
  /** Nothing left to fix or fill: Send for signature is the main button only then (secondary before). */
  complete?: boolean;
  /**
   * What still stops it going out (QA audit FUNC-7): the Send button says it ("36 blanks left") and takes the
   * member to the first one instead of opening Send. Absent: it can be sent.
   */
  left?: { words: string; go: () => void };
  changeIt: ReactNode;
  versions: ReactNode;
  callPanel: ReactNode;
  rates: ReactNode;
  pricing: ReactNode;
  /** Send's form while it can go; its status and activity once it went. */
  sendPanel: ReactNode;
  sentPanel: ReactNode;
  tab: SideTab | null;
  onBack: () => void;
  act: (op: "void" | "duplicate" | "delete") => void;
  /** Make a new version of one out for signature (the old link stops working). */
  onChangeIt: () => void;
  /** Proof holds these Evidence Bank cases now, with their lines (ProofPanel). */
  onProof: (ids: string[], text: string) => void;
  /**
   * The one-screen Proposals (RN_PROPOSALS2): the document and the rail of what Merlin used (a
   * bottom sheet on phones) in place of the outline and the tabs; the progress line in place of the
   * fix line; Send for signature opens the one Send sheet.
   */
  v2?: { rail: ReactNode; progress: ReactNode; onSend: () => void; phone: boolean };
}

export function EditorFrame(x: EditorFrameProps) {
  const { p, data } = x;
  const c = useAppMaybe();
  const [tab, setTab] = useState<SideTab>(x.tab ?? (p.status === "client_signed" || x.out ? "send" : "change"));
  useEffect(() => {
    if (x.tab) setTab(x.tab);
  }, [x.tab]);
  const [sel, setSel] = useState<string | null>(null);
  const [client, setClient] = useState(false);
  const [more, setMore] = useState(false);
  const [railOpen, setRailOpen] = useState(false);
  const v2 = x.v2;
  const moreRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!more) return;
    const off = (e: MouseEvent) => !moreRef.current?.contains(e.target as Node) && setMore(false);
    document.addEventListener("mousedown", off);
    return () => document.removeEventListener("mousedown", off);
  }, [more]);
  const picked = x.blocks.find((b) => b.id === (x.editing ?? sel)) ?? null;
  const who = firstName(p.send?.signer.name || p.signer?.name || p.fields["client.signerName"]) || "the client";
  const Who = who === "the client" ? "The client" : who;
  const canSendNow = !x.locked && !x.signed && (!x.out || x.changing);
  const go = (id: string) => {
    setSel(id);
    document.getElementById(`sec-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const opts = p.pricing?.options ?? [];
  const adds = p.pricing?.addOns ?? [];
  const rec = opts.find((o) => o.recommended) ?? opts[0];
  const pricingCard =
    opts.length > 0 ? (
      <section className="pz-doc-price" aria-label="Options to pick from">
        <p className="pz-note">{opts.length > 1 ? `${Who} picks one option and any add-ons, sees the total, and signs that choice.` : "One price, with its total."}</p>
        <div className="pz-opts-grid" data-n={opts.length}>
          {opts.map((o, i) => (
            <div key={o.id} className="pz-opt" data-rec={(opts.length > 1 && o.id === rec?.id) || undefined}>
              <span className="pz-tag">{opts.length > 1 && o.id === rec?.id ? "Recommended" : `Option ${i + 1}`}</span>
              <strong>{o.name || "No name yet"}</strong>
              <span className="pz-opt-price">{o.price ? priced(o.price, o.billing) : "No price yet"}</span>
              {o.note && <span className="pz-note">{o.note}</span>}
              {o.included.map((t) => (
                <span key={t} className="pz-inc">
                  {t}
                </span>
              ))}
            </div>
          ))}
        </div>
        {adds.length > 0 && (
          <div className="pz-adds">
            <strong>Add-ons, if you want them</strong>
            {adds.map((a) => (
              <span key={a.id}>
                <strong>{a.name || "No name yet"}</strong>
                {a.about && <span className="pz-note"> {a.about}</span>}
                <strong className="pz-add-p">{a.price ? priced(a.price, a.billing) : "No price yet"}</strong>
              </span>
            ))}
          </div>
        )}
        {!x.readOnly && (
          <button type="button" className="btn btn-sm" onClick={() => setTab("pricing")}>
            Edit options
          </button>
        )}
      </section>
    ) : null;
  const hasInvestment = x.blocks.some((b) => b.blockId === "investment");
  const sentWords = p.status === "client_signed" ? `${Who} signed. Your turn to countersign` : x.signed ? "Signed by both" : x.out ? `Sent, waiting for ${who} to sign` : "";
  const plan = c?.me.plan;
  const planText = plan?.name === "trial" && plan.trialDaysLeft != null ? `Proposals are part of Close. Included in your ${TRIAL_NAME}: ${trialEnd(plan)?.left ?? "last day"}, then $${PRICES.closeMonth} a month.` : data.canBuild ? "Close plan · proposals, contracts and signing" : "";

  return (
    <div className="pz-ed" data-v2={v2 ? "" : undefined}>
      <div className="pz-ed-top">
        <button type="button" className="pz-back" onClick={x.onBack}>
          <IconChevron dir="left" /> {v2 ? "Proposals" : "All proposals"}
        </button>
        <div className="pz-ed-title">
          <input className="pz-title" aria-label="Proposal title" title={p.title} value={p.title} readOnly={x.readOnly} maxLength={160} onChange={(e) => x.onTitle(e.target.value.replace(/\s*\n\s*/g, " "))} />
          <span className="pz-ed-meta">
            <ProposalStatus status={p.status} />
            {p.company.id && c ? (
              <a href={`/?c=${encodeURIComponent(p.company.id)}`} onClick={(e) => (e.preventDefault(), c.openCompany(p.company.id!))}>
                {p.company.name}
              </a>
            ) : (
              <span>{p.company.name || "No company yet"}</span>
            )}
            <span>
              Version {p.version} · {x.save === "saving" ? "Saving" : x.save === "retrying" ? "Not saved, retrying" : x.save === "error" ? "Not saved" : x.previewing ? "change not saved yet" : x.readOnly ? "read only" : "Saved"}
            </span>
          </span>
        </div>
        <span className="pz-ed-acts">
          {v2?.phone && (
            <button type="button" className="btn" data-rail-open onClick={() => setRailOpen(true)}>
              What Merlin used
            </button>
          )}
          <button type="button" className="btn" onClick={() => setClient(true)}>
            See it as {who} will
          </button>
          <div className="pz-more" ref={moreRef}>
            <button type="button" className="btn" aria-expanded={more} onClick={() => setMore((m) => !m)}>
              More
            </button>
            {more && (
              <div className="pz-more-menu" role="menu">
                {!x.locked && (
                  <button type="button" role="menuitem" onClick={() => (setMore(false), x.act("duplicate"))}>
                    Duplicate
                  </button>
                )}
                {x.out && (
                  <button type="button" role="menuitem" onClick={() => (setMore(false), x.act("void"))}>
                    Void
                  </button>
                )}
                {!x.signed && (
                  <button type="button" role="menuitem" onClick={() => (setMore(false), x.act("delete"))}>
                    Delete
                  </button>
                )}
              </div>
            )}
          </div>
          {p.status === "client_signed" ? (
            <button type="button" className="btn btn-pine btn-lg" onClick={() => (v2 ? (v2.phone ? setRailOpen(true) : document.querySelector(".p2-rail")?.scrollIntoView({ behavior: "smooth" })) : setTab("send"))}>
              Countersign
            </button>
          ) : x.out && !x.changing ? (
            <button type="button" className="btn btn-lg" onClick={() => (v2 ? (v2.phone ? setRailOpen(true) : document.querySelector(".p2-rail")?.scrollIntoView({ behavior: "smooth" })) : setTab("send"))}>
              Sent to {who}
            </button>
          ) : canSendNow && x.left ? (
            <button type="button" className="btn btn-lg" data-send-blocked aria-label={`Send for signature: ${x.left.words}. Go to the first one.`} onClick={x.left.go}>
              {x.left.words} · Go to the first
            </button>
          ) : canSendNow ? (
            <button type="button" className={x.complete === false ? "btn btn-lg" : "btn btn-pine btn-lg"} data-send-open data-send-main={x.complete === false ? undefined : ""} onClick={() => (v2 ? v2.onSend() : setTab("send"))}>
              Send for signature
            </button>
          ) : null}
        </span>
      </div>
      {x.banners}
      {v2 ? v2.progress : x.fixLine}
      <div className="pz-ed-cols" data-v2={v2 ? "" : undefined}>
        {!v2 && (
        <aside className="pz-ed-left" aria-label="Sections">
          <div className="pz-ol">
            <span className="pz-ol-h">
              <strong>Sections</strong>
              <span className="pz-note">{x.readOnly ? "As it was sent" : "Pick one to move it"}</span>
            </span>
            <ol>
              {x.blocks.map((b, i) => {
                const st = blockState(b, p, x.fields, { marked: x.marked.has(b.id), editing: x.editing === b.id, close: !x.locked });
                const on = picked?.id === b.id;
                return (
                  <li key={b.id} data-on={on || undefined}>
                    <button type="button" className="pz-ol-go" aria-current={on || undefined} onClick={() => go(b.id)}>
                      <span className="pz-ol-t">
                        {i + 1}. {b.title}
                      </span>
                      <span className="pz-ol-s" data-tone={st.tone}>
                        <span className="pz-ol-dot" aria-hidden />
                        {st.text}
                      </span>
                    </button>
                    {on && !x.readOnly && !x.previewing && (
                      <span className="pz-ol-acts">
                        <button type="button" className="tp-iconbtn tp-iconbtn-sm" aria-label={`Move ${b.title} up`} disabled={i === 0} onClick={() => x.move(i, i - 1)}>
                          <IconChevron dir="up" />
                        </button>
                        <button type="button" className="tp-iconbtn tp-iconbtn-sm" aria-label={`Move ${b.title} down`} disabled={i === x.blocks.length - 1} onClick={() => x.move(i, i + 1)}>
                          <IconChevron dir="down" />
                        </button>
                        <button type="button" className="tp-iconbtn tp-iconbtn-sm" aria-label={`Remove ${b.title}`} onClick={() => (x.removeBlock(b.id), setSel(null))}>
                          <IconX size={14} />
                        </button>
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>
            {!x.readOnly && !x.previewing && x.addBlock}
          </div>
          {picked && x.guide(picked)}
          <section className="pz-deal" aria-label="Linked deal">
            <strong>Linked deal</strong>
            {p.company.id ? (
              <>
                <span className="pz-note">
                  {p.company.name} is in your pipeline{x.out ? ", at Proposal" : ""}. When {who} signs, the deal moves to Won by itself.
                </span>
                <span className="pz-deal-acts">
                  <a href={c?.hrefOf("pipeline") ?? "/?p=pipeline"} onClick={(e) => c && (e.preventDefault(), c.openPage("pipeline"))}>
                    Open the deal
                  </a>
                </span>
              </>
            ) : (
              <span className="pz-note">Not linked to a company yet, so your pipeline won&#39;t move when they sign. Pick the company above the document.</span>
            )}
          </section>
        </aside>
        )}

        <section className="pz-ed-doc" aria-label="The proposal as the client reads it">
          {x.previewing && (
            <div className="pz-banner" role="status">
              You are looking at the change. The changed sections are marked. Nothing is saved until you accept it.
            </div>
          )}
          <article className="pz-paper sg-doc">
            <span className="pz-k">Proposal</span>
            <h1 className="pz-doc-h">{p.title}</h1>
            <span className="pz-note">
              Prepared for {[p.signer?.name || p.fields["client.signerName"], p.signer?.title || p.fields["client.signerTitle"]].filter(Boolean).join(", ") || "the person who signs"}
              {p.company.name ? `, ${p.company.name}` : ""} · by {[data.me.name, data.me.title].filter(Boolean).join(", ")}
            </span>
            {x.blocks.map((b) => (
              <div key={b.id} className="pz-blk" data-on={picked?.id === b.id || undefined} onFocusCapture={() => setSel(b.id)}>
                {x.section(b)}
                {b.blockId === "proof" && !x.locked && <ProofPanel p={p} readOnly={x.readOnly || x.previewing} onPick={x.onProof} onLeaveOut={() => x.removeBlock(b.id)} />}
                {b.blockId === "investment" && pricingCard}
              </div>
            ))}
            {!hasInvestment && pricingCard}
            {x.teamOffer}
            {!x.readOnly && !x.previewing && (
              <button type="button" className="pp-addsec" onClick={x.onAddSection}>
                <IconPlus /> Add a section
              </button>
            )}
          </article>
        </section>

        {v2 ? (
          !v2.phone && (
            <aside className="pz-ed-right p2-right" aria-label="What Merlin used">
              {v2.rail}
            </aside>
          )
        ) : (
        <aside className="pz-ed-right" aria-label="Change, price and send">
          <div className="pz-tabs" role="tablist" aria-label="Proposal tools">
            {(
              [
                ["change", "Change it"],
                ["pricing", "Pricing"],
                ["send", x.signed || (x.out && !x.changing) || p.status === "client_signed" ? "Signing" : "Send"],
              ] as [SideTab, string][]
            ).map(([k, label]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
                {label}
              </button>
            ))}
          </div>
          <div className="pz-side" role="tabpanel">
            {tab === "change" && (
              <>
                {x.out && !x.changing && !x.signed && (
                  <div className="pz-banner">
                    <span>
                      It is out for signature, so it stays as it was sent. Changing it makes version {p.version + 1}, and the link {who} has stops working.
                    </span>
                    <button type="button" className="btn btn-sm" onClick={x.onChangeIt}>
                      Change it anyway
                    </button>
                  </div>
                )}
                {!(x.out && !x.changing) && x.changeIt}
                {x.versions}
                {x.callPanel}
              </>
            )}
            {tab === "pricing" && (
              <>
                {x.rates}
                {x.pricing}
              </>
            )}
            {tab === "send" && (
              <>
                {p.send && x.sentPanel}
                {canSendNow ? x.sendPanel : !p.send && <span className="pz-note">{x.locked ? "Sending for signature is on Close." : "It is signed, so there is nothing to send."}</span>}
              </>
            )}
          </div>
        </aside>
        )}
      </div>
      {v2?.phone && railOpen && (
        <Sheet title="What Merlin used" onClose={() => setRailOpen(false)} className="p2-rail-sheet">
          {v2.rail}
        </Sheet>
      )}
      {!v2 && (
      <div className="pz-ed-foot">
        <span>
          Version {p.version} · {x.blocks.length} sections{sentWords ? ` · ${sentWords}` : ""}
        </span>
        {planText && (
          <span>
            {planText}{" "}
            {plan?.name === "trial" && (
              <button type="button" className="tp-flink" onClick={() => openPlans("proposals")}>
                Upgrade
              </button>
            )}
          </span>
        )}
      </div>
      )}
      {client && <ClientPreview p={p} close={data.canSend} me={data.me} onClose={() => setClient(false)} />}
    </div>
  );
}
