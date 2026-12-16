"use client";

/**
 * "Find more" on Home's Your map card (owner, Dec 16, 2026: the hook to mine more of the member's network): each source
 * that finds fractionals the member knows, with a check once it's connected, else the 2 to 4 word button that connects
 * it. LinkedIn and Google open the import picker at that source (ImportPicker.tsx); Granola opens Integrations; the
 * member's own Claude or ChatGPT opens Agent access, where they connect it and ask it to save the fractionals they know.
 * A connect surface: it names the member's own apps.
 */
import dynamic from "next/dynamic";
import { useState } from "react";
import { FIND_WORDS, type FindSource } from "@/lib/growCore";
import { ServiceIcon, type Service } from "../../ui/ServiceIcon";
import { useApp } from "../shell/pages";
import { Ic } from "./icons";

const ImportPicker = dynamic(() => import("./ImportPicker").then((m) => m.ImportPicker), { ssr: false });
const ICON: Record<FindSource, Service> = { linkedin: "linkedin", google: "google", granola: "granola", claude: "claude" };

export function FindMore({ find }: { find: { k: FindSource; on: boolean }[] }) {
  const c = useApp();
  const [pick, setPick] = useState<"linkedin" | "google" | null>(null);
  if (!find.length) return null;
  const go = (k: FindSource) => (k === "linkedin" || k === "google" ? setPick(k) : k === "granola" ? c.openPage("integrations") : c.openPage("agent"));
  return (
    <div className="gt-find" data-find-more>
      <span className="gt-find-h">Find more</span>
      <ul className="gt-find-l" aria-label="Sources that find fractionals you know">
        {find.map((x) => (
          <li key={x.k} data-src={x.k} data-on={x.on ? "1" : "0"}>
            {x.on ? (
              <span className="gt-src on">
                <ServiceIcon service={ICON[x.k]} size={16} />
                {FIND_WORDS[x.k].name}
                <Ic n="check" />
              </span>
            ) : (
              <button type="button" className="gt-src" onClick={() => go(x.k)}>
                <ServiceIcon service={ICON[x.k]} size={16} />
                {FIND_WORDS[x.k].add}
              </button>
            )}
          </li>
        ))}
      </ul>
      {pick && <ImportPicker start={pick} onClose={() => setPick(null)} backLabel="Back to Home" />}
    </div>
  );
}
