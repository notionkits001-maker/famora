import "server-only";
import { query, queryOne } from "./db";
import { mediaUrl } from "./storage";
import { MILESTONES, REPORTS_TO_PAUSE, REPORT_RATE_TO_PAUSE } from "./config";
import { ACTIVE_SQL } from "./moments";

// ---------------------------------------------------------------------------
// Shapes sent to the website
// ---------------------------------------------------------------------------

export interface PostView {
  id: number;
  mediaType: "photo" | "video";
  mediaUrl: string;
  thumbUrl: string;
  expiresAt: string | null;
  caption: string;
  city: string;
  status: string;
  moderationNote: string;
  createdAt: string;
  impressions: number;
  completions: number;
  likes: number;
  comments: number;
  saves: number;
  shares: number;
  likedByMe: boolean;
  savedByMe: boolean;
  followingAuthor: boolean;
  author: {
    id: number;
    username: string;
    displayName: string;
    avatarUrl: string;
    trustLevel: string;
  };
}

interface PostRow {
  id: number;
  media_type: "photo" | "video";
  media_key: string;
  thumb: string;
  expires_at: string | Date | null;
  caption: string;
  city: string;
  status: string;
  moderation_note: string;
  created_at: string | Date;
  impressions: number;
  completions: number;
  likes_count: number;
  comments_count: number;
  saves_count: number;
  shares_count: number;
  liked_by_me: boolean;
  saved_by_me: boolean;
  following_author: boolean;
  author_id: number;
  username: string;
  display_name: string;
  avatar_url: string;
  trust_level: string;
}

/** Columns for a post; $1 must be the viewer's user id (or 0 when logged out). */
const POST_SELECT = `
  SELECT p.id::int, p.media_type, p.media_key, p.thumb, p.expires_at, p.caption, p.city, p.status,
         p.moderation_note, p.created_at, p.impressions, p.completions, p.likes_count,
         p.comments_count, p.saves_count, p.shares_count,
         EXISTS (SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.user_id = $1) AS liked_by_me,
         EXISTS (SELECT 1 FROM saves s WHERE s.post_id = p.id AND s.user_id = $1) AS saved_by_me,
         EXISTS (SELECT 1 FROM follows f WHERE f.followee_id = p.user_id AND f.follower_id = $1) AS following_author,
         u.id::int AS author_id, u.username, u.display_name, u.avatar_url, u.trust_level
    FROM posts p JOIN users u ON u.id = p.user_id`;

function toView(r: PostRow): PostView {
  return {
    id: r.id,
    mediaType: r.media_type,
    mediaUrl: mediaUrl(r.media_key),
    thumbUrl: r.thumb || "",
    expiresAt: r.expires_at ? new Date(r.expires_at).toISOString() : null,
    caption: r.caption,
    city: r.city,
    status: r.status,
    moderationNote: r.moderation_note,
    createdAt: new Date(r.created_at).toISOString(),
    impressions: r.impressions,
    completions: r.completions,
    likes: r.likes_count,
    comments: r.comments_count,
    saves: r.saves_count,
    shares: r.shares_count,
    likedByMe: r.liked_by_me,
    savedByMe: r.saved_by_me,
    followingAuthor: r.following_author,
    author: {
      id: r.author_id,
      username: r.username,
      displayName: r.display_name || r.username,
      avatarUrl: mediaUrl(r.avatar_url),
      trustLevel: r.trust_level,
    },
  };
}

// ---------------------------------------------------------------------------
// The feed
// ---------------------------------------------------------------------------

/**
 * Launch feed: every live post is shown to everybody.
 * 1. Posts the viewer hasn't seen yet, newest first.
 * 2. When those run out, recent posts they've already seen, so the feed never looks empty.
 */
export async function getFeed(viewerId: number, limit = 10): Promise<PostView[]> {
  const fresh = await query<PostRow>(
    `${POST_SELECT}
      WHERE ${ACTIVE_SQL} AND u.banned = FALSE AND p.user_id <> $1
        AND NOT EXISTS (SELECT 1 FROM views v WHERE v.post_id = p.id AND v.user_id = $1)
      ORDER BY p.published_at DESC NULLS LAST
      LIMIT $2`,
    [viewerId, limit],
  );
  if (fresh.length >= limit) return fresh.map(toView);

  const exclude = fresh.map((r) => r.id);
  const filler = await query<PostRow>(
    `${POST_SELECT}
      WHERE ${ACTIVE_SQL} AND u.banned = FALSE AND p.user_id <> $1
        AND NOT (p.id = ANY($2::bigint[]))
      ORDER BY p.published_at DESC NULLS LAST
      LIMIT $3`,
    [viewerId, exclude, limit - fresh.length],
  );
  return [...fresh, ...filler].map(toView);
}

