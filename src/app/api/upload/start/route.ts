import { createUploadTarget, newMediaKey } from "@/lib/storage";
import { getUsage } from "@/lib/moments";
import { MAX_PHOTO_MB, MAX_VIDEO_UPLOAD_MB, PHOTO_TYPES, VIDEO_TYPES } from "@/lib/config";
import { fail, ok, readJson, requireUser } from "@/lib/http";

/** Step 1 of uploading: get a place to send the file. */
export async function POST(req: Request) {
  const user = await requireUser();
  if (user instanceof Response) return user;

  const { contentType = "", size = 0, purpose } = await readJson<{ contentType?: string; size?: number; purpose?: string }>(req);
  const isPhoto = PHOTO_TYPES.includes(contentType);
  const isVideo = VIDEO_TYPES.includes(contentType);
  if (!isPhoto && !isVideo) return fail("Only JPG, PNG, WEBP photos or MP4, WEBM, MOV videos.");

  if (purpose !== "avatar") {
    const usage = await getUsage();
    if (isVideo && usage.videosPaused)
      return fail("Video moments are paused for a few days while we make room. You can still share photos!", 503);
    if (isPhoto && usage.photosPaused) return fail("New moments are paused for a few days. Please check back soon!", 503);
  }

  const maxMb = isPhoto ? MAX_PHOTO_MB : MAX_VIDEO_UPLOAD_MB;
  if (!size || size > maxMb * 1024 * 1024) return fail(`Max file size is ${maxMb} MB.`);

  const key = newMediaKey(user.id, contentType);
  const upload = await createUploadTarget(key, contentType);
  return ok({ key, mediaType: isPhoto ? "photo" : "video", upload });
}
