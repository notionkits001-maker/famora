import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { getCurrentUser } from "@/lib/auth";
import { ownsKey, usingBlob, CACHE_SECONDS } from "@/lib/storage";
import { MAX_PHOTO_MB, MAX_VIDEO_UPLOAD_MB, PHOTO_TYPES, VIDEO_TYPES } from "@/lib/config";
import { fail, ok } from "@/lib/http";

/**
 * Vercel Blob: gives the phone a short-lived permission to upload ONE file
 * straight to storage (the file never passes through our server).
 */
export async function POST(req: Request) {
  if (!usingBlob()) return fail("Blob storage is not set up.", 404);
  const body = (await req.json()) as HandleUploadBody;

  try {
    const result = await handleUpload({
      body,
      request: req,
      onBeforeGenerateToken: async (pathname) => {
        const user = await getCurrentUser();
        if (!user) throw new Error("Please log in first.");
        if (!ownsKey(pathname, user.id)) throw new Error("Bad upload key.");
        const isPhoto = /\.(jpg|png|webp)$/.test(pathname);
        return {
          allowedContentTypes: isPhoto ? PHOTO_TYPES : VIDEO_TYPES,
          maximumSizeInBytes: (isPhoto ? MAX_PHOTO_MB : MAX_VIDEO_UPLOAD_MB) * 1024 * 1024,
          addRandomSuffix: false,
          allowOverwrite: false,
          cacheControlMaxAge: CACHE_SECONDS,
        };
      },
    });
    return ok(result);
  } catch (err) {
    return fail((err as Error).message || "Upload not allowed.", 400);
  }
}
