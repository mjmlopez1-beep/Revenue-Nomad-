import { askMissedStyles } from "../StyleLoad";

/**
 * A lazy module that fails to load (a dropped connection, a busy server) is asked for again, up to three times with
 * a short wait, instead of leaving its part of the screen empty for good. next/dynamic shows nothing when the
 * import rejects, so the navigation once stayed missing on a tablet until the page was reloaded. The stylesheets that
 * failed with it are asked for first.
 */
export function retryImport<T>(load: () => Promise<T>, tries = 3, waitMs = 700): Promise<T> {
  return load().catch((e) => {
    if (tries <= 1) throw e;
    return new Promise<T>((done, fail) => setTimeout(() => void askMissedStyles().then(() => retryImport(load, tries - 1, waitMs * 2)).then(done, fail), waitMs));
  });
}
