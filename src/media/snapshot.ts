export interface CapturedSnapshot {
  frameB64: string;
  contentType: "image/png";
  source: "camera" | "dev_fallback";
}

/**
 * Capture a T=0s PNG snapshot from an active local camera MediaStream behind
 * the peer blur overlay (Blueprint §4). Falls back to a deterministic canvas
 * frame only when no live video track is available (e.g. desktop without webcam).
 */
export async function captureJoinGateSnapshot(
  videoEl: HTMLVideoElement | null
): Promise<CapturedSnapshot> {
  const canvas = document.createElement("canvas");
  const hasLiveFrame =
    videoEl !== null &&
    videoEl.readyState >= 2 &&
    videoEl.videoWidth > 0 &&
    videoEl.videoHeight > 0;

  if (hasLiveFrame && videoEl) {
    const maxWidth = 320;
    const scale = Math.min(1, maxWidth / videoEl.videoWidth);
    canvas.width = Math.max(16, Math.round(videoEl.videoWidth * scale));
    canvas.height = Math.max(16, Math.round(videoEl.videoHeight * scale));
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL("image/png");
      const frameB64 = dataUrl.split(",")[1] ?? "";
      if (frameB64) {
        return { frameB64, contentType: "image/png", source: "camera" };
      }
    }
  }

  // Fallback synthetic PNG when camera is unavailable in dev/desktop environments
  canvas.width = 64;
  canvas.height = 48;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#102a43";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#38bdf8";
    ctx.fillRect(8, 8, 48, 32);
  }
  const dataUrl = canvas.toDataURL("image/png");
  return {
    frameB64: dataUrl.split(",")[1] ?? "",
    contentType: "image/png",
    source: "dev_fallback",
  };
}
