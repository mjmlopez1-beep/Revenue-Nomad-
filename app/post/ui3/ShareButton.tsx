"use client";

/**
 * Share a company card with someone who isn't on Merlin (the company page's More menu, Copy link): one tap makes
 * the link (POST /api/share, lib/table.ts shareCompany) and copies it. Whoever opens it sees the
 * company described by its free facts, never named, never a person or a rate, and joining from it
 * counts as the member's invite. Nothing is sent: the member pastes the link where they choose.
 */
import { useState } from "react";
import { useToast } from "../../ui/shared";
import { Ic } from "./icons";

/** The toast once the link is copied: what the other person sees. */
export const SHARE_COPIED = "Link copied. Whoever opens it sees this company described, never named, for 30 days.";

/** Make the company's share link and copy it (the header's More menu says "Copy link"). */
export function useShareCompany(companyId: string) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const share = async () => {
    setBusy(true);
    try {
      const r = await fetch("/api/share", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ company: companyId }) });
      const j = (await r.json().catch(() => ({}))) as { path?: string; error?: string };
      if (!r.ok || !j.path) return toast(j.error ?? "Merlin couldn't make the link just now. Try again.", true);
      const url = `${window.location.origin}${j.path}`;
      try {
        await navigator.clipboard.writeText(url);
        toast(SHARE_COPIED);
      } catch {
        toast(`Your link: ${url}`, false, { ms: 15_000 });
      }
    } catch {
      toast("Merlin couldn't be reached. Check your connection and try again.", true);
    } finally {
      setBusy(false);
    }
  };
  return { share, busy };
}

export function ShareButton({ companyId }: { companyId: string }) {
  const { share, busy } = useShareCompany(companyId);
  return (
    <button type="button" className="m-iconbtn" onClick={() => void share()} disabled={busy} aria-label="Share this company" title="Share this company: a link that shows it described, never named" data-share>
      <Ic n="link" />
    </button>
  );
}
