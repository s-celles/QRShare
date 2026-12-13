import { describe, expect, it } from "bun:test";
import { RETIRED_CACHE_PREFIX, retire, type RetireDeps } from "../../src/redirect/retire";

/** Mocks recording every call; `fail` makes the named step reject (or throw synchronously). */
function setup(names: string[], fail: Partial<Record<"keys" | "delete" | "claim" | "unregister", "reject" | "throw">> = {}) {
  const calls: string[] = [];
  const logged: string[] = [];
  const step = <T>(name: keyof typeof fail, value: T): Promise<T> => {
    if (fail[name] === "throw") throw new Error(`${name} threw`);
    if (fail[name] === "reject") return Promise.reject(new Error(`${name} rejected`));
    return Promise.resolve(value);
  };
  const clients = {
    claim: () => {
      calls.push("claim");
      return step("claim", undefined);
    },
    // Present on the real Clients object; the final worker must never use them (REQ-MOV-023).
    matchAll: (o?: unknown) => {
      calls.push(`matchAll ${JSON.stringify(o)}`);
      return Promise.resolve([]);
    },
    openWindow: () => {
      calls.push("openWindow");
      return Promise.resolve(null);
    },
  };
  const deps: RetireDeps = {
    caches: {
      keys: () => {
        calls.push("keys");
        return step("keys", names);
      },
      delete: (name: string) => {
        calls.push(`delete ${name}`);
        return step("delete", true);
      },
    },
    clients,
    unregister: () => {
      calls.push("unregister");
      return step("unregister", true);
    },
    log: (msg) => logged.push(msg),
  };
  return { deps, calls, logged };
}

const ORIGIN_CACHES = ["qrshare-abc1234", "qrshare-share-target", "pwo-v3", "cascad-2026-11", "QRShare-upper", "my-qrshare-x"];

describe("retire (REQ-MOV-021, REQ-MOV-022, REQ-MOV-023)", () => {
  it("deletes only the qrshare- caches of the shared origin", async () => {
    const { deps, calls } = setup(ORIGIN_CACHES);
    await retire(deps);
    expect(RETIRED_CACHE_PREFIX).toBe("qrshare-");
    expect(calls.filter((c) => c.startsWith("delete "))).toEqual(["delete qrshare-abc1234", "delete qrshare-share-target"]);
  });

  it("deletes, then claims, then unregisters", async () => {
    const { deps, calls } = setup(["qrshare-a"]);
    await retire(deps);
    expect(calls).toEqual(["keys", "delete qrshare-a", "claim", "unregister"]);
  });

  it("never looks up, navigates, reloads or opens a client", async () => {
    const { deps, calls } = setup(ORIGIN_CACHES);
    await retire(deps);
    expect(calls.some((c) => c.startsWith("matchAll") || c === "openWindow")).toBe(false);
  });
});

describe("retire failure isolation (REQ-MOV-025)", () => {
  const steps = ["keys", "delete", "claim", "unregister"] as const;
  for (const name of steps) {
    for (const mode of ["reject", "throw"] as const) {
      it(`goes on and resolves when ${name} ${mode}s`, async () => {
        const { deps, calls, logged } = setup(["qrshare-a", "qrshare-b", "pwo-v3"], { [name]: mode });
        await expect(retire(deps)).resolves.toBeUndefined();
        if (name !== "keys") expect(calls).toContain("delete qrshare-b");
        expect(calls).toContain("claim");
        expect(calls).toContain("unregister");
        expect(calls).not.toContain("delete pwo-v3");
        expect(logged.length).toBeGreaterThan(0);
      });
    }
  }

  it("resolves when Cache Storage or claim is missing altogether", async () => {
    const calls: string[] = [];
    const deps = {
      caches: undefined,
      clients: {},
      unregister: () => {
        calls.push("unregister");
        return Promise.resolve(true);
      },
    } as unknown as RetireDeps;
    await expect(retire(deps)).resolves.toBeUndefined();
    expect(calls).toEqual(["unregister"]);
  });
});
