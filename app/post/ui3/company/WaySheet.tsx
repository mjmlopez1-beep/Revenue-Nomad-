"use client";

/**
 * The note for a company's way in (lib/company/record.ts): Merlin's own sheets, the same note Home and Warm Paths open for
 * that person. A route's note, or one written from the company's own record. Nothing goes out without the member's tap.
 */
import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import type { DayWay } from "@/lib/dayTypes";
import type { RouteView } from "@/lib/paths/types";
import { buildMove } from "@/lib/moves";
import type { CoInfo } from "../../model";
import { useApp } from "../../shell/pages";
import { useToast } from "../../../ui/shared";
import { markAsSent } from "../../pipelineStore";
import { useKnown } from "../../network/usePaths";
import { relOfWarmth } from "../model";
import { DraftSheet, PersonDraftSheet, personNote, useResolved } from "../PersonCard";

const AskSheet = dynamic(() => import("../Warm").then((m) => m.AskSheet), { ssr: false });
const firstOf = (n: string) => n.trim().split(/\s+/)[0] || n;

/** The note the way in names, or `onNone` when there is nobody to write one to. */
export function WaySheet({ i, way, routes, routeId, onClose, onNone }: { i: CoInfo; way: DayWay; routes: readonly RouteView[]; /** A route other than the record's own (a row's Ask). */ routeId?: string | null; onClose: () => void; onNone: () => void }) {
  const id = routeId ?? way.route;
  const route = id ? routes.find((r) => r.id === id) ?? null : null;
  if (route) return <RouteSheet i={i} route={route} onClose={onClose} />;
  if (way.record) return <RecordSheet i={i} way={way} onClose={onClose} onNone={onNone} />;
  return <None onNone={onNone} />;
}
function None({ onNone }: { onNone: () => void }) {
  useEffect(() => {
    onNone();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}

/** Written from the company's own record: to who decides, or to a fractional who held a seat there. */
function RecordSheet({ i, way, onClose, onNone }: { i: CoInfo; way: DayWay; onClose: () => void; onNone: () => void }) {
  const c = useApp();
  const draft = useMemo(() => {
    const row = { id: i.c.id, kinds: [], lines: [] };
    return i.c.hidden ? null : { m: buildMove(i.c, row, undefined, c.me, true), row };
  }, [i, c.me]);
  const w = draft?.m.way;
  const to = w && (w.kind === "holder" || w.kind === "buyer") && w.name ? { name: w.name, role: w.kind === "holder" ? w.role : w.title } : null;
  if (!draft || !to || !way.button.endsWith(firstOf(to.name))) return <None onNone={onNone} />;
  return <DraftSheet draft={draft} to={to} hideWarmth onClose={onClose} onAgent={() => (onClose(), c.openPage("agent"))} />;
}

function RouteSheet({ i, route, onClose }: { i: CoInfo; route: RouteView; onClose: () => void }) {
  const c = useApp();
  const toast = useToast();
  const known = useKnown().known;
  const via = route.between > 0 ? route.nodes[1] : null;
  const last = route.nodes[route.nodes.length - 1];
  const { k } = useResolved({ companyId: null, label: via?.label ?? null, named: !!via && !via.locked && !via.company });
  // An introduction from someone they know: the warm ask (lib/warmNote.ts), as Warm Paths writes it.
  const warm = useMemo(() => (via && k && !i.c.hidden ? personNote(c.me, i, null, k, null, { intro: true, recent: known?.recent ?? null, signal: null }) : null), [via, k, i, c.me, known?.recent]);
  const [plain, setPlain] = useState(false);
  if (warm && k) return <DraftSheet draft={warm} to={{ name: k.name, role: k.title }} hideWarmth={!relOfWarmth(k.warmth)} intro onClose={onClose} onAgent={() => (onClose(), c.openPage("agent"))} />;
  if (!via && !plain && !last.locked && !last.company) return <PersonDraftSheet r={{ companyId: i.c.id, label: last.label, named: true, sub: last.sub, how: [route.chain] }} onClose={onClose} onNone={() => setPlain(true)} />;
  const who = via ?? last;
  // Someone from the member's own Google account stays on their own screens (lib/pipeline.ts PipelineTo.google).
  const google = !!via && /google|calendar|gmail/i.test(route.links[0]?.from ?? "");
  return (
    <AskSheet
      route={route}
      company={i.c.name}
      companyId={i.c.id}
      onClose={onClose}
      onUsed={() => void markAsSent(toast, { type: "pipeline.sent", companyId: i.c.id, from: "network", intro: !!via, to: { name: who.locked || who.company ? null : who.label, role: who.sub, ...(google ? { google: true } : {}) } })}
    />
  );
}
