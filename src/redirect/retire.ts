/**
 * Activation of the final service worker at /QRShare/sw.js (REQ-MOV-021..025).
 * Pure over its dependencies, so it is tested with mocks; src/redirect/sw.ts wires
 * it to the real worker globals.
 *
 * The origin https://s-celles.github.io is shared with other apps (Progressive Web
 * Office, CAScad): only QRShare's own caches are deleted, and no client is ever
 * navigated or reloaded. Pages of the old app keep running until the user reloads
 * them from the old app's update banner; that next navigation reaches the redirect.
 */

/** The per-build `qrshare-<build>` caches and `qrshare-share-target`. */
export const RETIRED_CACHE_PREFIX = "qrshare-";

export interface RetireDeps {
  caches: { keys(): Promise<string[]>; delete(name: string): Promise<boolean> };
  clients: { claim(): Promise<void> };
  unregister(): Promise<boolean>;
  log?: (msg: string, err: unknown) => void;
}

/** Runs a step; a rejection or a synchronous throw is logged, never propagated. */
async function attempt(step: string, fn: () => Promise<unknown>, log: RetireDeps["log"]): Promise<void> {
  try {
    await fn();
  } catch (err) {
    log?.(`QRShare final service worker: ${step} failed`, err);
  }
}

/** Delete qrshare-* caches, claim, unregister. Each step isolated; never rejects. */
export async function retire(d: RetireDeps): Promise<void> {
  const log = d.log;
  await attempt(
    "cache cleanup",
    async () => {
      const names = await d.caches.keys();
      const ours = names.filter((name) => name.startsWith(RETIRED_CACHE_PREFIX));
      await Promise.all(ours.map((name) => attempt(`deleting cache ${name}`, () => d.caches.delete(name), log)));
    },
    log,
  );
  await attempt("clients.claim", () => d.clients.claim(), log);
  await attempt("unregister", () => d.unregister(), log);
}
