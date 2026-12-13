import { signal } from "@preact/signals";
import { OpenInAppButton } from "./OpenInAppButton";
import { useRef, useEffect, useCallback } from "preact/hooks";
import { navigate, hashParams } from "../router";
import { WebRTCService } from "@/webrtc/service";
import { renderQRToDataURL } from "@/qr/renderer";
import { hashSha256 } from "@/crypto/hash";
import { ShareService } from "@/share/service";
import { TEXT_FILENAME } from "../shared-file";
import type { TransferMetadata, TransferProgress, BatchMetadata } from "@/webrtc/types";
import { TextResultView } from "./TextResultView";
import { TransferSummary } from "./TransferSummary";
import { FilePreview } from "./FilePreview";
import { SpeedGraph } from "./SpeedGraph";
import { buildRoomConfig } from "@/webrtc/settings";
import { enterCollab, shouldDisconnectOnUnmount, activeCollabService } from "@/collab/handoff";
import { t } from "../i18n";
import { ConnectionError } from "./ConnectionError";

const copyRoomIdFeedback = signal(false);

interface ReceivedFile {
  meta: TransferMetadata;
  url: string;
  /** Kept with its object URL: a strict CSP blocks fetch() on blob: URLs (REQ-REL-034). */
  blob: Blob;
  verified: boolean;
}

const shareService = new ShareService();

