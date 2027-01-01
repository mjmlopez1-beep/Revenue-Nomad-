"use client";

/**
 * "Change company", for a client and for a deal: the company field, and "Their website" when none is known. Only the company
 * changes. `save` sends it, and answers with a sentence when it was refused, which is said here. `twin`: a client or a deal of
 * the member's own that the company has already. They open it or pick another, and nothing is put together by itself.
 */
import { useState } from "react";
import { theirSite } from "@/lib/clientNames";
import { hostOf } from "@/lib/companyDirectory";
import { OWN_SITE } from "@/lib/siteNeeded";
import { CompanyField, type CompanyValue, type KnownCompany } from "./CompanyField";
import { SITE_SHAPE, SiteAsk } from "./SiteAsk";
import "./siteAsk.css";

export const CHANGE_COMPANY = "Change company";
/** The sheet's title: "Change company for Coppervale Health". */
export const changeTitle = (was: string): string => `${CHANGE_COMPANY} for ${was}`;
export interface NewCompany {
  name: string;
  site?: string;
  /** Picked from the ones on Merlin: its public id. */
  company?: string;
}
export function ChangeCompany({ known, save, twin }: { known?: KnownCompany[]; save: (to: NewCompany) => Promise<string | null>; twin: (to: NewCompany) => (() => void) | null }) {
  const [co, setCo] = useState<CompanyValue | null>(null);
  const [site, setSite] = useState("");
  const [say, setSay] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<{ name: string; go: () => void } | null>(null);
  const send = async (own = site) => {
    if (busy) return;
    if (!co) return setSay("Pick the right company first.");
    if (own.trim() && !co.website && !hostOf(own)) return setSay(SITE_SHAPE);
    const w = co.website ?? hostOf(own) ?? undefined;
    if (w && !theirSite(co.name, w)) return setSay(OWN_SITE);
    const to: NewCompany = { name: co.name, ...(w ? { site: w } : {}), ...(co.id ? { company: co.id } : {}) };
    setBusy(true);
    const no = await save(to);
    setBusy(false);
    if (!no) return;
    const go = twin(to);
    setSay(no);
    setOpen(go && { name: co.name, go });
  };
  return (
    <div className="chg-co">
      <CompanyField value={co} known={known} label="The right company" autoFocus onChange={(v) => (setCo(v), setSay(null), setOpen(null), setSite(""))} />
      {co && !co.website && !co.id && <SiteAsk key={co.name} name={co.name} onDraft={setSite} onSave={(w) => (setSite(w), send(w))} />}
      {say && (
        <p role="alert" className="no">
          {say}
        </p>
      )}
      <div className="row">
        <button type="button" className="go" disabled={busy} aria-busy={busy} onClick={() => void send()}>
          Save
        </button>
        {open && (
          <button type="button" onClick={open.go}>
            Open {open.name}
          </button>
        )}
      </div>
    </div>
  );
}
