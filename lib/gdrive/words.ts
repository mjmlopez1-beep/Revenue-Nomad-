/** What a member reads about a Google Drive file that Merlin could not open. One plain statement a line, the subject named. Pure. */
export const DRIVE_NO = {
  gone: (name: string) => `${name} is no longer in your Drive.`,
  locked: (name: string) => `${name} can't be downloaded from Drive.`,
  slow: "Google Drive did not answer.",
  connect: "Google Drive is not connected.",
  key: "Google Drive isn't open on Merlin yet.",
  many: "Wait a few minutes, then pick again.",
  most: (n: number) => `Pick up to ${n} files.`,
  none: "No file was picked.",
  lost: "That file is no longer on your list.",
  reading: "Merlin is reading this file already.",
  signin: "You're signed out. Sign in again.",
  off: "The Google Drive connector is off.",
};
export const DRIVE_SAY = { off: "Google Drive is disconnected." };
/** The page Google's picker opens on. */
export const PICK_PAGE = { title: "Pick your client agreements", opening: "Opening Google Drive", failed: "Google Drive did not open.", again: "Try again", back: "Back to Merlin", picker: "Pick your client agreements" };
/** The offer, the same on every page it shows on. A label is best, and one plain statement a line. */
export const OFFER = {
  title: "Analyze Google Drive",
  line: "Pick your client agreements.",
  /** On Home, in its place. */
  home: "See your signed pay for the next 12 months",
  /** Before Google is connected. */
  connect: "Connect",
  /** After. */
  pick: "Pick files",
  upload: "Upload files",
  again: "Google Drive needs connecting again",
  off: "Google Drive is not connected",
  failed: "Google Drive did not open",
  none: "No file was picked",
};
/** Asked once, before the first file is read. The page sends `id` with the yes, the name of the words it had on screen: new words, a new name. */
export const READ_ASK = { id: "agreements-1", tab: "Asked once", title: "Can Anthropic read your agreements for Merlin?", line: "Merlin keeps only the terms.", yes: "Yes, read them", no: "No, ask me more" };
const files = (n: number) => `${n} ${n === 1 ? "file" : "files"}`;
const clients = (n: number) => `${n} ${n === 1 ? "client" : "clients"}`;
export const DRIVE_UI = {
  picked: (n: number) => `You picked ${files(n)}.`,
  reading: (n: number) => `Merlin is reading ${files(n)}.`,
  found: (n: number) => `Merlin found ${clients(n)}.`,
  foundIn: (n: number, of: number) => `Merlin found ${clients(n)} in ${files(of)}.`,
  noneIn: (of: number) => (of === 1 ? "Merlin can't use this file." : `Merlin can't use these ${of} files.`),
  waiting: (n: number, drive: boolean) => `${clients(n)} found in ${drive ? "Google Drive" : "your files"}`,
  studies: (n: number) => (n === 1 ? "1 case study is started" : `${n} case studies are started`),
  answer: (n: number) => `Answer ${n} ${n === 1 ? "question" : "questions"}`,
  left: (n: number) => `${n} ${n === 1 ? "question" : "questions"} left`,
  counts: (read: number, kept: number) => `${files(read)} read${kept ? ` · ${clients(kept)} kept` : ""}`,
  start: (n: number) => `Start ${n} case ${n === 1 ? "study" : "studies"}`,
  see: (n: number) => `See ${clients(n)}`,
  signed: "Signed for the next 12 months",
  drop: (month: string) => `Signed pay drops in ${month}.`,
  kind: { doc: "Google Docs", sheet: "Google Sheets", pdf: "PDF", word: "Word", file: "File" },
  ext: { doc: "DOC", sheet: "SHEET", pdf: "PDF", word: "DOCX", file: "FILE" },
};
