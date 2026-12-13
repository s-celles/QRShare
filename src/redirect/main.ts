/**
 * Entry of the legacy redirect page (index.html and 404.html), bundled as redirect.js:
 * runs src/redirect/page.ts with the real browser globals.
 */
import { runRedirectPage } from "./page";

runRedirectPage({
  location,
  navigator: navigator as Navigator & { standalone?: boolean },
  matchMedia: (query) => window.matchMedia(query),
  document,
  getStorage: (key) => localStorage.getItem(key),
  createBlobUrl: (content, type) => URL.createObjectURL(new Blob([content], { type })),
  revokeBlobUrl: (url) => URL.revokeObjectURL(url),
  setTimeout: (fn, ms) => setTimeout(fn, ms),
});
