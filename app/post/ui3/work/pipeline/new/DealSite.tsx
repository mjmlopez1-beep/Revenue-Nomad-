"use client";

/** "Add website" on a deal with a company Merlin has no website for: its logo comes from there. */
import { useState } from "react";
import type { PipelineRec } from "@/lib/pipeline";
import { SiteAsk } from "../../../../../ui/SiteAsk";
import { useToast } from "../../../../../ui/shared";
import { useUi } from "../../../../ui";
import { useHost } from "./host";

export function DealSite({ r, className }: { r: PipelineRec; className: string }) {
  const { c } = useHost();
  const ui = useUi();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const i = c.byId.get(r.company);
  if (r.name === null || !i || i.c.hidden || i.domain || i.c.cells.website?.s !== "empty") return null;
  if (!open)
    return (
      <button type="button" className={className} onClick={() => setOpen(true)}>
        Add website
      </button>
    );
  const save = async (site: string) => {
    const a = await ui.act({ type: "fill", entity: "company", id: r.company, field: "website", value: site }, { quiet: true, silentError: true });
    if (!a.ok) return a.message;
    toast("Website saved.");
    setOpen(false);
  };
  return <SiteAsk name={r.name} autoFocus onSkip={() => setOpen(false)} onSave={save} />;
}
