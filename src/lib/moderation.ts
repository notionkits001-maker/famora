import "server-only";
import { query, queryOne } from "./db";
import { APPROVALS_TO_TRUST } from "./config";
import { aiCheckEnabled, checkMedia, type AiDecision } from "./ai-check";
import { GO_LIVE_SQL } from "./moments";
import { deleteStored } from "./storage";

/**
 * Moderation flow
 *
 * 1. A post is created -> sendForReview() asks Claude Haiku to check it (a few seconds).
 * 2. applyAiDecision(): SAFE -> publish. UNSAFE or UNSURE -> hidden, waits in the admin queue
 *    (the AI never removes posts, gives strikes or messages the creator; you decide).
 * 3. If the AI isn't set up (no ANTHROPIC_API_KEY) or fails, the post waits in the admin queue.
 *
 * REVIEW_AI_APPROVALS=true (recommended for the first weeks) also puts every AI-approved
 * post in the admin queue so you can double-check it, while it stays live.
 */

export type { AiDecision };

async function notify(userId: number, kind: string, message: string, postId?: number) {
  await query(`INSERT INTO notifications (user_id, kind, message, post_id) VALUES ($1, $2, $3, $4)`, [
    userId,
    kind,
    message,
    postId ?? null,
  ]);
}

async function toAdminQueue(postId: number, note: string) {
  await query(`UPDATE posts SET needs_admin = TRUE, moderation_note = $2 WHERE id = $1`, [postId, note]);
}

/** Step 1: ask Claude Haiku to check a new post. */
export async function sendForReview(post: {
  id: number;
  media_type: string;
  media_key: string;
  caption: string;
}) {
  if (!aiCheckEnabled()) {
    await toAdminQueue(post.id, "AI check is not set up yet (no ANTHROPIC_API_KEY) — please review manually.");
    return;
  }
  try {
    const mediaType = post.media_type === "video" ? "video" : "photo";
    const r = await checkMedia(post.media_key, mediaType, post.caption, "post");
    await applyAiDecision(post.id, r.decision, r.reason);
  } catch (err) {
    console.error("[famora] AI check failed:", (err as Error).message);
    await toAdminQueue(post.id, `AI check failed (${(err as Error).message.slice(0, 120)}) — please review manually.`);
  }
}

async function countApproval(userId: number) {
  const u = await queryOne<{ approved_count: number; strikes: number; trust_level: string }>(
    `UPDATE users SET approved_count = approved_count + 1 WHERE id = $1
     RETURNING approved_count, strikes, trust_level`,
    [userId],
  );
  if (u && u.trust_level === "new" && u.strikes === 0 && u.approved_count >= APPROVALS_TO_TRUST) {
    await query(`UPDATE users SET trust_level = 'trusted' WHERE id = $1`, [userId]);
    await notify(userId, "system", "You're now a trusted creator — your posts go live instantly.");
  }
}

/**
 * A strike is only added when YOU reject a post. Strikes are never used to ban anyone
 * automatically — they're shown in the review queue so you can decide. Only the Ban button bans.
 */
async function addStrike(userId: number, reason: string) {
  await query(
    `UPDATE users SET strikes = strikes + 1, trust_level = 'new', approved_count = 0 WHERE id = $1`,
    [userId],
  );
  await notify(userId, "system", `Warning: a post broke the community rules (${reason}). Please follow the rules.`);
}

export async function banUser(userId: number) {
  await query(`UPDATE users SET banned = TRUE WHERE id = $1`, [userId]);
  await query(`UPDATE posts SET status = 'removed', needs_admin = FALSE WHERE user_id = $1 AND status IN ('live','pending','paused')`, [userId]);
  await query(`DELETE FROM sessions WHERE user_id = $1`, [userId]);
}

/** Step 2: act on the AI's answer. */
export async function applyAiDecision(postId: number, decision: AiDecision, reason: string) {
  const post = await queryOne<{ id: number; user_id: number; status: string }>(
    `SELECT id::int, user_id::int, status FROM posts WHERE id = $1`,
    [postId],
  );
  if (!post) return;
  await query(`UPDATE posts SET ai_decision = $2 WHERE id = $1`, [postId, decision]);

  if (decision === "SAFE") {
    if (post.status === "pending") {
      await query(
        `UPDATE posts SET ${GO_LIVE_SQL}, moderation_note = $2 WHERE id = $1`,
        [postId, `AI: ${reason}`],
      );
      await countApproval(post.user_id);
      await notify(post.user_id, "approved", "Your post is live! It's being shown to its first viewers.", postId);
    }
    if (process.env.REVIEW_AI_APPROVALS === "true") {
      await toAdminQueue(postId, `AI approved (${reason}) — double-check.`);
    }
    return;
  }

  if (decision === "UNSAFE") {
    // The AI never removes posts or gives strikes. The post is hidden and waits for you.
    // No message is sent to the creator. (A trusted creator's live post is paused so nobody sees it.)
    if (post.status === "pending" || post.status === "live" || post.status === "paused") {
      await query(
        `UPDATE posts SET status = CASE WHEN status = 'live' THEN 'paused' ELSE status END,
                needs_admin = TRUE, moderation_note = $2 WHERE id = $1`,
        [postId, `AI flagged as UNSAFE: ${reason}`],
      );
    }
    return;
  }

  // UNSURE
  await toAdminQueue(postId, `AI unsure: ${reason}`);
}

