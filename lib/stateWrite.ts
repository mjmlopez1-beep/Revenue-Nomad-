import { breathe } from "./stateCopy";

type Sink = { writev(parts: Buffer[]): Promise<{ bytesWritten: number }> };

// A successful writev can still consume only a prefix of the buffers.
// The caller owns the file offset and does not sync/rename until this finishes.
export async function writeAll(file: Sink, parts: Buffer[]) {
  let pending = parts;
  while (pending.length) {
    let { bytesWritten } = await file.writev(pending);
    if (bytesWritten <= 0) throw new Error("State write made no progress");
    let i = 0;
    while (i < pending.length && bytesWritten >= pending[i].length) bytesWritten -= pending[i++].length;
    pending = pending.slice(i);
    if (bytesWritten) pending[0] = pending[0].subarray(bytesWritten);
  }
}

const MB = 1024 * 1024;
type Encoded = { text: string; bytes: Buffer };
// One writer per data directory. Keep only large, unchanged JSON sections
// from the last save, bounded even if old states are held by slow readers.
export function stateWriter() {
  let previous = new Map<number, Encoded>();
  return async (file: Sink, pieces: string[]) => {
    const next = new Map<number, Encoded>();
    let kept = 0;
    let batch: Buffer[] = [];
    let size = 0;
    let start = performance.now();
    for (let i = 0; i < pieces.length; i++) {
      // persistJson produces complete JSON tokens, never split UTF-16 pairs.
      const text = pieces[i];
      if (!text) continue;
      const hit = previous.get(i);
      for (let at = 0; at < text.length;) {
        let end = Math.min(at + 4 * MB, text.length);
        if (end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1])) end--;
        const whole = !at && end === text.length;
        const bytes = whole && hit?.text === text ? hit.bytes : Buffer.from(text.slice(at, end));
        if (whole && bytes.length >= 65536 && kept + bytes.length <= 16 * MB) {
          next.set(i, { text, bytes });
          kept += bytes.length;
        }
        batch.push(bytes);
        size += bytes.length;
        at = end;
        if (size >= 8 * MB || batch.length >= 256) {
          await writeAll(file, batch);
          batch = [];
          size = 0;
          start = performance.now();
        } else if (performance.now() - start >= 10) {
          await breathe();
          start = performance.now();
        }
      }
    }
    if (batch.length) await writeAll(file, batch);
    previous = next;
  };
}
