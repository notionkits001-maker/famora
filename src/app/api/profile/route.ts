import { after } from "next/server";
import { query } from "@/lib/db";
import { sendAvatarForReview } from "@/lib/moderation";
import { confirmStored, ownsKey } from "@/lib/storage";
import { logUpload } from "@/lib/moments";
import { fail, ok, readJson, requireUser } from "@/lib/http";

/** Edit your own profile. */
export async function POST(req: Request) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const body = await readJson<{ displayName?: string; bio?: string; website?: string; avatarKey?: string }>(req);

  const displayName = (body.displayName ?? user.display_name).trim().slice(0, 50);
  const bio = (body.bio ?? user.bio).trim().slice(0, 150);
  let website = (body.website ?? user.website).trim().slice(0, 200);
  if (website && !/^https?:\/\//i.test(website)) website = `https://${website}`;
  if (website && !/^https?:\/\/[^\s]+\.[^\s]+$/i.test(website)) return fail("That website link doesn't look right.");

  // New profile photos are checked by the AI (Claude Haiku) before anyone sees them.
  let pendingAvatar: string | null = null;
  if (body.avatarKey) {
    if (!ownsKey(body.avatarKey, user.id) || !/\.(jpg|png|webp)$/.test(body.avatarKey))
      return fail("Profile photo must be a JPG, PNG or WEBP image.");
    const file = await confirmStored(body.avatarKey);
    if (!file) return fail("Photo didn't finish uploading.");
    pendingAvatar = file.stored;
    await logUpload(user.id, "avatar", file.size);
  }

  await query(
    `UPDATE users SET display_name = $2, bio = $3, website = $4,
            pending_avatar = COALESCE($5, pending_avatar),
            pending_avatar_note = CASE WHEN $5::text IS NULL THEN pending_avatar_note ELSE '' END WHERE id = $1`,
    [user.id, displayName, bio, website, pendingAvatar],
  );
  if (pendingAvatar) {
    const photoId = pendingAvatar;
    after(() => sendAvatarForReview(user.id, photoId));
  }
  return ok({ avatarPending: Boolean(pendingAvatar) });
}
