/**
 * Final service worker served at /QRShare/sw.js (REQ-MOV-020..025): its bytes differ
 * from every old sw.js, so browsers install it on their next update check. It caches
 * nothing, takes over at once, deletes QRShare's caches, then unregisters itself.
 *
 * Install and activate listeners only: no fetch, message, push or sync handler
 * (REQ-MOV-024). Bundled as a classic script (IIFE), because the old registration
 * (`register("./sw.js")`) is classic.
 */
import { retire } from "./retire";

/** The members of ServiceWorkerGlobalScope used here (the project compiles with the DOM lib). */
interface ExtendableEventLike {
  waitUntil(promise: Promise<unknown>): void;
}
interface FinalWorkerScope {
  addEventListener(type: "install" | "activate", listener: (event: ExtendableEventLike) => void): void;
  skipWaiting(): Promise<void>;
  registration: { unregister(): Promise<boolean> };
  clients: { claim(): Promise<void> };
  caches: CacheStorage;
}

const worker = self as unknown as FinalWorkerScope;

worker.addEventListener("install", (event) => {
  event.waitUntil(worker.skipWaiting().catch(() => {}));
});

worker.addEventListener("activate", (event) => {
  event.waitUntil(
    retire({
      caches: worker.caches,
      clients: worker.clients,
      unregister: () => worker.registration.unregister(),
      log: (msg, err) => console.warn(msg, err),
    }),
  );
});
