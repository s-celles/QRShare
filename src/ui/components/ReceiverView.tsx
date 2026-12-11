import { signal } from "@preact/signals";
import { OpenInAppButton } from "./OpenInAppButton";
import { useRef, useEffect, useCallback } from "preact/hooks";
import { navigate, hashParams } from "../router";
import { ShareService } from "@/share/service";
import { isZipBundle, unbundleFiles } from "@/zip/bundle";
import type { DecodeWorkerInput, DecodeWorkerOutput } from "@/workers/types";
import { isEncryptedPayload, decryptPayload, decryptPayloadECDH } from "@/crypto/encryption";
import { getLocalIdentity } from "@/crypto/identity";
import { getContacts } from "@/crypto/contacts";
import { EncryptedUnlockCard } from "./EncryptedUnlockCard";
import { TextResultView } from "./TextResultView";
import { TransferSummary } from "./TransferSummary";
import { FilePreview } from "./FilePreview";
import { SpeedGraph } from "./SpeedGraph";
import { t } from "../i18n";
import { assetUrl } from "@/asset-url";

interface ReceivedFile {
  name: string;
  size: number;
  url: string;
  /** Kept with its object URL: a strict CSP blocks fetch() on blob: URLs (REQ-REL-034). */
  blob: Blob;
}

const shareService = new ShareService();

const uniqueSymbols = signal(0);
const neededSymbols = signal(0);
const scannedFrames = signal(0);
const filename = signal("");
const receivedFileSize = signal(0);
const receivedSha256 = signal("");
const verified = signal(false);
const isScanning = signal(false);
const isComplete = signal(false);
const error = signal<string | null>(null);
const downloadUrl = signal<string | null>(null);
/** The received file behind downloadUrl, read directly instead of fetching the blob: URL. */
const downloadBlob = signal<Blob | null>(null);
const cameraError = signal<string | null>(null);
const receivedFiles = signal<ReceivedFile[]>([]);
const receivedText = signal<string | null>(null);
const isTextContent = signal(false);
const scanStartTime = signal(0);
const transferDurationSec = signal(0);
const transferSpeedBytesPerSec = signal(0); // Average speed
const instantSpeedBytesPerSec = signal(0); // Instant speed
const speedHistory = signal<number[]>([]);
const rawEncryptedBuffer = signal<ArrayBuffer | null>(null);

function processFilePayload(fileBuffer: ArrayBuffer, name: string, isText: boolean) {
  if (isText) {
    try {
      receivedText.value = new TextDecoder().decode(fileBuffer);
    } catch {
      const blob = new Blob([fileBuffer]);
      downloadBlob.value = blob;
      downloadUrl.value = URL.createObjectURL(blob);
    }
  } else if (isZipBundle(name)) {
    try {
      const entries = unbundleFiles(new Uint8Array(fileBuffer));
      const files: ReceivedFile[] = entries.map((entry) => {
        const blob = new Blob([entry.data as BlobPart]);
        return {
          name: entry.name,
          size: entry.data.length,
          url: URL.createObjectURL(blob),
          blob,
        };
      });
      receivedFiles.value = files;
    } catch {
      error.value = t("receiver.extractError");
    }
  } else {
    const blob = new Blob([fileBuffer]);
    downloadBlob.value = blob;
    downloadUrl.value = URL.createObjectURL(blob);
  }
}

