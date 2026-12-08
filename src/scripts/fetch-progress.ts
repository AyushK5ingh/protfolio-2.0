/** fetch() into an ArrayBuffer, reporting download progress (0–1).
    The total comes from the Content-Length header, or from `expectedBytes` when the server leaves
    it out (compressed or chunked responses), so progress still moves instead of sitting at 0. */
export async function fetchWithProgress(
  url: string,
  onProgress?: (fraction: number) => void,
  expectedBytes?: number,
  signal?: AbortSignal,
): Promise<ArrayBuffer> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
  const total = Number(res.headers.get('content-length')) || expectedBytes || 0;
  if (!res.body || !total || !onProgress) {
    const buf = await res.arrayBuffer();
    onProgress?.(1);
    return buf;
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.length;
    // an estimated total can be off: never report "done" before the stream actually ends
    onProgress(Math.min(0.99, received / total));
  }
  const out = new Uint8Array(received);
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  onProgress(1);
  return out.buffer;
}