/** Admin decisions from the approval queue. */
export async function adminApprove(postId: number) {
  const post = await queryOne<{ user_id: number; status: string; published_at: string | null }>(
    `SELECT user_id::int, status, published_at FROM posts WHERE id = $1`,
    [postId],
  );
  if (!post) return;
  await query(
    `UPDATE posts SET ${GO_LIVE_SQL}, human_approved = TRUE, needs_admin = FALSE,
            moderation_note = 'Approved by admin'
      WHERE id = $1 AND status IN ('pending', 'paused', 'live')`,
    [postId],
  );
  if (post.status === "pending") {
    await countApproval(post.user_id);
    await notify(post.user_id, "approved", "Your post is live! It's being shown to its first viewers.", postId);
  }
}

export async function adminReject(postId: number, reason: string) {
  const post = await queryOne<{ user_id: number; status: string }>(
    `SELECT user_id::int, status FROM posts WHERE id = $1`,
    [postId],
  );
  if (!post || post.status === "rejected" || post.status === "removed") return;
  await query(
    `UPDATE posts SET status = 'rejected', needs_admin = FALSE, moderation_note = $2 WHERE id = $1`,
    [postId, `Rejected by admin: ${reason}`],
  );
  await notify(post.user_id, "rejected", `Your post was removed: ${reason}`, postId);
  await addStrike(post.user_id, reason);
}

// ---------------------------------------------------------------------------
// Profile photos: checked by Claude Haiku straight away.
// If the AI isn't set up, fails, or isn't sure, the photo waits in the review queue.
// ---------------------------------------------------------------------------

export async function sendAvatarForReview(userId: number, photoId: string) {
  if (!aiCheckEnabled()) return; // stays in the review queue
  try {
    const r = await checkMedia(photoId, "photo", "", "profile photo");
    await applyAvatarDecision(userId, photoId, r.decision, r.reason);
  } catch (err) {
    console.error("[famora] AI check failed for profile photo:", (err as Error).message);
    await query(`UPDATE users SET pending_avatar_note = $2 WHERE id = $1 AND pending_avatar = $3`, [
      userId,
      "AI check failed — please review manually.",
      photoId,
    ]);
  }
}

/**
 * SAFE   -> photo shows on the profile.
 * UNSAFE / UNSURE -> nothing happens to the user (no removal, no strike, no message);
 *                    the photo stays hidden and waits in the review queue with the AI's reason.
 */
export async function applyAvatarDecision(userId: number, photoId: string, decision: AiDecision, reason: string) {
  const u = await queryOne<{ pending_avatar: string }>(`SELECT pending_avatar FROM users WHERE id = $1`, [userId]);
  if (!u || u.pending_avatar !== photoId) return; // already handled or replaced by a newer photo

  if (decision === "SAFE") {
    await approveAvatar(userId);
    return;
  }
  await query(`UPDATE users SET pending_avatar_note = $2 WHERE id = $1`, [userId, `AI: ${decision} — ${reason}`]);
}

/** Show the new profile photo and delete the old one from storage. */
export async function approveAvatar(userId: number) {
  const u = await queryOne<{ avatar_url: string; pending_avatar: string }>(
    `SELECT avatar_url, pending_avatar FROM users WHERE id = $1`,
    [userId],
  );
  if (!u || !u.pending_avatar) return;
  await query(
    `UPDATE users SET avatar_url = pending_avatar, pending_avatar = '', pending_avatar_note = '' WHERE id = $1`,
    [userId],
  );
  if (u.avatar_url && u.avatar_url !== u.pending_avatar) await deleteStored(u.avatar_url);
}

/** Throw away a waiting profile photo and delete its file. */
export async function rejectAvatar(userId: number) {
  const u = await queryOne<{ pending_avatar: string }>(`SELECT pending_avatar FROM users WHERE id = $1`, [userId]);
  await query(`UPDATE users SET pending_avatar = '', pending_avatar_note = '' WHERE id = $1`, [userId]);
  if (u?.pending_avatar) await deleteStored(u.pending_avatar);
}
