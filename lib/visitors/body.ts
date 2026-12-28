/** The body as text, read up to `max` bytes and no further, whatever the request says of its length. Null: more than that. */
export async function bodyUpTo(req: Request, max: number): Promise<string | null> {
  const parts: Uint8Array[] = [];
  let size = 0;
  const reader = req.body?.getReader();
  for (let r = await reader?.read(); reader && r && !r.done; r = await reader.read()) {
    size += r.value.length;
    if (size > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    parts.push(r.value);
  }
  return Buffer.concat(parts).toString("utf8");
}
