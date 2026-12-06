/** fetch() into an ArrayBuffer, reporting download progress (0–1) when the size is known. */
export async function fetchWithProgress(url: string, onProgress?: (fraction: number) => void): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
  const total = Number(res.headers.get('content-length')) || 0;
  if (!res.body || !total || !onProgress) {
    const buf = await res.arrayBuffer();
    onProgress?.(1);
    return buf;
  }
  const reader = res.body.getReader();
  const out = new Uint8Array(total);
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (received + value.length > out.length) {
      // server sent more than it announced (e.g. compression): fall back to concatenation
      const grown = new Uint8Array(received + value.length);
      grown.set(out.subarray(0, received));
      return finishGrow(reader, grown, received, value, onProgress);
    }
    out.set(value, received);
    received += value.length;
    onProgress(Math.min(1, received / total));
  }
  onProgress(1);
  return out.buffer.slice(0, received);
}

async function finishGrow(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  buf: Uint8Array,
  received: number,
  first: Uint8Array,
  onProgress: (f: number) => void,
): Promise<ArrayBuffer> {
  const chunks: Uint8Array[] = [buf.subarray(0, received), first];
  let size = received + first.length;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.length;
  }
  const out = new Uint8Array(size);
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  onProgress(1);
  return out.buffer;
}
