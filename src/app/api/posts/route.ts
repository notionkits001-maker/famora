import { after } from "next/server";
import { queryOne } from "@/lib/db";
import { confirmStored, ownsKey } from "@/lib/storage";
import { sendForReview } from "@/lib/moderation";
import { prepareVideo } from "@/lib/video";
import { GO_LIVE_SQL, cleanupMoments, dailyLimitReached, getUsage, logUpload, momentsToday } from "@/lib/moments";
import { MAX_PHOTO_MB, MAX_VIDEO_SECONDS, MAX_VIDEO_UPLOAD_MB, MOMENT_HOURS } from "@/lib/config";
import { fail, ok, readJson, requireUser } from "@/lib/http";

// A phone-shrunk 30s moment is ~4 MB. Anything bigger gets checked (and cut) on the server.
const SHRUNK_MAX_BYTES = 9 * 1024 * 1024;
// Thumbnails are tiny JPEGs kept in the database (no storage operations used).
const MAX_THUMB_CHARS = 60_000;

/** Step 2 of uploading: create the moment once the file is stored. */
export async function POST(req: Request) {
  const user = await requireUser();
  if (user instanceof Response) return user;

  const body = await readJson<{
    key?: string;
    mediaType?: string;
    caption?: string;
    durationSeconds?: number;
    shrunk?: boolean;
    thumb?: string;
  }>(req);

  const key = body.key || "";
  const mediaType = body.mediaType === "video" ? "video" : body.mediaType === "photo" ? "photo" : "";
  const caption = (body.caption || "").trim().slice(0, 2200);
  const thumb =
    typeof body.thumb === "string" && body.thumb.startsWith("data:image/jpeg;base64,") && body.thumb.length <= MAX_THUMB_CHARS
      ? body.thumb
      : "";

  if (!mediaType) return fail("Unknown media type.");
  if (!ownsKey(key, user.id)) return fail("Bad upload.");
  if (dailyLimitReached(await momentsToday(user.id)))
    return fail("You've reached today's limit for moments. Come back tomorrow!", 429);

  const file = await confirmStored(key);
  if (!file) return fail("The file didn't finish uploading. Please try again.");
  const maxMb = mediaType === "photo" ? MAX_PHOTO_MB : MAX_VIDEO_UPLOAD_MB;
  if (file.size > maxMb * 1024 * 1024) return fail(`Max file size is ${maxMb} MB.`);

  let stored = file.stored;
  let bytes = file.size;
  let trimmed = false;
  await logUpload(user.id, "moment", bytes);

  // Phones shrink and cut videos before uploading. If that didn't happen, the server
  // cuts anything longer than 30 seconds (and deletes the long original).
  const phoneDidIt =
    body.shrunk === true && Number(body.durationSeconds) <= MAX_VIDEO_SECONDS + 1 && bytes <= SHRUNK_MAX_BYTES;
  if (mediaType === "video" && !phoneDidIt) {
    const v = await prepareVideo(stored, user.id);
    if (v.trimmed) {
      stored = v.key;
      bytes = v.size ?? bytes;
      trimmed = true;
      await logUpload(user.id, "trim", bytes);
    }
  }

  // Trusted creators go live instantly (the AI still checks in the background).
  const trusted = user.trust_level !== "new";
  const post = await queryOne<{ id: number; media_type: string; media_key: string; caption: string }>(
    `INSERT INTO posts (user_id, media_type, media_key, caption, city, media_bytes, thumb, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending')
     RETURNING id::int, media_type, media_key, caption`,
    [user.id, mediaType, stored, caption, user.city, bytes, thumb],
  );
  if (!post) return fail("Could not create moment.", 500);
  if (trusted) await queryOne(`UPDATE posts SET ${GO_LIVE_SQL} WHERE id = $1`, [post.id]);

  after(async () => {
    await sendForReview(post);
    await cleanupMoments();
  });

  const cutNote = trimmed ? " Your video was longer than 30 seconds, so we kept the first 30 seconds." : "";
  return ok({
    id: post.id,
    status: trusted ? "live" : "pending",
    trimmed,
    message:
      (trusted
        ? `Your moment is live for the next ${MOMENT_HOURS} hours!`
        : `Your moment is being checked. Once it's live, everyone can see it for ${MOMENT_HOURS} hours.`) + cutNote,
  });
}

/** What the upload page needs to know before you pick a file. */
export async function GET() {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const usage = await getUsage();
  const today = await momentsToday(user.id);
  return ok({
    videosPaused: usage.videosPaused,
    photosPaused: usage.photosPaused,
    limitReached: dailyLimitReached(today),
  });
}
