/**
 * The app's three page templates by name, and which one each of today's pages (drawn in the new shell) uses, by its page
 * key. Data only, so the shell reads it without loading any styles (frames.tsx draws the templates).
 */
export type Template = "summary" | "list" | "record";

export const TEMPLATE_OF: Readonly<Record<string, Template>> = {
  today: "summary",
  settings: "record",
  billing: "record",
  agent: "record",
  integrations: "record",
};
export const templateOf = (page: string): Template => TEMPLATE_OF[page] ?? "list";
