"use client";

import { api, uploadWithProgress } from "./client";

type Target =
  | { mode: "blob"; handleUploadUrl: string; contentType: string }
  | { mode: "put"; url: string; headers: Record<string, string> };

/**
 * Upload one file straight from the phone to storage (Vercel Blob, R2, or local while testing).
 * Returns the upload key to send to the server afterwards.
 */
export async function uploadFile(
  file: File,
  purpose: "moment" | "avatar",
  onProgress: (pct: number) => void,
): Promise<{ key: string; mediaType: "photo" | "video" }> {
  const start = await api<{ key: string; mediaType: "photo" | "video"; upload: Target }>("/api/upload/start", {
    contentType: file.type,
    size: file.size,
    purpose,
  });

  if (start.upload.mode === "blob") {
    const { upload } = await import("@vercel/blob/client");
    await upload(start.key, file, {
      access: "public",
      handleUploadUrl: start.upload.handleUploadUrl,
      contentType: file.type,
      onUploadProgress: (e) => onProgress(Math.round(e.percentage)),
    });
  } else {
    await uploadWithProgress(start.upload.url, file, start.upload.headers, onProgress);
  }
  return { key: start.key, mediaType: start.mediaType };
}
