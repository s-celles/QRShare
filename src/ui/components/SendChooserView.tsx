import { signal } from "@preact/signals";
import { useEffect, useMemo, useState } from "preact/hooks";
import { hashParams, navigate } from "../router";
import { pendingFile, pendingText } from "../shared-file";
import {
  allowedSendModes,
  describeAudioOption,
  detectCamera,
  formatDuration,
  parseSendPolicy,
  payloadSize,
  recommendSendMode,
  recommendSendModeForSize,
  autoChooseMode,
  type SendMode,
} from "../send-policy";
import { HANDOFF_MODES, receiveFromOpener, type WindowLike } from "@/share/handoff";
import { FRAGMENT_MAX_BYTES, parseSendPayload, withoutPayloadParams, type SendPayloadError } from "@/share/fragment";
import { takeSharedFile } from "@/share/shared-target";
import { t } from "../i18n";

const MODE_ROUTES: Record<SendMode, "/create" | "/send/qr" | "/send/cimbar" | "/send/audio" | "/send/webrtc" | "/send/share"> = {
  "static-qr": "/create",
  "animated-qr": "/send/qr",
  cimbar: "/send/cimbar",
  audio: "/send/audio",
  webrtc: "/send/webrtc",
  share: "/send/share",
};

/** A file handed over by the share target or another application (REQ-HANDOFF-001/002). */
const incomingFile = signal<File | null>(null);
const incomingOrigin = signal<string | null>(null);
const waiting = signal<"idle" | "waiting" | "timeout">("idle");
/** Text read from `data=` / `text=` once the address has been cleaned (REQ-HANDOFF-021). */
const incomingText = signal<string | null>(null);
/** Why an address payload was rejected (REQ-HANDOFF-020). */
const payloadError = signal<SendPayloadError | null>(null);

const formatSize = (bytes: number): string =>
  bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