export function ReceiverView() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const workerRef = useRef<Worker | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const animFrameRef = useRef<number>(0);

  const cleanup = useCallback(() => {
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = 0;
    }
    if (workerRef.current) {
      workerRef.current.postMessage({ type: "stop" } satisfies DecodeWorkerInput);
      workerRef.current.terminate();
      workerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (downloadUrl.value) {
      URL.revokeObjectURL(downloadUrl.value);
      downloadUrl.value = null;
    }
    downloadBlob.value = null;
    for (const f of receivedFiles.value) {
      URL.revokeObjectURL(f.url);
    }
    receivedFiles.value = [];
    receivedText.value = null;
    rawEncryptedBuffer.value = null;
    isTextContent.value = false;
    isScanning.value = false;
    speedHistory.value = [];
    instantSpeedBytesPerSec.value = 0;
  }, []);

  const handleUnlockEncryptedFile = async (password: string) => {
    if (!rawEncryptedBuffer.value) return;
    const decryptedBytes = await decryptPayload(new Uint8Array(rawEncryptedBuffer.value), password);
    const decryptedBuffer = decryptedBytes.buffer.slice(
      decryptedBytes.byteOffset,
      decryptedBytes.byteOffset + decryptedBytes.byteLength,
    ) as ArrayBuffer;
    rawEncryptedBuffer.value = null;
    processFilePayload(decryptedBuffer, filename.value, isTextContent.value);
  };

  useEffect(() => cleanup, [cleanup]);

  const startScanning = useCallback(async () => {
    error.value = null;
    cameraError.value = null;
    isComplete.value = false;
    uniqueSymbols.value = 0;
    neededSymbols.value = 0;
    scannedFrames.value = 0;
    scanStartTime.value = Date.now();
    transferDurationSec.value = 0;
    transferSpeedBytesPerSec.value = 0;
    instantSpeedBytesPerSec.value = 0;
    speedHistory.value = [];
    
    let lastTime = Date.now();
    let lastSymbols = 0;

    const speedInterval = setInterval(() => {
      if (!isScanning.value || neededSymbols.value === 0 || receivedFileSize.value === 0) return;
      const now = Date.now();
      const timeDiff = (now - lastTime) / 1000;
      if (timeDiff >= 0.5) {
        // Use scannedFrames instead of uniqueSymbols for a smooth speed reflecting optical transfer rate
        const frameDiff = scannedFrames.value - lastSymbols;
        const bytesPerFrame = receivedFileSize.value / neededSymbols.value;
        const instSpeed = (frameDiff * bytesPerFrame) / timeDiff;
        instantSpeedBytesPerSec.value = instSpeed;
        speedHistory.value = [...speedHistory.value.slice(-60), instSpeed]; // Keep last 30s
        lastTime = now;
        lastSymbols = scannedFrames.value;
      }
    }, 500);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: "environment",
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      });
      streamRef.current = stream;

      const workerUrl = assetUrl("decode-worker.js");
      const worker = new Worker(workerUrl, { type: "module" });
      workerRef.current = worker;

      worker.onerror = (e) => {
        error.value = `Worker error: ${e.message || "failed to load"}`;
        isScanning.value = false;
      };

      worker.onmessage = (e: MessageEvent<DecodeWorkerOutput>) => {
        const msg = e.data;
        switch (msg.type) {
          case "progress":
            uniqueSymbols.value = msg.uniqueSymbols;
            neededSymbols.value = msg.neededSymbols;
            scannedFrames.value = msg.scannedFrames;
            break;
          case "metadata":
            filename.value = msg.filename;
            receivedFileSize.value = msg.fileSize;
            break;
          case "complete": {
            transferDurationSec.value = Math.max(0, (Date.now() - scanStartTime.value) / 1000);
            transferSpeedBytesPerSec.value = transferDurationSec.value > 0
              ? msg.file.byteLength / transferDurationSec.value : 0;
            isComplete.value = true;
            isScanning.value = false;
            receivedSha256.value = msg.sha256;
            verified.value = msg.verified;
            isTextContent.value = msg.isText;

            if (isEncryptedPayload(new Uint8Array(msg.file))) {
              const fileBytes = new Uint8Array(msg.file);
              if (fileBytes[4] === 2) {
                // ECDH (Contact) Encrypted Payload
                void (async () => {
                  try {
                    const me = await getLocalIdentity();
                    if (!me.ecdhPrivateKeyJwk) throw new Error("Local ECDH key missing");
                    const decryptedBytes = await decryptPayloadECDH(
                      fileBytes,
                      me.ecdhPrivateKeyJwk,
                      async (fingerprint) => {
                        const contacts = getContacts();
                        const target = contacts.find(c => c.fingerprint === fingerprint);
                        return target?.ecdhPublicKeyJwk || null;
                      }
                    );
                    const decryptedBuffer = decryptedBytes.buffer.slice(
                      decryptedBytes.byteOffset,
                      decryptedBytes.byteOffset + decryptedBytes.byteLength,
                    ) as ArrayBuffer;
                    processFilePayload(decryptedBuffer, msg.filename, msg.isText);
                  } catch (err) {
                    error.value = "E2EE Decryption Failed: " + (err instanceof Error ? err.message : String(err));
                  }
                })();
              } else {
                // Password Encrypted Payload
                rawEncryptedBuffer.value = msg.file;
              }
            } else {
              processFilePayload(msg.file, msg.filename, msg.isText);
            }

            // Stop camera
            clearInterval(speedInterval);
            if (streamRef.current) {
              streamRef.current.getTracks().forEach((t) => t.stop());
            }
            break;
          }
          case "error":
            error.value = msg.message;
            break;
        }
      };

      // Set scanning true first so the video element renders in the DOM
      isScanning.value = true;

      // Wait a frame for Preact to render the video element
      await new Promise((r) => requestAnimationFrame(r));

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      captureFrames();
    } catch (err) {
      cameraError.value = t("common.cameraAccessDenied");
    }
  }, []);

  useEffect(() => {
    if (hashParams.value.get("autostart") === "1") void startScanning();
  }, [startScanning]);

  const captureFrames = useCallback(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !workerRef.current) return;

    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;

    const tick = () => {
      if (!isScanning.value) return;

      // Skip frames until video stream is producing real dimensions
      if (video.videoWidth === 0 || video.videoHeight === 0) {
        animFrameRef.current = requestAnimationFrame(tick);
        return;
      }

      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      ctx.drawImage(video, 0, 0);
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);

      workerRef.current?.postMessage({
        type: "frame",
        imageData,
      } satisfies DecodeWorkerInput);

      animFrameRef.current = requestAnimationFrame(tick);
    };

    animFrameRef.current = requestAnimationFrame(tick);
  }, []);

  const progress =
    neededSymbols.value > 0
      ? Math.min(100, (uniqueSymbols.value / neededSymbols.value) * 100)
      : 0;

  const elapsedSec = isScanning.value
    ? (Date.now() - scanStartTime.value) / 1000
    : 0;
  const bytesReceived =
    neededSymbols.value > 0
      ? Math.min(1, scannedFrames.value / neededSymbols.value) * receivedFileSize.value
      : 0;
  const speedBytesPerSec = elapsedSec > 0 ? bytesReceived / elapsedSec : 0;

  const formatSpeed = (bps: number): string => {
    if (bps >= 1024 * 1024) return `${(bps / (1024 * 1024)).toFixed(1)} MB/s`;
    if (bps >= 1024) return `${(bps / 1024).toFixed(1)} KB/s`;
    return `${bps.toFixed(0)} B/s`;
  };

  return (
    <section aria-label={t("receiver.section")}>
      <div class="view-header">
        <button onClick={() => { cleanup(); navigate("/"); }} aria-label={t("common.backToHome")}>
          {"\u2190 " + t("common.back")}
        </button>
        <h2>{t("receiver.heading")}</h2>
      </div>

      {cameraError.value && (
        <div class="error-msg" role="alert">
          {cameraError.value}
        </div>
      )}

      {!isScanning.value && !isComplete.value && (
        <div class="receiver-setup">
          <p>{t("receiver.setupText")}</p>
          <button class="start-btn" onClick={startScanning} aria-label={t("receiver.startScanningAria")}>
            {t("receiver.startScanning")}
          </button>
        </div>
      )}

      {isScanning.value && (
        <div class="receiver-active">
          <div class="viewfinder" aria-label={t("common.cameraViewfinder")}>
            <video
              ref={videoRef}
              class="camera-video"
              playsInline
              muted
              aria-label={t("common.cameraFeed")}
            />
            <div class="viewfinder-overlay" aria-hidden="true">
              <div class="corner tl" />
              <div class="corner tr" />
              <div class="corner bl" />
              <div class="corner br" />
            </div>
          </div>
          <canvas ref={canvasRef} class="sr-only" aria-hidden="true" />

          <div class="transfer-stats" aria-live="polite">
            <div class="stat">
              <span class="stat-label">{t("receiver.scanned")}</span>
              <span class="stat-value">{scannedFrames.value}</span>
            </div>
            <div class="stat">
              <span class="stat-label">{t("receiver.decoded")}</span>
              <span class="stat-value">
                {uniqueSymbols.value} / {neededSymbols.value || "?"}
              </span>
            </div>
            {filename.value && (
              <div class="stat">
                <span class="stat-label">{t("receiver.file")}</span>
                <span class="stat-value">{filename.value}</span>
              </div>
            )}
            {receivedFileSize.value > 0 && (
              <>
                <div class="stat">
                  <span class="stat-label">{t("receiver.downloaded")}</span>
                  <span class="stat-value">
                    {(bytesReceived / 1024).toFixed(1)} KB / {(receivedFileSize.value / 1024).toFixed(1)} KB
                  </span>
                </div>
                <div class="stat">
                  <span class="stat-label">{t("receiver.speed") || "Avg Speed"}</span>
                  <span class="stat-value">{formatSpeed(speedBytesPerSec)}</span>
                </div>
                <div class="stat">
                  <span class="stat-label">{t("receiver.instantSpeed")}</span>
                  <span class="stat-value">{formatSpeed(instantSpeedBytesPerSec.value)}</span>
                </div>
              </>
            )}
            <div class="stat">
              <span class="stat-label">{t("receiver.elapsed")}</span>
              <span class="stat-value">{elapsedSec.toFixed(0)}s</span>
            </div>
          </div>
          
          {speedHistory.value.length > 0 && (
            <SpeedGraph history={speedHistory.value} maxSpeed={Math.max(speedBytesPerSec * 2, 1024)} />
          )}

          <div
            class="progress-bar"
            role="progressbar"
            aria-valuenow={progress}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={t("receiver.transferProgress")}
          >
            <div class="progress-fill" style={{ width: `${progress}%` }} />
          </div>

          <button class="stop-btn" onClick={cleanup} aria-label={t("receiver.stopScanning")}>
            {t("common.stop")}
          </button>
        </div>
      )}

      {isComplete.value && (
        <div class="receiver-complete">
          <h3>{t("receiver.transferComplete")}</h3>
          <TransferSummary
            bytes={receivedFileSize.value || 0}
            durationSec={transferDurationSec.value}
            speedBytesPerSec={transferSpeedBytesPerSec.value}
            detail={`${scannedFrames.value} ${t("transfer.frames")}`}
          />
          <div class="file-info">
            <p>
              <strong>{t("receiver.integrity")}</strong>{" "}
              {verified.value ? (
                <span class="verified">{t("common.verified")}</span>
              ) : (
                <span class="not-verified">
                  {t("receiver.hashWarning")}
                </span>
              )}
            </p>
          </div>

          {rawEncryptedBuffer.value ? (
            <EncryptedUnlockCard onUnlock={handleUnlockEncryptedFile} />
          ) : isTextContent.value && receivedText.value != null ? (
            <TextResultView text={receivedText.value} filename={filename.value} />
          ) : receivedFiles.value.length > 0 ? (
            <div class="file-list">
              <p><strong>{t("receiver.filesReceived", { count: receivedFiles.value.length })}</strong></p>
              {receivedFiles.value.map((f) => (
                <div class="file-list-item" key={f.name}>
                  <span class="file-list-name">{f.name}</span>
                  <span class="file-list-size">{(f.size / 1024).toFixed(1)} KB</span>
                  <FilePreview url={f.url} blob={f.blob} filename={f.name} />
                  <a href={f.url} download={f.name} class="download-btn">
                    {t("common.download")}
                  </a>
                </div>
              ))}
            </div>
          ) : downloadUrl.value && downloadBlob.value ? (
            <>
              <div class="file-info">
                <p><strong>{t("receiver.fileLabel")}</strong> {filename.value}</p>
                <p><strong>{t("receiver.sizeLabel")}</strong> {(receivedFileSize.value / 1024).toFixed(1)} KB</p>
              </div>
              <FilePreview url={downloadUrl.value} blob={downloadBlob.value} filename={filename.value} />
              <a
                href={downloadUrl.value}
                download={filename.value}
                class="download-btn"
              >
                {t("receiver.downloadFile", { filename: filename.value })}
              </a>
              <OpenInAppButton blob={downloadBlob.value} filename={filename.value} />
              {shareService.isShareSupported() && (
                <button
                  class="start-btn"
                  style={{ marginTop: "0.5rem" }}
                  onClick={async () => {
                    const blob = downloadBlob.value;
                    if (!blob) return;
                    const file = new File([blob], filename.value, { type: blob.type });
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
          ) : null}

          <button onClick={() => { cleanup(); isComplete.value = false; }} aria-label={t("receiver.receiveAnotherAria")}>
            {t("receiver.receiveAnother")}
          </button>
        </div>
      )}

      {error.value && (
        <div class="error-msg" role="alert">
          {error.value}
        </div>
      )}
    </section>
  );
}
