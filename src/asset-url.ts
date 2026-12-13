/**
 * URL of one of QRShare's own files (workers, WebAssembly, cimbar/*), resolved
 * against the document base (`document.baseURI`, which honours a `<base>` element)
 * rather than the full page address (REQ-REL-044). The app must be opened as
 * `…/index.html` or as a directory URL ending in `/`.
 */
export function assetUrl(path: string, base: string = document.baseURI): string {
  return new URL(path, base).toString();
}