export function SendChooserView() {
  const params = hashParams.value;
  // The payload is still in the address until the effect below has read it and cleaned it.
  const reading = params.has("data") || params.has("text");
  const data = incomingText.value ?? "";
  const error = payloadError.value;
  const policy = parseSendPolicy(params.get("policy"));
  const handoff = params.get("handoff") === "1";
  // REQ-HANDOFF-006: an application may ask for a send mode (e.g. animated QR) and skip the choice.
  const askedMode = HANDOFF_MODES.find((m) => m === params.get("mode"));
  const shared = params.get("shared") === "1";
  const file = incomingFile.value;
  // Audio is recommended only when this device has no camera (REQ-AUD-003).
  const [cameraAvailable, setCameraAvailable] = useState<boolean | undefined>(undefined);
  useEffect(() => {
    void detectCamera().then(setCameraAvailable);
  }, []);

  // An address payload stays on screen until a mode is chosen or the user leaves (REQ-HANDOFF-022).
  // A file not sent is dropped too, so that a later visit (with `mode=`) can never send it by mistake.
  useEffect(
    () => () => {
      incomingText.value = null;
      payloadError.value = null;
      incomingFile.value = null;
      incomingOrigin.value = null;
    },
    [],
  );

  // REQ-HANDOFF-009..021: read a payload from the address, then remove it from the address bar and
  // the current history entry. Runs before the shared/handoff effect, so that a file handed over later wins.
  useEffect(() => {
    if (!params.has("data") && !params.has("text")) return;
    // The raw query still holds the percent-encoding, to reject non-UTF-8 file data (REQ-HANDOFF-018).
    const hash = location.hash;
    const rawQuery = hash.includes("?") ? hash.slice(hash.indexOf("?") + 1) : "";
    const result = parseSendPayload(params, { rawQuery });
    incomingText.value = result.kind === "text" ? result.text : null;
    payloadError.value = result.kind === "error" ? result.error : null;
    // The address payload replaces any file left over from an earlier visit, so that a `mode`
    // shortcut never sends that file instead. The caller of an address cannot be known or
    // verified: no "Received from …" (REQ-HANDOFF-025).
    incomingFile.value = result.kind === "file" ? result.file : null;
    incomingOrigin.value = null;
    const query = withoutPayloadParams(params).toString();
    history.replaceState(history.state, "", `${location.pathname}${location.search}#/send${query ? `?${query}` : ""}`);
    hashParams.value = new URLSearchParams(query);
  }, [params]);

  useEffect(() => {
    if (shared) {
      void takeSharedFile().then((f) => {
        if (f) {
          incomingFile.value = f;
          payloadError.value = null;
        }
      });
    } else if (handoff && !incomingFile.value) {
      waiting.value = "waiting";
      void receiveFromOpener(window as unknown as WindowLike).then((result) => {
        if (!result) {
          waiting.value = "timeout";
          return;
        }
        waiting.value = "idle";
        incomingFile.value = result.file;
        incomingOrigin.value = result.origin;
        payloadError.value = null;
      });
    }
  }, [shared, handoff]);

  const size = file ? file.size : payloadSize(data);
  const recommended = file
    ? recommendSendModeForSize(size, policy, false, cameraAvailable)
    : recommendSendMode(data, policy, cameraAvailable);
  // A single static QR code carries text only; audio only up to its size limit.
  const modes = useMemo(
    () => allowedSendModes(policy, size).filter((mode) => !file || mode !== "static-qr"),
    [policy, file, size],
  );
  const audio = describeAudioOption(size);
  const describe = (mode: SendMode): string => {
    if (mode === recommended) return t("sendChooser.recommended");
    if (mode === "audio") {
      return t(audio.suitable ? "sendChooser.audioSuitable" : "sendChooser.audioSlow", {
        duration: formatDuration(audio.estimatedSec),
      });
    }
    return t(`sendChooser.${mode}Desc`);
  };

  const choose = async (mode: SendMode) => {
    if (file) {
      pendingFile.value = { buffer: await file.arrayBuffer(), filename: file.name, isText: file.type.startsWith("text/"), mimeType: file.type || undefined };
      incomingFile.value = null;
      incomingOrigin.value = null;
      incomingText.value = null;
    } else if (data) {
      pendingText.value = data;
      incomingText.value = null;
    } else {
      return;
    }
    navigate(MODE_ROUTES[mode]);
  };

  useEffect(() => {
    const mode = autoChooseMode({ reading, hasFile: !!file, error, askedMode, modes });
    if (mode) void choose(mode);
  }, [reading, file, error, askedMode]);

  const hasPayload = !!file || !!data;

  return (
    <section aria-label={t("sendChooser.section")}>
      <div class="view-header">
        <button onClick={() => navigate("/")} aria-label={t("common.backToHome")}>
          ← {t("common.back")}
        </button>
        <h2>{t("sendChooser.heading")}</h2>
      </div>

      {reading ? null : error ? (
        <div class="error-msg" role="alert">
          {t(`sendChooser.payload.${error}`, { max: formatSize(FRAGMENT_MAX_BYTES) })}
        </div>
      ) : !hasPayload ? (
        waiting.value === "waiting" ? (
          <p role="status">{t("sendChooser.waitingForApp")}</p>
        ) : waiting.value === "timeout" ? (
          <div class="error-msg" role="alert">{t("sendChooser.handoffTimeout")}</div>
        ) : shared ? (
          <p role="status">{t("sendChooser.loadingShared")}</p>
        ) : (
          <div class="error-msg" role="alert">{t("sendChooser.missingData")}</div>
        )
      ) : (
        <div class="creator-content">
          {file ? (
            <p>{t("sendChooser.fileSummary", { name: file.name, size: formatSize(file.size) })}</p>
          ) : (
            <p>{t("sendChooser.summary", { size })}</p>
          )}
          {incomingOrigin.value && (
            <p class="settings-hint">{t("sendChooser.fromApp", { origin: incomingOrigin.value })}</p>
          )}
          <p class="settings-hint">
            {policy === "airgap"
              ? t("sendChooser.airgapGuaranteed")
              : policy === "prefer-airgap"
                ? t("sendChooser.airgapPreferred")
                : t("sendChooser.anyPolicy")}
          </p>
          <div class="mode-grid" role="group" aria-label={t("sendChooser.modes")}>
            {modes.map((mode) => (
              <button
                class="mode-btn"
                onClick={() => void choose(mode)}
                aria-label={t(`sendChooser.${mode}`)}
              >
                <span class="mode-label">{t(`sendChooser.${mode}`)}</span>
                <span class="mode-desc">{describe(mode)}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
