"use client";

/**
 * How a page's own stylesheets load when its code is fetched later (every import() with CSS). Next hands them to React, which
 * then holds back every change on the screen until they have downloaded: pages fetched ahead in the background, on a slow
 * phone or connection, took back the letters a member was typing, in any box, for as long as the download took. Here each
 * stylesheet goes into the head itself, in the order asked, and its code waits for it: the rest of the page carries on.
 */
const WAIT_MS = 15_000;
/** Those that couldn't be fetched. The build asks for each only once, so whoever asks again for the code they come with asks for them too. */
const missed = new Set<string>();
export const stylesMissed = () => missed.size > 0;
/** Asks for them again; resolves when they are in, or failed again. */
export const askMissedStyles = () => Promise.all([...missed].map((href) => loadStyle(href)));

/** Adds the stylesheet once; resolves when it is in, or failed, or took too long (the page then draws without it, as before). */
export function loadStyle(href: string, doc: Document = document): Promise<void> {
  return new Promise((done) => {
    const link = doc.createElement("link");
    link.rel = "stylesheet";
    link.href = href;
    const late = setTimeout(done, WAIT_MS);
    const end = () => {
      clearTimeout(late);
      done();
    };
    link.onload = () => {
      missed.delete(href);
      end();
    };
    link.onerror = () => {
      missed.add(href);
      link.remove();
      end();
    };
    doc.head.appendChild(link);
  });
}

// Next's own hook for it (next/dist/client/components/app-router.js), set before any page's code runs.
if (typeof window !== "undefined") (globalThis as { _N_E_STYLE_LOAD?: (href: string) => Promise<void> })._N_E_STYLE_LOAD = (href) => loadStyle(href);

/** On every page (app/layout.tsx): only the lines above matter. */
export const StyleLoad = () => null;
