"use client";

/** The guided first session on the page (lib/session.ts): what it shows (GET /api/table?session=1), and the connections file. */
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { SessionPeople, SessionView } from "@/lib/sessionTypes";
import { CSV_PROBLEM_WORDS, looksLikeConnections, parseConnections } from "@/lib/paths/csv";
import { FILE_MAX_BYTES } from "@/lib/paths/types";
import { setCompanyIntent } from "../ui3/companyIntent";
import { pathsAct } from "../network/usePaths";
import type { SessionScreen } from "@/lib/session";
import { leaveSession, noteBack } from "./place";
export * from "./place";

/** To a company in the app, its note open. `back`: closing the note comes back to that screen. */
export const writeTo = (id: string, back?: SessionScreen) => {
  setCompanyIntent(id, "draft");
  noteBack.at = back ? { id, screen: back } : null;
  leaveSession(`/?c=${encodeURIComponent(id)}`);
};

/* ---------- what it shows ---------- */

let kept: SessionView | null = null;
const subs = new Set<() => void>();
const put = (v: SessionView | null) => ((kept = v), subs.forEach((f) => f()));
const get = async <T>(what: string): Promise<T | null> => {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const r = await fetch(`/api/table?session=${what}&tz=${encodeURIComponent(tz)}`, { cache: "no-store" });
  return r.ok ? ((await r.json()) as T) : null;
};
let asking: Promise<boolean> | null = null;
export const loadSession = (): Promise<boolean> =>
  (asking ??= get<SessionView>("1")
    .then((v) => (v && put(v), !!v), () => false)
    .finally(() => (asking = null)));
export const usePeopleRead = (on: boolean, done: () => void) => {
  // While Google is read. A dropped answer is asked again at the next turn.
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => {
      if (document.hidden) return;
      void get<SessionPeople>("people").then(
        (p) => {
          if (!p || !kept) return;
          put({ ...kept, people: p });
          if (p.google !== "reading") done();
        },
        () => {},
      );
    }, 2500);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on]);
};
export function useSessionView(key = ""): { v: SessionView | null; failed: boolean; again: () => Promise<void>; /** The screen the last answer was read for: before that, `v` may be from before a tap. */ read: string | null } {
  const v = useSyncExternalStore((f) => (subs.add(f), () => void subs.delete(f)), () => kept, () => null);
  const [failed, setFailed] = useState(false);
  const again = useCallback(async () => {
    setFailed(false);
    if (!(await loadSession())) setFailed(!kept);
  }, []);
  const [read, setRead] = useState<string | null>(null);
  useEffect(() => {
    let on = true;
    void again().then(() => on && setRead(key));
    return () => void (on = false);
  }, [again, key]);
  return { v, failed, again, read };
}

/* ---------- the connections file ---------- */

/** LinkedIn's connections, from its .zip or the file inside. Only that file leaves the device. Null when it is in, else why not. */
export async function sendConnections(f: File): Promise<string | null> {
  try {
    let text: string | undefined;
    const zip = /\.zip$/i.test(f.name) || new TextDecoder().decode(await f.slice(0, 2).arrayBuffer()) === "PK";
    if (zip) {
      const { readExport } = await import("@/lib/linkedin/read");
      const r = await readExport([f]);
      text = r.payload(["know"]).connections;
      if (!text) return r.problems[0] ?? "That .zip has no connections in it. Ask LinkedIn for Connections.";
    } else {
      if (f.size > FILE_MAX_BYTES) return "That file is too large. Pick the .zip LinkedIn sent you.";
      text = await f.text();
      if (!looksLikeConnections(text.slice(0, 8000))) return "Those aren't your LinkedIn connections. Pick the .zip LinkedIn sent you.";
    }
    const p = parseConnections(text);
    if (!p.ok) return CSV_PROBLEM_WORDS[p.problem];
    return (await pathsAct("import", text)).error ?? null;
  } catch {
    return "Merlin couldn't read that file. Pick the .zip LinkedIn sent you.";
  }
}
