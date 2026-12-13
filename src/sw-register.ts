/**
 * Service-worker registration (REQ-PLT-003, REQ-PLT-007..009), safe outside http(s):
 * on `file:` or a custom scheme of a host application the worker is skipped
 * (REQ-REL-042), and a rejected registration only loses offline caching (REQ-REL-043).
 */

interface RegistrationLike {
  installing: { state: string; addEventListener(type: "statechange", fn: () => void): void } | null;
  addEventListener(type: "updatefound", fn: () => void): void;
  update(): Promise<unknown>;
}

interface ServiceWorkerContainerLike {
  controller: unknown;
  register(url: string): Promise<RegistrationLike>;
}

export interface RegisterDeps {
  location: Pick<Location, "protocol">;
  navigator: { serviceWorker?: ServiceWorkerContainerLike };
  document: Pick<Document, "visibilityState" | "addEventListener">;
  /** Called when a new version has been activated for a page an older worker served. */
  onUpdateActivated: () => void;
}

/** True only on http: / https: pages whose browser has the Service Worker API. */
export function canRegisterServiceWorker(loc: Pick<Location, "protocol">, nav: { serviceWorker?: unknown }): boolean {
  return (loc.protocol === "http:" || loc.protocol === "https:") && "serviceWorker" in nav && !!nav.serviceWorker;
}

/**
 * Registers `./sw.js` (relative to the document) when possible; resolves to the
 * registration, or null when it was skipped or failed. Never rejects.
 */
export async function registerServiceWorker(deps: Partial<RegisterDeps> = {}): Promise<RegistrationLike | null> {
  const d: RegisterDeps = {
    location: deps.location ?? location,
    navigator: deps.navigator ?? (navigator as unknown as RegisterDeps["navigator"]),
    document: deps.document ?? document,
    onUpdateActivated: deps.onUpdateActivated ?? (() => {}),
  };
  if (!canRegisterServiceWorker(d.location, d.navigator)) return null;
  const container = d.navigator.serviceWorker!;
  // Only a page already run by an older worker has an update to offer;
  // on the first visit the new worker claims the page without any banner.
  const servedByWorker = !!container.controller;
  let reg: RegistrationLike;
  try {
    reg = await container.register("./sw.js");
  } catch (error) {
    console.info("QRShare: service worker not registered, running without offline cache:", error);
    return null;
  }
  reg.addEventListener("updatefound", () => {
    const newSW = reg.installing;
    if (!newSW) return;
    newSW.addEventListener("statechange", () => {
      // The new worker takes over at once (skipWaiting); the page still runs the old code.
      if (newSW.state === "activated" && servedByWorker) d.onUpdateActivated();
    });
  });
  // An installed app can stay open for days: look for a new version when it comes back.
  d.document.addEventListener("visibilitychange", () => {
    if (d.document.visibilityState === "visible") void reg.update().catch(() => {});
  });
  return reg;
}
