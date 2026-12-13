import { render } from "preact";
import { App } from "./ui/App";
import { t } from "./ui/i18n";
import { registerServiceWorker } from "./sw-register";

const root = document.getElementById("app");
if (root) {
  render(<App />, root);
}

/** Offer to reload when a new version has been installed, as Progressive Web Office does. */
function showUpdateBanner(): void {
  if (document.querySelector(".update-banner")) return;
  const banner = document.createElement("div");
  banner.className = "update-banner";
  banner.setAttribute("role", "status");
  const text = document.createElement("span");
  text.textContent = t("pwa.update");
  const reload = document.createElement("button");
  reload.type = "button";
  reload.className = "primary";
  reload.textContent = t("common.reload");
  reload.addEventListener("click", () => location.reload());
  const later = document.createElement("button");
  later.type = "button";
  later.textContent = t("common.later");
  later.addEventListener("click", () => banner.remove());
  banner.append(text, reload, later);
  document.body.append(banner);
}

// Service worker: only on http(s); a failed registration only loses offline caching
// (REQ-REL-042, REQ-REL-043). The update banner follows REQ-PLT-007..009.
window.addEventListener("load", () => {
  void registerServiceWorker({ onUpdateActivated: showUpdateBanner });
});