const roomIdQR = signal<string | null>(null);
const roomId = signal("");
const progress = signal<TransferProgress | null>(null);
const metadata = signal<TransferMetadata | null>(null);
const downloadUrl = signal<string | null>(null);
/** The received file behind downloadUrl, read directly instead of fetching the blob: URL. */
const downloadBlob = signal<Blob | null>(null);
const verified = signal(false);
const error = signal<string | null>(null);
const isWaiting = signal(false);
const isComplete = signal(false);
const batchTotal = signal(0);
const receivedFiles = signal<ReceivedFile[]>([]);
const receivedText = signal<string | null>(null);
const isReceivedText = signal(false);
const transferStartedAt = signal(0);
const transferDurationSec = signal(0);
const instantSpeedBytesPerSec = signal(0);
const speedHistory = signal<number[]>([]);

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function WebRTCReceiverView() {
  const serviceRef = useRef<WebRTCService | null>(null);

  const cleanup = useCallback(() => {
    if (shouldDisconnectOnUnmount(serviceRef.current, activeCollabService.value)) {
      serviceRef.current?.disconnect();
    }
    if (downloadUrl.value) URL.revokeObjectURL(downloadUrl.value);
    for (const f of receivedFiles.value) {
      URL.revokeObjectURL(f.url);
    }
    roomIdQR.value = null;
    roomId.value = "";
    progress.value = null;
    metadata.value = null;
    downloadUrl.value = null;
    downloadBlob.value = null;
    error.value = null;
    isWaiting.value = false;
    isComplete.value = false;
    batchTotal.value = 0;
    receivedFiles.value = [];
    receivedText.value = null;
    isReceivedText.value = false;
    transferStartedAt.value = 0;
    transferDurationSec.value = 0;
    instantSpeedBytesPerSec.value = 0;
    speedHistory.value = [];
    copyRoomIdFeedback.value = false;
  }, []);

  useEffect(() => cleanup, [cleanup]);

  const startReceiving = useCallback(async () => {
    const svc = new WebRTCService();
    serviceRef.current = svc;

    svc.onProgress((p) => {
      if (!transferStartedAt.value) transferStartedAt.value = Date.now();
      progress.value = p;
    });

    svc.onBatchStarted((batch: BatchMetadata) => {
      batchTotal.value = batch.totalFiles;
      console.log("[webrtc-receiver] Batch started:", batch);
    });

    svc.onFileReceived(async (meta, data) => {
      metadata.value = meta;

      // Verify SHA-256
      const hash = await hashSha256(data);
      const isVerified = toHex(hash) === meta.sha256;

      // Check if this is a raw text message
      if (meta.filename === TEXT_FILENAME) {
        verified.value = isVerified;
        isReceivedText.value = true;
        try {
          receivedText.value = new TextDecoder().decode(data);
        } catch {
          // Fallback to file download
          const blob = new Blob([data as BlobPart]);
          downloadBlob.value = blob;
          downloadUrl.value = URL.createObjectURL(blob);
          isReceivedText.value = false;
        }
        isComplete.value = true;
        isWaiting.value = false;
      } else if (batchTotal.value > 0) {
        // Multi-file: accumulate
        const blob = new Blob([data as BlobPart]);
        receivedFiles.value = [
          ...receivedFiles.value,
          { meta, url: URL.createObjectURL(blob), blob, verified: isVerified },
        ];
      } else {
        // Single file
        verified.value = isVerified;
        const blob = new Blob([data as BlobPart]);
        downloadBlob.value = blob;
        downloadUrl.value = URL.createObjectURL(blob);
        isComplete.value = true;
        isWaiting.value = false;
      }
    });

    svc.onBatchComplete(() => {
      transferDurationSec.value = transferStartedAt.value
        ? Math.max(0, (Date.now() - transferStartedAt.value) / 1000) : 0;
      isComplete.value = true;
      isWaiting.value = false;
    });

    try {
      error.value = null;
      console.log("[webrtc-receiver] Creating receiver...");
      const customRoomId = hashParams.value.get("room") || hashParams.value.get("offer") || hashParams.value.get("peer") || undefined;
      const result = await svc.createReceiver(buildRoomConfig(), customRoomId);
      console.log("[webrtc-receiver] Room created, ID:", result.roomId);
      roomId.value = result.roomId;
      isWaiting.value = true;

      // Render room ID as QR code
      const roomIdBytes = new TextEncoder().encode(result.roomId);
      roomIdQR.value = renderQRToDataURL(roomIdBytes, "balanced");
    } catch (err) {
      console.error("[webrtc-receiver] Error:", err);
      error.value = err instanceof Error ? err.message : String(err);
    }
  }, []);

  useEffect(() => {
    if (hashParams.value.get("room") || hashParams.value.get("offer") || hashParams.value.get("peer")) {
      // Small delay to ensure cleanup has run if this is a re-mount, though typically not needed
      const timer = setTimeout(() => {
        void startReceiving();
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [hashParams.value, startReceiving]);

  const code = serviceRef.current?.getConfirmationCode() || "";
  const state = serviceRef.current?.state.value || "idle";
  // Subscribe to the peer's collaborative-start signal.
  const collabWanted = serviceRef.current?.collabRequested.value ?? false;

  useEffect(() => {
    if (collabWanted && serviceRef.current) {
      enterCollab(serviceRef.current, roomId.value, false);
    }
  }, [collabWanted]);
  const pct = progress.value
    ? Math.round(
        (progress.value.bytesSent / progress.value.totalBytes) * 100,
      )
    : 0;

  const lastProgressRef = useRef<{ time: number; bytes: number }>({ time: Date.now(), bytes: 0 });

  useEffect(() => {
    if (!progress.value) {
      instantSpeedBytesPerSec.value = 0;
      speedHistory.value = [];
      lastProgressRef.current = { time: Date.now(), bytes: 0 };
      return;
    }
    const now = Date.now();
    const timeDiff = (now - lastProgressRef.current.time) / 1000;
    const isFinished = progress.value.bytesSent === progress.value.totalBytes;
    
    if (timeDiff >= 0.1 || (isFinished && timeDiff > 0)) {
      const bytesDiff = progress.value.bytesSent - lastProgressRef.current.bytes;
      const instSpeed = bytesDiff > 0 ? bytesDiff / timeDiff : 0;
      instantSpeedBytesPerSec.value = instSpeed;
      speedHistory.value = [...speedHistory.value.slice(-60), instSpeed];
      lastProgressRef.current = { time: now, bytes: progress.value.bytesSent };
    }
  }, [progress.value]);

  const formatSpeed = (bps: number): string => {
    if (bps >= 1024 * 1024) return `${(bps / (1024 * 1024)).toFixed(1)} MB/s`;
    if (bps >= 1024) return `${(bps / 1024).toFixed(1)} KB/s`;
    return `${bps.toFixed(0)} B/s`;
  };

  return (
    <section aria-label={t("webrtcReceiver.section")}>
      <div class="view-header">
        <button
          onClick={() => {
            cleanup();
            navigate("/");
          }}
          aria-label={t("common.backToHome")}
        >
          {"\u2190 " + t("common.back")}
        </button>
        <h2>{t("webrtcReceiver.heading")}</h2>
      </div>

      {(error.value || serviceRef.current?.diagnosis.value) && (
        <ConnectionError
          diagnosis={serviceRef.current?.diagnosis.value ?? null}
          fallback={error.value}
        />
      )}

      {!isWaiting.value && !isComplete.value && (
        <div class="receiver-setup">
          <p>
            {t("webrtcReceiver.setupText")}
          </p>
          <button class="start-btn" onClick={startReceiving} aria-label={t("webrtcReceiver.startReceivingAria")}>
            {t("webrtcReceiver.startReceiving")}
          </button>
        </div>
      )}

      {isWaiting.value && state === "waiting" && (
        <div class="webrtc-waiting">
          <h3>{t("webrtcReceiver.waitingForSender")}</h3>
          {roomIdQR.value && !hashParams.value.get("offer") && !hashParams.value.get("room") && !hashParams.value.get("peer") && (
            <div class="qr-display">
              <img
                src={roomIdQR.value}
                alt={t("webrtcReceiver.roomIdQRAlt")}
                class="qr-image"
              />
            </div>
          )}
          
          {!hashParams.value.get("offer") && !hashParams.value.get("room") && !hashParams.value.get("peer") && (
            <>
              <p class="peer-id-text">
                {t("webrtcReceiver.roomIdLabel")} <code>{roomId.value}</code>
              </p>
              <p>{t("webrtcReceiver.showQR")}</p>
            </>
          )}
          <div class="share-actions">
            <button
              class="copy-btn"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(roomId.value);
                  copyRoomIdFeedback.value = true;
                  setTimeout(() => { copyRoomIdFeedback.value = false; }, 2000);
                } catch { /* clipboard not available */ }
              }}
              aria-label={t("webrtcReceiver.copyRoomId")}
            >
              {copyRoomIdFeedback.value ? t("webrtcReceiver.copied") : t("webrtcReceiver.copyRoomId")}
            </button>
            {shareService.isShareSupported() && (
              <button
                class="start-btn share-action"
                onClick={() => {
                  navigator.share({ title: "QRShare", text: roomId.value }).catch(() => {});
                }}
                aria-label={t("webrtcReceiver.shareRoomId")}
              >
                {t("webrtcReceiver.shareRoomId")}
              </button>
            )}
          </div>
        </div>
      )}

      {state === "connecting" && (
        <div class="webrtc-connect">
          <p>{t("webrtcReceiver.connecting")}</p>
        </div>
      )}

      {state === "confirming" && (
        <div class="webrtc-confirm">
          {serviceRef.current?.activeStrategy.value && (
            <p class="settings-hint">{t("webrtcReceiver.connectedVia", { strategy: serviceRef.current.activeStrategy.value })}</p>
          )}
          <h3>{t("webrtcReceiver.confirmationCode")}</h3>
          <p class="confirmation-code" aria-label={t("webrtcReceiver.confirmationCodeAria")}>
            {code}
          </p>
          <p>
            {t("webrtcReceiver.verifyCode")}
          </p>
          <button
            class="start-btn"
            onClick={() => {
              if (serviceRef.current) {
                enterCollab(serviceRef.current, roomId.value, true);
              }
            }}
            aria-label={t("collab.start")}
          >
            {t("collab.start")}
          </button>
        </div>
      )}

      {state === "transferring" && progress.value && (
        <div class="webrtc-transfer">
          <h3>{batchTotal.value > 1 ? t("webrtcReceiver.receivingFileOf", { current: receivedFiles.value.length + 1, total: batchTotal.value }) : t("webrtcReceiver.receiving")}</h3>
          {metadata.value && <p>{t("webrtcReceiver.fileLabel", { filename: metadata.value.filename })}</p>}
          <div
            class="progress-bar"
            role="progressbar"
            aria-valuenow={pct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={t("webrtcReceiver.receptionProgress")}
          >
            <div class="progress-fill" style={{ width: `${pct}%` }} />
          </div>
          <div class="transfer-stats" aria-live="polite">
            <div class="stat">
              <span class="stat-label">{t("webrtcReceiver.progress") || "Progress"}</span>
              <span class="stat-value">{pct}%</span>
            </div>
            <div class="stat">
              <span class="stat-label">{t("receiver.downloaded")}</span>
              <span class="stat-value">
                {(progress.value.bytesSent / 1024).toFixed(1)} KB / {(progress.value.totalBytes / 1024).toFixed(1)} KB
              </span>
            </div>
            <div class="stat">
              <span class="stat-label">{t("webrtcReceiver.speed") || "Avg Speed"}</span>
              <span class="stat-value">
                {formatSpeed(progress.value.speedBytesPerSec)}
              </span>
            </div>
            <div class="stat">
              <span class="stat-label">{t("receiver.instantSpeed")}</span>
              <span class="stat-value">
                {formatSpeed(instantSpeedBytesPerSec.value)}
              </span>
            </div>
          </div>
          
          {speedHistory.value.length > 0 && (
            <SpeedGraph history={speedHistory.value} maxSpeed={Math.max(progress.value.speedBytesPerSec * 2, 1024)} />
          )}
        </div>
      )}

      {isComplete.value && receivedFiles.value.length > 0 && (
        <div class="receiver-complete">
          <h3>{t("webrtcReceiver.transferComplete")}</h3>
          <TransferSummary
            bytes={receivedFiles.value.reduce((sum, file) => sum + file.meta.fileSize, 0)}
            durationSec={transferDurationSec.value}
            speedBytesPerSec={transferDurationSec.value > 0 ? receivedFiles.value.reduce((sum, file) => sum + file.meta.fileSize, 0) / transferDurationSec.value : 0}
            detail={`${receivedFiles.value.length} ${t("transfer.files")}`}
          />
          <p><strong>{t("webrtcReceiver.filesReceived", { count: receivedFiles.value.length })}</strong></p>
          <div class="file-list">
            {receivedFiles.value.map((f) => (
              <div class="file-list-item" key={f.meta.sha256}>
                <div>
                  <span class="file-list-name">{f.meta.filename}</span>
                  <span class="file-list-size"> ({(f.meta.fileSize / 1024).toFixed(1)} KB)</span>
                  {f.verified ? (
                    <span class="verified"> {t("common.verified")}</span>
                  ) : (
                    <span class="not-verified"> {t("common.hashMismatch")}</span>
                  )}
                </div>
                <FilePreview url={f.url} blob={f.blob} filename={f.meta.filename} mimeType={f.meta.mimeType} />
                <a href={f.url} download={f.meta.filename} class="download-btn">
                  {t("common.download")}
                </a>
              </div>
            ))}
          </div>
          <button
            onClick={() => {
              cleanup();
              isComplete.value = false;
            }}
            aria-label={t("webrtcReceiver.receiveMoreAria")}
          >
            {t("webrtcReceiver.receiveAnother")}
          </button>
        </div>
      )}

      {isComplete.value && receivedFiles.value.length === 0 && metadata.value && (
        <div class="receiver-complete">
          <h3>{t("webrtcReceiver.transferComplete")}</h3>
          <TransferSummary
            bytes={metadata.value.fileSize}
            durationSec={transferDurationSec.value}
            speedBytesPerSec={transferDurationSec.value > 0 ? metadata.value.fileSize / transferDurationSec.value : 0}
          />
          <div class="file-info">
            <p>
              <strong>{t("webrtcReceiver.integrity")}</strong>{" "}
              {verified.value ? (
                <span class="verified">{t("common.verified")}</span>
              ) : (
                <span class="not-verified">
                  {t("common.hashMismatch")}
                </span>
              )}
            </p>
          </div>
          {isReceivedText.value && receivedText.value != null ? (
            <TextResultView text={receivedText.value} filename={metadata.value.filename} />
          ) : (
            <>
              <div class="file-info">
                <p>
                  <strong>{t("receiver.fileLabel")}</strong> {metadata.value.filename}
                </p>
                <p>
                  <strong>{t("receiver.sizeLabel")}</strong>{" "}
                  {(metadata.value.fileSize / 1024).toFixed(1)} KB
                </p>
                <p>
                  <strong>{t("webrtcReceiver.sha256")}</strong>{" "}
                  <code>{metadata.value.sha256.slice(0, 16)}...</code>
                </p>
              </div>
              {downloadUrl.value && downloadBlob.value && (
                <>
                  <FilePreview url={downloadUrl.value} blob={downloadBlob.value} filename={metadata.value.filename} mimeType={metadata.value.mimeType} />
                  <a
                    href={downloadUrl.value}
                    download={metadata.value.filename}
                    class="download-btn"
                  >
                    {t("webrtcReceiver.downloadFile", { filename: metadata.value.filename })}
                  </a>
                  <OpenInAppButton blob={downloadBlob.value} filename={metadata.value.filename} mimeType={metadata.value.mimeType} />
                  {shareService.isShareSupported() && (
                    <button
                      class="start-btn"
                      style={{ marginTop: "0.5rem" }}
                      onClick={async () => {
                        const blob = downloadBlob.value;
                        if (!blob) return;
                        const file = new File([blob], metadata.value!.filename, { type: blob.type });
                        const result = await shareService.shareFile(file);
                        if (result.kind === "unsupported") error.value = t("share.unsupported");
                        else if (result.kind === "cancelled") error.value = t("share.cancelled");
                        else error.value = null;
                      }}
                    >
                      {t("common.share")}
                    </button>
                  )}
                </>
              )}
            </>
          )}
          <button
            onClick={() => {
              cleanup();
              isComplete.value = false;
            }}
            aria-label={t("webrtcReceiver.receiveAnotherAria")}
          >
            {t("webrtcReceiver.receiveAnother")}
          </button>
        </div>
      )}
    </section>
  );
}
