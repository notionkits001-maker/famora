import { after } from "next/server";
import { queryOne } from "@/lib/db";
import { isSafeKey, storedSize } from "@/lib/storage";
import { sendForReview } from "@/lib/moderation";
import { prepareVideo } from "@/lib/video";
import { MAX_PHOTO_MB, MAX_VIDEO_UPLOAD_MB } from "@/lib/config";
import { fail, ok, readJson, requireUser } from "@/lib/http";

/** Step 2 of uploading: create the post once the file is stored. */
export async function POST(req: Request) {
  const user = await requireUser();
  if (user instanceof Response) return user;

  const body = await readJson<{
    key?: string;
    mediaType?: string;
    caption?: string;
    durationSeconds?: number;
  }>(req);

  const key = body.key || "";
  const mediaType = body.mediaType === "video" ? "video" : body.mediaType === "photo" ? "photo" : "";
  const caption = (body.caption || "").trim().slice(0, 2200);

  if (!mediaType) return fail("Unknown media type.");
  if (!isSafeKey(key) || !key.startsWith(`u${user.id}/`)) return fail("Bad upload.");

  const size = await storedSize(key);
  if (size === null) return fail("The file didn't finish uploading. Please try again.");
  const maxMb = mediaType === "photo" ? MAX_PHOTO_MB : MAX_VIDEO_UPLOAD_MB;
  if (size > maxMb * 1024 * 1024) return fail(`Max file size is ${maxMb} MB.`);

  // Videos longer than 30 seconds are cut to the first 30 seconds automatically.
  let mediaKey = key;
  let trimmed = false;
  if (mediaType === "video") {
    const v = await prepareVideo(key, user.id);
    mediaKey = v.key;
    trimmed = v.trimmed;
  }

  // Trusted creators go live instantly (the AI still checks in the background).
  const trusted = user.trust_level !== "new";
  const post = await queryOne<{ id: number; media_type: string; media_key: string; caption: string }>(
    `INSERT INTO posts (user_id, media_type, media_key, caption, city, status, published_at)
     VALUES ($1, $2, $3, $4, $5, $6, ${trusted ? "NOW()" : "NULL"})
     RETURNING id::int, media_type, media_key, caption`,
    [user.id, mediaType, mediaKey, caption, user.city, trusted ? "live" : "pending"],
  );
  if (!post) return fail("Could not create post.", 500);

  after(() => sendForReview(post));

  const cutNote = trimmed ? " Your video was longer than 30 seconds, so we kept the first 30 seconds." : "";
  return ok({
    id: post.id,
    status: trusted ? "live" : "pending",
    trimmed,
    message:
      (trusted ? "Your post is live!" : "Your post is under review. It usually goes live within a few minutes.") + cutNote,
  });
}
