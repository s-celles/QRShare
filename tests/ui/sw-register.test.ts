import { describe, expect, it, mock } from "bun:test";
import { canRegisterServiceWorker, registerServiceWorker } from "../../src/sw-register";

type Listener = (event?: unknown) => void;

function emitter() {
  const listeners = new Map<string, Listener[]>();
  return {
    addEventListener: (type: string, fn: Listener) => listeners.set(type, [...(listeners.get(type) ?? []), fn]),
    emit: (type: string) => (listeners.get(type) ?? []).forEach((fn) => fn()),
  };
}

function fakeRegistration() {
  const reg = { ...emitter(), installing: null as null | ({ state: string } & ReturnType<typeof emitter>), update: mock(() => Promise.resolve()) };
  return reg;
}

describe("canRegisterServiceWorker (REQ-REL-042)", () => {
  const nav = { serviceWorker: {} };
  it("allows http: and https: pages with the Service Worker API", () => {
    expect(canRegisterServiceWorker({ protocol: "https:" }, nav)).toBe(true);
    expect(canRegisterServiceWorker({ protocol: "http:" }, nav)).toBe(true);
  });

  it("skips file:, custom schemes and browsers without the API", () => {
    expect(canRegisterServiceWorker({ protocol: "file:" }, nav)).toBe(false);
    expect(canRegisterServiceWorker({ protocol: "ardoisix:" }, nav)).toBe(false);
    expect(canRegisterServiceWorker({ protocol: "tauri:" }, nav)).toBe(false);
    expect(canRegisterServiceWorker({ protocol: "https:" }, {})).toBe(false);
  });
});

describe("registerServiceWorker (REQ-REL-042, REQ-REL-043, REQ-PLT-007, REQ-PLT-008, REQ-PLT-009)", () => {
  it("does not register outside http(s)", async () => {
    const register = mock(() => Promise.resolve(fakeRegistration()));
    const result = await registerServiceWorker({
      location: { protocol: "ardoisix:" },
      navigator: { serviceWorker: { register, controller: null } },
      document: emitter() as never,
      onUpdateActivated: () => {},
    });
    expect(result).toBeNull();
    expect(register).not.toHaveBeenCalled();
  });

  it("resolves null when the registration is rejected, with no unhandled rejection", async () => {
    const info = mock(() => {});
    const original = console.info;
    console.info = info;
    let unhandled = 0;
    const onUnhandled = () => unhandled++;
    process.on("unhandledRejection", onUnhandled);
    try {
      const result = await registerServiceWorker({
        location: { protocol: "https:" },
        navigator: { serviceWorker: { register: () => Promise.reject(new Error("SecurityError")), controller: null } },
        document: emitter() as never,
        onUpdateActivated: () => {},
      });
      await new Promise((r) => setTimeout(r, 0));
      expect(result).toBeNull();
      expect(info).toHaveBeenCalledTimes(1);
      expect(unhandled).toBe(0);
    } finally {
      console.info = original;
      process.off("unhandledRejection", onUnhandled);
    }
  });

  it("registers ./sw.js and offers the update only to a page served by an older worker", async () => {
    const reg = fakeRegistration();
    const register = mock((_url: string) => Promise.resolve(reg));
    const onUpdateActivated = mock(() => {});
    const doc = { ...emitter(), visibilityState: "visible" };
    const result = await registerServiceWorker({
      location: { protocol: "https:" },
      navigator: { serviceWorker: { register, controller: {} } },
      document: doc as never,
      onUpdateActivated,
    });
    expect(result).toBe(reg as never);
    expect(register.mock.calls[0][0]).toBe("./sw.js");

    const worker = { ...emitter(), state: "installing" };
    reg.installing = worker;
    reg.emit("updatefound");
    worker.state = "activated";
    worker.emit("statechange");
    expect(onUpdateActivated).toHaveBeenCalledTimes(1);

    // Coming back to the foreground looks for a new version.
    doc.emit("visibilitychange");
    expect(reg.update).toHaveBeenCalledTimes(1);
  });

  it("shows no banner on the first visit (no controller yet)", async () => {
    const reg = fakeRegistration();
    const onUpdateActivated = mock(() => {});
    await registerServiceWorker({
      location: { protocol: "https:" },
      navigator: { serviceWorker: { register: () => Promise.resolve(reg), controller: null } },
      document: emitter() as never,
      onUpdateActivated,
    });
    const worker = { ...emitter(), state: "activated" };
    reg.installing = worker;
    reg.emit("updatefound");
    worker.emit("statechange");
    expect(onUpdateActivated).not.toHaveBeenCalled();
  });
});
