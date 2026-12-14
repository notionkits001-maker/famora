import "server-only";
import crypto from "node:crypto";
import { query, queryOne } from "./db";
import { absoluteMediaUrl } from "./storage";
import { APPROVALS_TO_TRUST } from "./config";

/**
 * Moderation flow
 *
 * 1. A post is created -> sendForReview() sends a webhook to your Grok Bot routine.
 * 2. Grok Bot checks the photo/video and POSTs its decision to /api/moderation/callback.
 * 3. applyAiDecision(): SAFE -> publish. UNSAFE or UNSURE -> hidden, waits in the admin queue
 *    (the AI never removes posts, gives strikes or messages the creator; you decide).
 * 4. Anything the bot can't handle (not set up, error, no answer) lands in the admin queue.
 *
 * REVIEW_AI_APPROVALS=true (recommended for the first weeks) also puts every AI-approved
 * post in the admin queue so you can double-check it, while it stays live.
 */

export type AiDecision = "SAFE" | "UNSAFE" | "UNSURE";

function callbackSecret() {
  const secret = process.env.MODERATION_CALLBACK_SECRET;
  if (!secret || secret === "change-me-to-a-long-random-string") {
    if (process.env.NODE_ENV === "production") {
      throw new Error("Set MODERATION_CALLBACK_SECRET to a long random value before going live.");
    }
    return "dev-only-change-me";
  }
  return secret;
}

/** A token tied to one post, so the bot can only answer for the post it was asked about. */
export function callbackToken(postId: number) {
  return crypto.createHmac("sha256", callbackSecret()).update(`post:${postId}`).digest("hex");
}

export function verifyCallbackToken(postId: number, token: string) {
  const expected = Buffer.from(callbackToken(postId));
  const given = Buffer.from(token || "");
  return expected.length === given.length && crypto.timingSafeEqual(expected, given);
}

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

/** Step 1: ask Grok Bot to check a new post. */
export async function sendForReview(post: {
  id: number;
  media_type: string;
  media_key: string;
  caption: string;
}) {
  const url = process.env.GROK_BOT_WEBHOOK_URL;
  const key = process.env.GROK_BOT_WEBHOOK_KEY;
  if (!url || !key) {
    await toAdminQueue(post.id, "Grok Bot is not set up yet — please review manually.");
    return;
  }

  const appUrl = (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        event: "famora.upload",
        postId: post.id,
        mediaType: post.media_type,
        mediaUrl: absoluteMediaUrl(post.media_key),
        caption: post.caption,
        callbackUrl: `${appUrl}/api/moderation/callback`,
        callbackToken: callbackToken(post.id),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
  } catch (err) {
    await toAdminQueue(post.id, `Could not reach Grok Bot (${(err as Error).message}) — please review manually.`);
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

/** Step 3: act on the bot's answer. */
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
        `UPDATE posts SET status = 'live', published_at = NOW(), moderation_note = $2 WHERE id = $1`,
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
    `UPDATE posts SET status = 'live', human_approved = TRUE, needs_admin = FALSE,
            published_at = COALESCE(published_at, NOW()), moderation_note = 'Approved by admin'
      WHERE id = $1`,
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
// Profile photos: sent straight to Grok Bot.
// While Grok Bot isn't connected (or if it's unsure), new photos wait in the review queue.
// ---------------------------------------------------------------------------

export function avatarToken(userId: number, photoId: string) {
  return crypto.createHmac("sha256", callbackSecret()).update(`avatar:${userId}:${photoId}`).digest("hex");
}

export function verifyAvatarToken(userId: number, photoId: string, token: string) {
  const expected = Buffer.from(avatarToken(userId, photoId));
  const given = Buffer.from(token || "");
  return expected.length === given.length && crypto.timingSafeEqual(expected, given);
}

export async function sendAvatarForReview(userId: number, photoId: string) {
  const url = process.env.GROK_BOT_WEBHOOK_URL;
  const key = process.env.GROK_BOT_WEBHOOK_KEY;
  if (!url || !key) return; // stays in the review queue

  const appUrl = (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
  try {
    await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        event: "famora.profile_photo",
        userId,
        photoId,
        mediaType: "photo",
        mediaUrl: absoluteMediaUrl(photoId),
        caption: "",
        callbackUrl: `${appUrl}/api/moderation/avatar-callback`,
        callbackToken: avatarToken(userId, photoId),
      }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    // Grok Bot unreachable: the photo stays in the review queue.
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
    await query(
      `UPDATE users SET avatar_url = pending_avatar, pending_avatar = '', pending_avatar_note = '' WHERE id = $1`,
      [userId],
    );
    return;
  }
  await query(`UPDATE users SET pending_avatar_note = $2 WHERE id = $1`, [userId, `AI: ${decision} — ${reason}`]);
}
