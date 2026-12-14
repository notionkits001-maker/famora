"use client";

/**
 * Phone-side shrinking: runs in the user's browser, before upload.
 * Costs Famora nothing (no server time), saves storage and the user's mobile data.
 *
 * - Videos: cut to the first 30 seconds and re-saved at max 720p, ~1 Mbps (a 30s moment ≈ 4 MB).
 *   Uses the browser's built-in video encoder (WebCodecs). If the phone can't do it,
 *   the original is uploaded and the server cuts it to 30 seconds instead.
 * - Photos: resized to max 1080px and saved as JPEG (~100–300 KB).
 * - Thumbnails: a tiny JPEG (~5–15 KB) for grids, stored in the database (no storage operations).
 */

import { MAX_VIDEO_SECONDS, PHOTO_MAX_SIDE, VIDEO_BITRATE, VIDEO_MAX_SIDE } from "./config";

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

export async function shrinkVideo(
  file: File,
  onProgress: (pct: number) => void,
): Promise<{ file: File; shrunk: boolean }> {
  try {
    if (typeof window === "undefined" || !("VideoEncoder" in window)) return { file, shrunk: false };
    const mb = await import("mediabunny");
    if (!(await mb.canEncodeVideo("avc"))) return { file, shrunk: false };

    const input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS });
    const target = new mb.BufferTarget();
    const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: "in-memory" }), target });
    const canAac = await mb.canEncodeAudio("aac");
    // Never lose the sound: if this phone can't encode AAC audio, upload the original instead.
    if (!canAac && (await input.getPrimaryAudioTrack())) return { file, shrunk: false };

    const conversion = await mb.Conversion.init({
      input,
      output,
      trim: { start: 0, end: MAX_VIDEO_SECONDS },
      video: (track) => {
        const w = track.displayWidth;
        const h = track.displayHeight;
        const scale = Math.min(1, VIDEO_MAX_SIDE / Math.max(w, h));
        return {
          width: even(w * scale),
          height: even(h * scale),
          fit: "contain",
          codec: "avc",
          bitrate: VIDEO_BITRATE,
          forceTranscode: true,
        };
      },
      audio: { codec: "aac", bitrate: 96_000 },
    });
    if (!conversion.isValid) return { file, shrunk: false };

    conversion.onProgress = (p) => onProgress(Math.round(p * 100));
    await conversion.execute();
    if (!target.buffer) return { file, shrunk: false };

    const out = new File([target.buffer], "moment.mp4", { type: "video/mp4" });
    if (out.size < file.size) return { file: out, shrunk: true };
    // The original is already tiny: send it as is and let the server cut it to 30 seconds if needed.
    return { file, shrunk: false };
  } catch (err) {
    console.warn("Could not shrink video on this phone, uploading original:", err);
    return { file, shrunk: false };
  }
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

export async function shrinkPhoto(file: File): Promise<File> {
  try {
    const img = await loadImage(file);
    const scale = Math.min(1, PHOTO_MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    URL.revokeObjectURL(img.src);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.82));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], "moment.jpg", { type: "image/jpeg" });
  } catch {
    return file;
  }
}

/** A tiny JPEG preview (about 240px wide) as a data URL, or "" if it can't be made. */
export async function makeThumbnail(file: File, isVideo: boolean): Promise<string> {
  try {
    let source: CanvasImageSource;
    let w: number;
    let h: number;
    if (isVideo) {
      const v = document.createElement("video");
      v.muted = true;
      v.playsInline = true;
      v.preload = "auto";
      v.src = URL.createObjectURL(file);
      await new Promise<void>((resolve, reject) => {
        v.onloadeddata = () => resolve();
        v.onerror = () => reject(new Error("video"));
      });
      v.currentTime = Math.min(0.5, (v.duration || 1) / 2);
      await new Promise<void>((resolve) => {
        v.onseeked = () => resolve();
        setTimeout(resolve, 1500);
      });
      source = v;
      w = v.videoWidth;
      h = v.videoHeight;
    } else {
      const img = await loadImage(file);
      source = img;
      w = img.naturalWidth;
      h = img.naturalHeight;
    }
    if (!w || !h) return "";
    const scale = 240 / w;
    const canvas = document.createElement("canvas");
    canvas.width = 240;
    canvas.height = Math.round(h * scale);
    canvas.getContext("2d")!.drawImage(source, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL("image/jpeg", 0.6);
    return url.length < 60_000 ? url : canvas.toDataURL("image/jpeg", 0.4);
  } catch {
    return "";
  }
}
