"use client";

/**
 * Lookalikes' company box (owner, 2026-12-15): any company the member has in mind, not only a past client, becomes
 * the company Lookalikes matches against. It is the same suggest-as-you-type field the app uses everywhere
 * (app/ui/CompanyField.tsx: "sale" shows Salesforce, a website in any form is the same company). A company the
 * member sees opens at once; one Merlin has by that exact name or website is found (app/ui/find.ts); one Merlin
 * doesn't have yet is added the way Add a company adds one. A person's name or a number is on no list, so its website is asked for.
 */
import { useMemo, useState } from "react";
import { CompanyField, type CompanyValue } from "../../ui/CompanyField";
import { findCompany } from "../../ui/find";
import { listedName, sharedName } from "@/lib/clientNames";
import { useToast } from "../../ui/shared";
import { SiteAsk } from "../../ui/SiteAsk";
import { dealCompany } from "../pipeline/model";
import { useApp } from "../shell/pages";
import { useUi } from "../ui";

export function LikeSearch({ onPick }: { onPick: (id: string) => void }) {
  const c = useApp();
  const ui = useUi();
  const toast = useToast();
  const [value, setValue] = useState<CompanyValue | null>(null);
  const [busy, setBusy] = useState(false);
  const [asks, setAsks] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const known = useMemo(() => c.infos.filter((i) => !i.c.hidden && i.c.name).map((i) => ({ name: i.c.name, domain: i.domain })), [c.infos]);
  const done = (id: string) => (setValue(null), setBusy(false), onPick(id));
  const choose = async (v: CompanyValue | null) => {
    setValue(v);
    setErr(null);
    setAsks(false);
    if (!v) return;
    if (v.id) return done(v.id);
    const mine = dealCompany(c.infos, v);
    if (mine) return done(mine.c.id);
    setBusy(true);
    const f = await findCompany(v.website ?? v.name);
    const r = f?.recs[0];
    if (r) return done(r.id);
    if (!sharedName(v.name, v.website)) return (setBusy(false), setAsks(true));
    // Not on Merlin: added as the member named it, then matched.
    const a = await ui.act({ type: "add", company: v.name, website: v.website ?? undefined }, { quiet: true, silentError: true });
    const id = a.ok ? ((a as { id?: string }).id ?? null) : null;
    if (!id) return (setBusy(false), setErr(a.ok ? "Merlin couldn't add that company. Check its name, then try again." : a.message));
    toast(`Added ${listedName(v.name, v.website)} to Merlin.`);
    done(id);
  };
  return (
    <div className="lk-any" data-like-search>
      <span className="m-sub" id="lk-any-l">
        Or any company
      </span>
      <CompanyField value={value} known={known} label="A company to find lookalikes of" placeholder="Type a company or its website" onChange={(v) => void choose(v)} />
      {asks && value && <SiteAsk key={value.name} name={value.name} autoFocus onSave={(w) => choose({ name: value.name, website: w })} />}
      {busy && (
        <span className="m-small" role="status">
          Looking it up
        </span>
      )}
      {err && (
        <span className="m-small lk-any-err" role="alert">
          {err}
        </span>
      )}
    </div>
  );
}
