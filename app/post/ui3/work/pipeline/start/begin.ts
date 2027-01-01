"use client";

/**
 * The start pages of Pipeline and Money (RN_PIPE_START, lib/pipeStart.ts) in the browser: what a tap on one of them saves, and how long
 * the page stays after it. A tap that opens something (a form, the file picker, a company) puts the page behind the member at once on
 * the server, and the page on screen goes only when what it opened is closed: nothing changes under a member who is filling something in.
 */
import { useEffect, useState } from "react";
import type { BegunKey, MoneyAct } from "@/lib/pipeStart";
import { layerOpen } from "../../../../../ui/layer";
import { pipelineAct } from "../../../../pipelineStore";

/** What a tap opens is on screen by then. */
const OPENS_MS = 600;
const LOOK_MS = 100;
let opensAt = 0;
let picking = false;

/** Keep it for good. The member goes on whether or not it saves: with no save the start page is there again. */
export const pass = (key: BegunKey, want?: MoneyAct) => pipelineAct({ type: "pipeline.begun", key, ...(want ? { want } : {}) } as never);
/** The same for a tap that opens something. */
export function passOpening(key: BegunKey, want?: MoneyAct): void {
  opensAt = Date.now();
  void pass(key, want);
}
/** The browser's own file picker, which no layer of ours knows about. Nothing picked is a tap all the same. */
export function pickFiles(accept: string, then: (files: File[]) => void): void {
  const i = document.createElement("input");
  i.type = "file";
  i.accept = accept;
  i.multiple = true;
  i.setAttribute("data-start-files", "");
  i.hidden = true;
  const done = () => {
    picking = false;
    i.remove();
  };
  i.addEventListener("cancel", done);
  i.addEventListener("change", () => {
    const files = [...(i.files ?? [])];
    done();
    if (files.length) then(files);
  });
  document.body.append(i);
  picking = true;
  i.click();
}

/** On screen while `on`, and after it for as long as something opened from the page is still open. `done`: there is real work to show, so it goes at once. */
export function useHeld(on: boolean, done = false): boolean {
  const [held, setHeld] = useState(on);
  useEffect(() => {
    if (on) return setHeld(true);
    if (!held) return;
    if (done) return setHeld(false);
    const over = () => Date.now() - opensAt > OPENS_MS && !picking && !layerOpen();
    if (over()) return setHeld(false);
    const t = setInterval(() => over() && setHeld(false), LOOK_MS);
    return () => clearInterval(t);
  }, [on, held, done]);
  return on || (held && !done);
}
