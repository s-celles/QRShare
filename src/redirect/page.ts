/**
 * Logic of the legacy redirect page, with every browser global injected so that it is
 * tested with stubs (src/redirect/main.ts passes the real ones).
 *
 * - In a browser tab: replace the location with the same screen at the new address
 *   (REQ-MOV-001), keeping the query and the fragment. Nothing else is done.
 * - In an installed copy: show the notice instead (REQ-MOV-010..016); a cross-origin
 *   navigation would leave the app's scope and end in an in-app browser frame.
 *
 * Registers no service worker (REQ-MOV-026), sends nothing anywhere and logs nothing
 * (REQ-MOV-008). The notice is built with textContent only (no HTML strings).
 */
import { isInstalledApp } from "./display";
import { CONTACTS_FILE_NAME, CONTACTS_STORAGE_KEY, contactsExportJson } from "./export";
import { MESSAGES, pickLocale } from "./messages";
import { redirectTarget } from "./target";

export interface PageDeps {
  location: Pick<Location, "pathname" | "search" | "hash" | "replace">;
  navigator: { languages?: readonly string[]; standalone?: boolean };
  matchMedia: (query: string) => { matches: boolean };
  document: Pick<Document, "documentElement" | "body" | "getElementById" | "createElement" | "title">;
  /** localStorage.getItem; may throw when storage is blocked. */
  getStorage: (key: string) => string | null;
  createBlobUrl: (content: string, type: string) => string;
  revokeBlobUrl: (url: string) => void;
  setTimeout: (fn: () => void, ms: number) => unknown;
}

export function runRedirectPage(d: PageDeps): void {
  const target = redirectTarget(d.location);
  if (isInstalledApp(d.matchMedia, d.navigator)) showNotice(d, target);
  else d.location.replace(target);
}

/** Storage may be blocked (privacy settings, storage partitioning): never throw. */
function readStorage(d: PageDeps, key: string): string | null {
  try {
    return d.getStorage(key);
  } catch {
    return null;
  }
}

/** Download a text file through a blob URL and <a download> (the app's save-blob pattern). */
function download(d: PageDeps, content: string, name: string, type: string): void {
  const url = d.createBlobUrl(content, type);
  const a = d.document.createElement("a");
  a.href = url;
  a.download = name;
  a.rel = "noopener";
  d.document.body.append(a);
  a.click();
  a.remove();
  d.setTimeout(() => d.revokeBlobUrl(url), 60_000);
}

function showNotice(d: PageDeps, target: string): void {
  const doc = d.document;
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text?: string, className?: string): HTMLElementTagNameMap[K] => {
    const node = doc.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  };

  const locale = pickLocale(readStorage(d, "qrshare-locale"), d.navigator.languages);
  const m = MESSAGES[locale];
  doc.documentElement.lang = locale;
  doc.documentElement.dir = locale === "ar" ? "rtl" : "ltr";
  doc.title = m.title;

  const notice = doc.getElementById("notice");
  if (!notice) return;
  notice.replaceChildren();

  const open = el("a", m.open, "button");
  open.href = target;
  open.target = "_blank";
  open.rel = "noopener";
  const actions = el("div", undefined, "actions");
  actions.append(open);

  notice.append(el("h1", m.title), el("p", m.moved), el("p", m.noUpdates), actions, el("p", m.reinstall));
  notice.append(el("p", m.dataStays, "muted"), el("p", m.identity, "muted"), el("p", m.clearDataWarning, "warning"));

  const contacts = contactsExportJson(readStorage(d, CONTACTS_STORAGE_KEY));
  if (contacts !== null) {
    const save = el("button", m.saveContacts, "button secondary");
    save.type = "button";
    save.id = "save-contacts";
    save.addEventListener("click", () => download(d, contacts, CONTACTS_FILE_NAME, "application/json"));
    const saveRow = el("div", undefined, "actions");
    saveRow.append(save);
    notice.append(saveRow, el("p", m.importHint, "muted"));
  }

  doc.getElementById("moved")?.setAttribute("hidden", "");
  notice.hidden = false;
}
