import "server-only";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { S3Client, PutObjectCommand, HeadObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

/**
 * Photo & video storage.
 *
 * Cloudflare R2 (production): set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY,
 * R2_BUCKET and R2_PUBLIC_URL. Files upload straight from the browser to R2.
 *
 * Local (testing): if R2 isn't set up, files are saved in ./.data/uploads.
 */

export const LOCAL_DIR = path.join(process.cwd(), ".data", "uploads");

export function usingR2() {
  return Boolean(
    process.env.R2_ACCOUNT_ID &&
      process.env.R2_ACCESS_KEY_ID &&
      process.env.R2_SECRET_ACCESS_KEY &&
      process.env.R2_BUCKET &&
      process.env.R2_PUBLIC_URL,
  );
}

let client: S3Client | null = null;
function r2() {
  if (!client) {
    client = new S3Client({
      region: "auto",
      endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: process.env.R2_ACCESS_KEY_ID!,
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
      },
    });
  }
  return client;
}

const EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
};

export function newMediaKey(userId: number, contentType: string) {
  const id = crypto.randomBytes(12).toString("hex");
  return `u${userId}/${Date.now()}-${id}.${EXT[contentType] || "bin"}`;
}

export function isSafeKey(key: string) {
  return /^u\d+\/[\w.-]+$/.test(key) && !key.includes("..");
}

/** Where the browser should send the file. */
export async function createUploadTarget(key: string, contentType: string) {
  if (usingR2()) {
    const url = await getSignedUrl(
      r2(),
      new PutObjectCommand({ Bucket: process.env.R2_BUCKET, Key: key, ContentType: contentType }),
      { expiresIn: 600 },
    );
    return { url, method: "PUT" as const, headers: { "Content-Type": contentType } };
  }
  return {
    url: `/api/upload/local?key=${encodeURIComponent(key)}`,
    method: "PUT" as const,
    headers: { "Content-Type": contentType },
  };
}

/** Check the file really arrived, and return its size in bytes (or null if missing). */
export async function storedSize(key: string): Promise<number | null> {
  if (usingR2()) {
    try {
      const head = await r2().send(new HeadObjectCommand({ Bucket: process.env.R2_BUCKET, Key: key }));
      return head.ContentLength ?? 0;
    } catch {
      return null;
    }
  }
  try {
    return fs.statSync(path.join(LOCAL_DIR, key)).size;
  } catch {
    return null;
  }
}

/** Public address of a stored file. */
export function mediaUrl(key: string) {
  if (!key) return "";
  if (key.startsWith("http")) return key;
  if (usingR2()) return `${process.env.R2_PUBLIC_URL!.replace(/\/$/, "")}/${key}`;
  return `/api/media/${key}`;
}

/** Full URL (with domain) — needed when telling Grok Bot where the file is. */
export function absoluteMediaUrl(key: string) {
  const url = mediaUrl(key);
  if (url.startsWith("http")) return url;
  return `${(process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "")}${url}`;
}

// ---------------------------------------------------------------------------
// Moving files in and out of storage (used to cut long videos)
// ---------------------------------------------------------------------------

export async function downloadToFile(key: string, dest: string) {
  if (usingR2()) {
    const { GetObjectCommand } = await import("@aws-sdk/client-s3");
    const res = await r2().send(new GetObjectCommand({ Bucket: process.env.R2_BUCKET, Key: key }));
    const bytes = await res.Body!.transformToByteArray();
    fs.writeFileSync(dest, bytes);
    return;
  }
  fs.copyFileSync(path.join(LOCAL_DIR, key), dest);
}

export async function uploadFromFile(key: string, src: string, contentType: string) {
  if (usingR2()) {
    await r2().send(
      new PutObjectCommand({ Bucket: process.env.R2_BUCKET, Key: key, Body: fs.readFileSync(src), ContentType: contentType }),
    );
    return;
  }
  const dest = path.join(LOCAL_DIR, key);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
}

export async function deleteStored(key: string) {
  if (usingR2()) {
    const { DeleteObjectCommand } = await import("@aws-sdk/client-s3");
    await r2().send(new DeleteObjectCommand({ Bucket: process.env.R2_BUCKET, Key: key })).catch(() => {});
    return;
  }
  fs.rmSync(path.join(LOCAL_DIR, key), { force: true });
}
