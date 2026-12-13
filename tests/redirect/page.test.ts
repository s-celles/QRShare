import { describe, expect, it } from "bun:test";
import { runRedirectPage, type PageDeps } from "../../src/redirect/page";

/** Just enough of an element for the page: tree, attributes, hidden, listeners, click. */
class FakeElement {
  id = "";
  className = "";
  textContent = "";
  hidden = false;
  href = "";
  target = "";
  rel = "";
  type = "";
  download = "";
  lang = "";
  dir = "";
  children: FakeElement[] = [];
  parent: FakeElement | null = null;
  attributes = new Map<string, string>();
  listeners = new Map<string, Array<() => void>>();
  clicks = 0;
  constructor(public tagName: string) {}
  append(...nodes: FakeElement[]) {
    for (const n of nodes) {
      n.parent = this;
      this.children.push(n);
    }
  }
  replaceChildren() {
    this.children = [];
  }
  remove() {
    if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this);
    this.parent = null;
  }
  setAttribute(name: string, value: string) {
    this.attributes.set(name, value);
    if (name === "hidden") this.hidden = true;
  }
  addEventListener(type: string, fn: () => void) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), fn]);
  }
  click() {
    this.clicks++;
    for (const fn of this.listeners.get("click") ?? []) fn();
  }
  find(pred: (e: FakeElement) => boolean): FakeElement | null {
    if (pred(this)) return this;
    for (const c of this.children) {
      const hit = c.find(pred);
      if (hit) return hit;
    }
    return null;
  }
}

function setup(opts: { installed: boolean; storage?: Record<string, string>; languages?: string[]; storageThrows?: boolean; address?: string }) {
  const body = new FakeElement("body");
  const moved = new FakeElement("main");
  moved.id = "moved";
  const notice = new FakeElement("section");
  notice.id = "notice";
  notice.hidden = true;
  body.append(moved, notice);
  const html = new FakeElement("html");
  const created: FakeElement[] = [];
  const replaced: string[] = [];
  const blobs: Array<{ url: string; content: string; type: string }> = [];
  const revoked: string[] = [];
  const timers: Array<() => void> = [];
  const doc = {
    title: "QRShare has moved",
    body,
    documentElement: html,
    getElementById: (id: string) => body.find((e) => e.id === id),
    createElement: (tag: string) => {
      const e = new FakeElement(tag);
      created.push(e);
      return e;
    },
  };
  const u = new URL(opts.address ?? "https://s-celles.github.io/QRShare/#/send/qr");
  const deps = {
    location: { pathname: u.pathname, search: u.search, hash: u.hash, replace: (t: string) => replaced.push(t) },
    navigator: { languages: opts.languages ?? ["en-US"] },
    matchMedia: (q: string) => ({ matches: opts.installed && q === "(display-mode: standalone)" }),
    document: doc,
    getStorage: (key: string) => {
      if (opts.storageThrows) throw new Error("blocked");
      return opts.storage?.[key] ?? null;
    },
    createBlobUrl: (content: string, type: string) => {
      const url = `blob:test/${blobs.length}`;
      blobs.push({ url, content, type });
      return url;
    },
    revokeBlobUrl: (url: string) => revoked.push(url),
    setTimeout: (fn: () => void) => {
      timers.push(fn);
    },
  } as unknown as PageDeps;
  runRedirectPage(deps);
  return { deps, doc, html, moved, notice, created, replaced, blobs, revoked, timers };
}

const CONTACTS = '[{"name":"Bob","fingerprint":"ff00","publicKeyJwk":{"kty":"EC"},"addedAt":1}]';

describe("redirect page entry (REQ-MOV-001, REQ-MOV-010)", () => {
  it("in a browser tab, replaces the location and touches nothing else", () => {
    const { replaced, moved, notice, created, html } = setup({ installed: false, address: "https://s-celles.github.io/QRShare/x?y=1#/scan" });
    expect(replaced).toEqual(["https://qrsharix.github.io/?y=1#/scan"]);
    expect(notice.hidden).toBe(true);
    expect(moved.hidden).toBe(false);
    expect(created).toEqual([]);
    expect(html.lang).toBe("");
  });

  it("in an installed app, shows the notice instead of navigating", () => {
    const { replaced, moved, notice, html, doc } = setup({ installed: true });
    expect(replaced).toEqual([]);
    expect(notice.hidden).toBe(false);
    expect(moved.hidden).toBe(true);
    expect(moved.attributes.get("hidden")).toBe("");
    expect(html.lang).toBe("en");
    expect(html.dir).toBe("ltr");
    expect(doc.title).toBe("QRShare has moved");
    const link = notice.find((e) => e.tagName === "a")!;
    expect(link.href).toBe("https://qrsharix.github.io/#/send/qr");
    expect(link.target).toBe("_blank");
    expect(link.rel).toBe("noopener");
    expect(notice.find((e) => e.id === "save-contacts")).toBeNull();
  });

  it("uses the stored language, right to left for Arabic (REQ-MOV-013)", () => {
    const { html, notice } = setup({ installed: true, storage: { "qrshare-locale": "ar" } });
    expect(html.lang).toBe("ar");
    expect(html.dir).toBe("rtl");
    expect(notice.find((e) => e.tagName === "h1")!.textContent).toBe("انتقل QRShare إلى عنوان جديد");
  });

  it("still shows the notice when storage is blocked", () => {
    const { notice, html } = setup({ installed: true, storageThrows: true, languages: ["fr-FR"] });
    expect(notice.hidden).toBe(false);
    expect(html.lang).toBe("fr");
    expect(notice.find((e) => e.id === "save-contacts")).toBeNull();
  });
});

describe("Save my contacts wiring (REQ-MOV-016)", () => {
  it("downloads the contacts file through a blob link, then revokes it", () => {
    const { notice, blobs, created, revoked, timers, doc } = setup({ installed: true, storage: { qrshare_trusted_contacts: CONTACTS } });
    const save = notice.find((e) => e.id === "save-contacts")!;
    expect(save.tagName).toBe("button");
    expect(save.type).toBe("button");
    expect(blobs).toEqual([]);

    save.click();
    expect(blobs.length).toBe(1);
    expect(blobs[0].type).toBe("application/json");
    expect(JSON.parse(blobs[0].content)).toEqual({ version: 1, qrshare_contacts: JSON.parse(CONTACTS) });
    const anchor = created.find((e) => e.tagName === "a" && e.download)!;
    expect(anchor.download).toBe("qrshare-contacts.json");
    expect(anchor.href).toBe(blobs[0].url);
    expect(anchor.clicks).toBe(1);
    expect(anchor.parent).toBeNull(); // removed from the body after the click
    expect(doc.body.children.includes(anchor)).toBe(false);

    expect(revoked).toEqual([]);
    timers.forEach((fn) => fn());
    expect(revoked).toEqual([blobs[0].url]);
  });
});
