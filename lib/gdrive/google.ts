/**
 * What Merlin asks Google Drive for, and nothing more: the name, kind and size of a file the member picked, and its bytes. Read
 * only: there is no call here that creates, changes, shares or deletes. Nothing logs a key, a name or an answer.
 */
import { bases, clientFor, redirectUri } from "../google/config";
import { GoogleError } from "../google/api";
import { parseOwn } from "../ownKeys";
import { SCOPE_DRIVE_FILE } from "./types";

const ASK_MS = 15_000;
const FILE_MS = 60_000;

/** The browser key Google's picker opens with (Google Cloud, Credentials, API key: this site only, the Picker API only). It opens no file by itself. */
export const pickerKey = (): string => (process.env.GOOGLE_PICKER_KEY ?? "").trim();
/** The Cloud project's number, which the picker needs: the client id starts with it. */
export const projectNumber = (): string => /^(\d{6,20})-/.exec(clientFor("google").id)?.[1] ?? "";

/** Google's page for this one permission. A grant of its own: what the member gave before (Calendar, Contacts) is neither asked again nor in this key. */
export function driveUrl(state: string, origin: string, hint?: string): string {
  const q = new URLSearchParams({
    client_id: clientFor("google").id,
    redirect_uri: redirectUri(origin),
    response_type: "code",
    scope: SCOPE_DRIVE_FILE,
    access_type: "offline",
    prompt: "consent",
    state,
    ...(hint ? { login_hint: hint } : {}),
  });
  return `${bases().auth}/o/oauth2/v2/auth?${q}`;
}

async function ask(path: string, access: string, ms: number): Promise<Response> {
  let r: Response;
  try {
    r = await fetch(`${bases().drive}/drive/v3/files/${path}`, { headers: { authorization: `Bearer ${access}` }, redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(ms) });
  } catch (e) {
    throw new GoogleError((e as { name?: string })?.name === "TimeoutError" ? "timeout" : "unreachable");
  }
  if (r.ok) return r;
  // Google's own short word for why ("exportSizeLimitExceeded"), never its sentence.
  let why = "";
  try {
    const j = parseOwn((await r.text()).slice(0, 20_000)) as { error?: { errors?: { reason?: unknown }[]; status?: unknown } } | null;
    why = String(j?.error?.errors?.[0]?.reason ?? j?.error?.status ?? "");
  } catch {
    /* no word */
  }
  throw new GoogleError(/^[A-Za-z_]{2,40}$/.test(why) ? why : `http_${r.status}`, r.status);
}

export interface DriveMeta {
  name: string;
  mime: string;
  /** Bytes. Null for a Google Doc or Sheet: it has none until it is exported. */
  size: number | null;
}
/** A Drive file's id. */
export const GID = /^[\w-]{10,200}$/;
const clean = (v: unknown) => String(v ?? "").replace(/[\u0000-\u001f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, "").replace(/\s+/g, " ").trim().slice(0, 160);

export async function driveMeta(access: string, gid: string): Promise<DriveMeta> {
  const j = parseOwn((await (await ask(`${encodeURIComponent(gid)}?fields=name,mimeType,size,trashed&supportsAllDrives=true`, access, ASK_MS)).text()).slice(0, 50_000)) as { name?: unknown; mimeType?: unknown; size?: unknown; trashed?: unknown } | null;
  if (!j || j.trashed === true) throw new GoogleError("notFound", 404);
  const size = Number(j.size);
  return { name: clean(j.name) || "File", mime: clean(j.mimeType), size: j.size !== undefined && Number.isFinite(size) && size >= 0 ? size : null };
}

const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
/** Google's own files leave Drive as one Merlin reads. A Sheet as PDF: every tab of it, not the first alone. */
export const EXPORTS: Record<string, { as: string; ext: string }> = {
  "application/vnd.google-apps.document": { as: DOCX, ext: ".docx" },
  "application/vnd.google-apps.spreadsheet": { as: "application/pdf", ext: ".pdf" },
};
/** What may be downloaded as it is. */
const PLAIN = new Set(["application/pdf", DOCX, "application/msword", "application/rtf", "text/rtf", "text/plain", "text/markdown"]);
export const canRead = (mime: string): boolean => mime in EXPORTS || PLAIN.has(mime);
/** What the picker shows. */
export const PICK_KINDS = [...Object.keys(EXPORTS), "application/pdf", DOCX, "application/msword"].join(",");

/** The file's bytes, stopped the moment they pass `most`. */
export async function driveBytes(access: string, gid: string, mime: string, most: number): Promise<Buffer | "big"> {
  const as = EXPORTS[mime];
  const id = encodeURIComponent(gid);
  const r = await ask(as ? `${id}/export?mimeType=${encodeURIComponent(as.as)}` : `${id}?alt=media&supportsAllDrives=true`, access, FILE_MS);
  if (Number(r.headers.get("content-length")) > most) {
    void r.body?.cancel().catch(() => undefined);
    return "big";
  }
  const parts: Buffer[] = [];
  let n = 0;
  const from = r.body?.getReader();
  try {
    for (let x = await from?.read(); x && !x.done; x = await from!.read()) {
      n += x.value.byteLength;
      if (n > most) {
        void from!.cancel().catch(() => undefined);
        return "big";
      }
      parts.push(Buffer.from(x.value));
    }
  } catch {
    throw new GoogleError("unreachable");
  }
  return Buffer.concat(parts, n);
}
