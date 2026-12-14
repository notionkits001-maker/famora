import "server-only";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { S3Client, PutObjectCommand, HeadObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { MOMENT_HOURS } from "./config";

/**
 * Photo & video storage. Three modes, picked automatically:
 *
 * 1. Vercel Blob (free on Hobby, no card, never charges): set automatically when you
 *    create a Blob store in Vercel (BLOB_READ_WRITE_TOKEN). Files go straight from the phone to Blob.
 * 2. Cloudflare R2: set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET, R2_PUBLIC_URL.
 * 3. Local (testing): neither is set, files are saved in ./.data/uploads.
 *
 * Words used here:
 *   key    - the file name chosen for an upload, e.g. "u12/1700000000-ab12.mp4" (what the phone uploads to)
 *   stored - what the database keeps: the full public URL for Blob, the key for R2/local
 */

export const LOCAL_DIR = path.join(process.cwd(), ".data", "uploads");

// Phones and browsers may keep files for a while, so replays don't download again.
export const CACHE_SECONDS = MOMENT_HOURS * 3600 * 2;

export function usingBlob() {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

export function usingR2() {
  return (
    !usingBlob() &&
    Boolean(
      process.env.R2_ACCOUNT_ID &&
        process.env.R2_ACCESS_KEY_ID &&
        process.env.R2_SECRET_ACCESS_KEY &&
        process.env.R2_BUCKET &&
        process.env.R2_PUBLIC_URL,
    )
  );
}

export function storageMode(): "blob" | "r2" | "local" {
  return usingBlob() ? "blob" : usingR2() ? "r2" : "local";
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

/** True if this upload key belongs to this user. */
export function ownsKey(key: string, userId: number) {
  return isSafeKey(key) && key.startsWith(`u${userId}/`);
}

/** Where the browser should send the file. */
export async function createUploadTarget(key: string, contentType: string) {
  if (usingBlob()) {
    return { mode: "blob" as const, handleUploadUrl: "/api/upload/blob", contentType };
  }
  if (usingR2()) {
    const url = await getSignedUrl(
      r2(),
      new PutObjectCommand({
        Bucket: process.env.R2_BUCKET,
        Key: key,
        ContentType: contentType,
        CacheControl: `public, max-age=${CACHE_SECONDS}`,
      }),
      { expiresIn: 600 },
    );
    return { mode: "put" as const, url, headers: { "Content-Type": contentType } };
  }
  return {
    mode: "put" as const,
    url: `/api/upload/local?key=${encodeURIComponent(key)}`,
    headers: { "Content-Type": contentType },
  };
}

/** Check an upload arrived. Returns what to keep in the database and the file size, or null if missing. */
export async function confirmStored(key: string): Promise<{ stored: string; size: number } | null> {
  if (usingBlob()) {
    try {
      const { head } = await import("@vercel/blob");
      const h = await head(key);
      return { stored: h.url, size: h.size };
    } catch {
      return null;
    }
  }
  if (usingR2()) {
    try {
      const h = await r2().send(new HeadObjectCommand({ Bucket: process.env.R2_BUCKET, Key: key }));
      return { stored: key, size: h.ContentLength ?? 0 };
    } catch {
      return null;
    }
  }
  try {
    return { stored: key, size: fs.statSync(path.join(LOCAL_DIR, key)).size };
  } catch {
    return null;
  }
}

/** Public address of a stored file. */
export function mediaUrl(stored: string) {
  if (!stored) return "";
  if (stored.startsWith("http")) return stored;
  if (usingR2()) return `${process.env.R2_PUBLIC_URL!.replace(/\/$/, "")}/${stored}`;
  return `/api/media/${stored}`;
}

// ---------------------------------------------------------------------------
// Moving files in and out of storage (cutting long videos, AI checks, cleanup)
// ---------------------------------------------------------------------------

export async function downloadToFile(stored: string, dest: string) {
  if (stored.startsWith("http")) {
    const res = await fetch(stored);
    if (!res.ok) throw new Error(`download failed (${res.status})`);
    fs.writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
    return;
  }
  if (usingR2()) {
    const { GetObjectCommand } = await import("@aws-sdk/client-s3");
    const res = await r2().send(new GetObjectCommand({ Bucket: process.env.R2_BUCKET, Key: stored }));
    fs.writeFileSync(dest, await res.Body!.transformToByteArray());
    return;
  }
  fs.copyFileSync(path.join(LOCAL_DIR, stored), dest);
}

/** Save a file from the server. Returns what to keep in the database. */
export async function uploadFromFile(key: string, src: string, contentType: string): Promise<string> {
  if (usingBlob()) {
    const { put } = await import("@vercel/blob");
    const res = await put(key, fs.readFileSync(src), {
      access: "public",
      contentType,
      addRandomSuffix: false,
      cacheControlMaxAge: CACHE_SECONDS,
    });
    return res.url;
  }
  if (usingR2()) {
    await r2().send(
      new PutObjectCommand({
        Bucket: process.env.R2_BUCKET,
        Key: key,
        Body: fs.readFileSync(src),
        ContentType: contentType,
        CacheControl: `public, max-age=${CACHE_SECONDS}`,
      }),
    );
    return key;
  }
  const dest = path.join(LOCAL_DIR, key);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
  return key;
}

/** Delete a stored file (free on Blob and R2). Never throws. */
export async function deleteStored(stored: string) {
  if (!stored) return;
  try {
    if (usingBlob()) {
      const { del } = await import("@vercel/blob");
      await del(stored);
      return;
    }
    if (usingR2()) {
      const { DeleteObjectCommand } = await import("@aws-sdk/client-s3");
      await r2().send(new DeleteObjectCommand({ Bucket: process.env.R2_BUCKET, Key: stored }));
      return;
    }
    if (isSafeKey(stored)) fs.rmSync(path.join(LOCAL_DIR, stored), { force: true });
  } catch (err) {
    console.error("[famora] could not delete file:", (err as Error).message);
  }
}