async function notify(userId: number, kind: string, message: string, postId?: number, actorId?: number) {
  await query(
    `INSERT INTO notifications (user_id, kind, message, post_id, actor_id) VALUES ($1, $2, $3, $4, $5)`,
    [userId, kind, message, postId ?? null, actorId ?? null],
  );
}

/** Record that a viewer saw a post (counted once per person). */
export async function recordView(postId: number, viewerId: number, completed: boolean) {
  const post = await queryOne<{ user_id: number; status: string }>(
    `SELECT p.user_id::int, p.status FROM posts p WHERE p.id = $1 AND ${ACTIVE_SQL}`,
    [postId],
  );
  if (!post || post.user_id === viewerId) return;

  const existing = await queryOne<{ completed: boolean }>(
    `SELECT completed FROM views WHERE post_id = $1 AND user_id = $2`,
    [postId, viewerId],
  );

  if (!existing) {
    await query(
      `INSERT INTO views (post_id, user_id, completed) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
      [postId, viewerId, completed],
    );
    const p = await queryOne<{ impressions: number }>(
      `UPDATE posts SET impressions = impressions + 1, completions = completions + $2
        WHERE id = $1 RETURNING impressions`,
      [postId, completed ? 1 : 0],
    );
    if (p && MILESTONES.includes(p.impressions)) {
      await notify(post.user_id, "milestone", `Your post reached ${p.impressions.toLocaleString("en-IN")} people!`, postId);
    }
  } else if (completed && !existing.completed) {
    await query(`UPDATE views SET completed = TRUE WHERE post_id = $1 AND user_id = $2`, [postId, viewerId]);
    await query(`UPDATE posts SET completions = completions + 1 WHERE id = $1`, [postId]);
  }
}

// ---------------------------------------------------------------------------
// Interactions
// ---------------------------------------------------------------------------

export async function toggleLike(postId: number, userId: number) {
  const removed = await query(`DELETE FROM likes WHERE post_id = $1 AND user_id = $2 RETURNING 1`, [postId, userId]);
  if (removed.length) {
    await query(`UPDATE posts SET likes_count = GREATEST(likes_count - 1, 0) WHERE id = $1`, [postId]);
    return false;
  }
  await query(`INSERT INTO likes (post_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [postId, userId]);
  const p = await queryOne<{ user_id: number }>(
    `UPDATE posts SET likes_count = likes_count + 1 WHERE id = $1 RETURNING user_id::int`,
    [postId],
  );
  if (p && p.user_id !== userId) {
    const actor = await queryOne<{ username: string }>(`SELECT username FROM users WHERE id = $1`, [userId]);
    await notify(p.user_id, "like", `@${actor?.username} liked your post.`, postId, userId);
  }
  return true;
}

export async function toggleSave(postId: number, userId: number) {
  const removed = await query(`DELETE FROM saves WHERE post_id = $1 AND user_id = $2 RETURNING 1`, [postId, userId]);
  if (removed.length) {
    await query(`UPDATE posts SET saves_count = GREATEST(saves_count - 1, 0) WHERE id = $1`, [postId]);
    return false;
  }
  await query(`INSERT INTO saves (post_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [postId, userId]);
  await query(`UPDATE posts SET saves_count = saves_count + 1 WHERE id = $1`, [postId]);
  return true;
}

export async function recordShare(postId: number) {
  await query(`UPDATE posts SET shares_count = shares_count + 1 WHERE id = $1`, [postId]);
}

export async function addComment(postId: number, userId: number, body: string) {
  const c = await queryOne<{ id: number }>(
    `INSERT INTO comments (post_id, user_id, body) VALUES ($1, $2, $3) RETURNING id::int`,
    [postId, userId, body],
  );
  const p = await queryOne<{ user_id: number }>(
    `UPDATE posts SET comments_count = comments_count + 1 WHERE id = $1 RETURNING user_id::int`,
    [postId],
  );
  if (p && p.user_id !== userId) {
    const actor = await queryOne<{ username: string }>(`SELECT username FROM users WHERE id = $1`, [userId]);
    await notify(p.user_id, "comment", `@${actor?.username} commented: "${body.slice(0, 80)}"`, postId, userId);
  }
  return c?.id;
}

export async function getComments(postId: number) {
  const rows = await query<{
    id: number;
    body: string;
    created_at: string | Date;
    username: string;
    avatar_url: string;
  }>(
    `SELECT c.id::int, c.body, c.created_at, u.username, u.avatar_url
       FROM comments c JOIN users u ON u.id = c.user_id
      WHERE c.post_id = $1 AND u.banned = FALSE
      ORDER BY c.created_at ASC LIMIT 200`,
    [postId],
  );
  return rows.map((r) => ({
    id: r.id,
    body: r.body,
    createdAt: new Date(r.created_at).toISOString(),
    username: r.username,
    avatarUrl: mediaUrl(r.avatar_url),
  }));
}

/** Report a post. Pauses it automatically when enough people report it. */
export async function reportPost(postId: number, userId: number, reason: string) {
  const inserted = await query(
    `INSERT INTO reports (post_id, user_id, reason) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING 1`,
    [postId, userId, reason],
  );
  if (!inserted.length) return { paused: false, already: true };

  const p = await queryOne<{ reports_count: number; impressions: number; status: string }>(
    `UPDATE posts SET reports_count = reports_count + 1 WHERE id = $1
     RETURNING reports_count, impressions, status`,
    [postId],
  );
  if (!p || p.status !== "live") return { paused: false, already: false };

  const tooMany = p.reports_count >= REPORTS_TO_PAUSE;
  const highRate = p.impressions >= 100 && p.reports_count / p.impressions >= REPORT_RATE_TO_PAUSE;
  if (tooMany || highRate) {
    await query(
      `UPDATE posts SET status = 'paused', needs_admin = TRUE, moderation_note = $2 WHERE id = $1`,
      [postId, `Paused after ${p.reports_count} reports (latest: ${reason}).`],
    );
    return { paused: true, already: false };
  }
  return { paused: false, already: false };
}

export async function toggleFollow(followerId: number, followeeId: number) {
  if (followerId === followeeId) return false;
  const removed = await query(
    `DELETE FROM follows WHERE follower_id = $1 AND followee_id = $2 RETURNING 1`,
    [followerId, followeeId],
  );
  if (removed.length) return false;
  await query(`INSERT INTO follows (follower_id, followee_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [
    followerId,
    followeeId,
  ]);
  const actor = await queryOne<{ username: string }>(`SELECT username FROM users WHERE id = $1`, [followerId]);
  await notify(followeeId, "follow", `@${actor?.username} started following you.`, undefined, followerId);
  return true;
}

// ---------------------------------------------------------------------------
// Pages
// ---------------------------------------------------------------------------

export async function getPost(postId: number, viewerId: number, isAdmin = false) {
  const row = await queryOne<PostRow & { owner: boolean }>(`${POST_SELECT} WHERE p.id = $2`, [viewerId, postId]);
  if (!row) return null;
  const live = row.status === "live" && (!row.expires_at || new Date(row.expires_at).getTime() > Date.now());
  const ownOrAdmin = row.author_id === viewerId || isAdmin;
  const visible = live || (ownOrAdmin && ["pending", "paused", "live"].includes(row.status));
  return visible ? toView(row) : null;
}

export async function getUserPosts(userId: number, viewerId: number) {
  const own = userId === viewerId;
  const rows = await query<PostRow>(
    `${POST_SELECT} WHERE p.user_id = $2 ${own ? `AND (${ACTIVE_SQL} OR p.status IN ('pending', 'paused'))` : `AND ${ACTIVE_SQL}`}
      ORDER BY p.created_at DESC LIMIT 120`,
    [viewerId, userId],
  );
  return rows.map(toView);
}

export async function getSavedPosts(userId: number) {
  const rows = await query<PostRow>(
    `${POST_SELECT} JOIN saves sv ON sv.post_id = p.id AND sv.user_id = $1
      WHERE ${ACTIVE_SQL} ORDER BY sv.created_at DESC LIMIT 120`,
    [userId],
  );
  return rows.map(toView);
}

export async function getExplore(viewerId: number) {
  const rows = await query<PostRow>(
    `${POST_SELECT}
      WHERE ${ACTIVE_SQL} AND u.banned = FALSE
      ORDER BY (p.completions + p.likes_count + 2 * p.saves_count + 3 * p.shares_count)::float
                 / GREATEST(p.impressions, 10) DESC,
               p.published_at DESC
      LIMIT 60`,
    [viewerId],
  );
  return rows.map(toView);
}

export async function searchUsers(term: string) {
  const like = `%${term.replace(/[%_\\]/g, (c) => "\\" + c)}%`;
  const rows = await query<{ id: number; username: string; display_name: string; avatar_url: string; city: string }>(
    `SELECT id::int, username, display_name, avatar_url, city FROM users
      WHERE banned = FALSE AND (username ILIKE $1 OR display_name ILIKE $1)
      ORDER BY username LIMIT 30`,
    [like],
  );
  return rows.map((r) => ({ ...r, avatar_url: mediaUrl(r.avatar_url) }));
}

/** Top creators in a city this week (by unique viewers on their posts). */
export async function getLeaderboard(city: string) {
  const rows = await query<{
    id: number;
    username: string;
    display_name: string;
    avatar_url: string;
    views: number;
    completed: number;
  }>(
    `SELECT u.id::int, u.username, u.display_name, u.avatar_url,
            COUNT(*)::int AS views, COUNT(*) FILTER (WHERE v.completed)::int AS completed
       FROM views v
       JOIN posts p ON p.id = v.post_id
       JOIN users u ON u.id = p.user_id
      WHERE v.created_at > NOW() - INTERVAL '7 days'
        AND p.city = $1 AND p.status IN ('live', 'expired') AND u.banned = FALSE
      GROUP BY u.id
      ORDER BY views DESC, completed DESC
      LIMIT 50`,
    [city],
  );
  return rows.map((r) => ({ ...r, avatar_url: mediaUrl(r.avatar_url) }));
}

export async function getProfile(username: string, viewerId: number) {
  const u = await queryOne<{
    id: number;
    username: string;
    display_name: string;
    bio: string;
    website: string;
    avatar_url: string;
    city: string;
    trust_level: string;
    posts: number;
    followers: number;
    following: number;
    followed_by_me: boolean;
  }>(
    `SELECT u.id::int, u.username, u.display_name, u.bio, u.website, u.avatar_url, u.city, u.trust_level,
            (SELECT COUNT(*)::int FROM posts p WHERE p.user_id = u.id AND ${ACTIVE_SQL}) AS posts,
            (SELECT COUNT(*)::int FROM follows f WHERE f.followee_id = u.id) AS followers,
            (SELECT COUNT(*)::int FROM follows f WHERE f.follower_id = u.id) AS following,
            EXISTS (SELECT 1 FROM follows f WHERE f.followee_id = u.id AND f.follower_id = $2) AS followed_by_me
       FROM users u WHERE u.username = $1 AND u.banned = FALSE`,
    [username.toLowerCase(), viewerId],
  );
  if (!u) return null;
  return { ...u, avatar_url: mediaUrl(u.avatar_url) };
}

export async function getAdminQueue() {
  const rows = await query<PostRow & { reports_count: number; ai_decision: string; email: string; strikes: number }>(
    `SELECT p.id::int, p.media_type, p.media_key, p.thumb, p.expires_at, p.caption, p.city, p.status,
            p.moderation_note, p.created_at, p.impressions, p.completions, p.likes_count,
            p.comments_count, p.saves_count, p.shares_count, p.reports_count, p.ai_decision,
            FALSE AS liked_by_me, FALSE AS saved_by_me, FALSE AS following_author,
            u.id::int AS author_id, u.username, u.display_name, u.avatar_url, u.trust_level,
            u.email, u.strikes
       FROM posts p JOIN users u ON u.id = p.user_id
      WHERE (p.needs_admin OR p.status IN ('pending', 'paused')) AND p.status NOT IN ('rejected','removed')
      ORDER BY p.created_at ASC LIMIT 100`,
  );
  return rows.map((r) => ({
    ...toView(r),
    reports: r.reports_count,
    aiDecision: r.ai_decision,
    authorEmail: r.email,
    authorStrikes: r.strikes,
  }));
}

/** True if a post existed but its 24-hour moment is over. */
export async function isExpiredMoment(postId: number) {
  const r = await queryOne<{ expired: boolean }>(
    `SELECT (status = 'expired' OR (status = 'live' AND expires_at <= NOW())) AS expired FROM posts WHERE id = $1`,
    [postId],
  );
  return Boolean(r?.expired);
}
