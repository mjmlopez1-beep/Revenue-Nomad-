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
