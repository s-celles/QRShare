/**
 * Decodes a `data:` URL into a Blob without the network stack: a strict CSP
 * (`connect-src 'self'`) blocks `fetch()` on data: URLs (REQ-REL-034).
 */
export function dataUrlToBlob(dataUrl: string): Blob {
  const match = /^data:([^,]*),(.*)$/s.exec(dataUrl);
  if (!match) throw new Error("Not a data URL");
  const params = match[1].split(";");
  const base64 = params[params.length - 1].trim().toLowerCase() === "base64";
  if (base64) params.pop();
  const type = (params.join(";").trim() || "text/plain;charset=US-ASCII").toLowerCase();
  let bytes: Uint8Array<ArrayBuffer>;
  if (base64) {
    const binary = atob(decodeURIComponent(match[2]).replace(/\s+/g, ""));
    bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  } else {
    // Percent-decoding (RFC 2397): each %XX is one octet; any other character is
    // taken as its UTF-8 bytes, code point by code point (so emoji stay intact).
    const raw = match[2];
    const out: number[] = [];
    const encoder = new TextEncoder();
    let i = 0;
    while (i < raw.length) {
      if (raw[i] === "%" && /^[0-9a-f]{2}$/i.test(raw.slice(i + 1, i + 3))) {
        out.push(parseInt(raw.slice(i + 1, i + 3), 16));
        i += 3;
      } else {
        const char = String.fromCodePoint(raw.codePointAt(i)!);
        out.push(...encoder.encode(char));
        i += char.length;
      }
    }
    bytes = new Uint8Array(out);
  }
  return new Blob([bytes], { type });
}
