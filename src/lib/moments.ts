import "server-only";
import { query, queryOne } from "./db";
import { deleteStored } from "./storage";
import {
  FREE_STORAGE_MB,
  FREE_TRANSFER_GB,
  FREE_UPLOADS_PER_MONTH,
  MAX_MOMENTS_PER_DAY,
  MOMENT_HOURS,
  PAUSE_PHOTOS_AT,
  PAUSE_VIDEOS_AT,
} from "./config";

/**
 * Moments: every photo/video is visible for MOMENT_HOURS after it goes live, then it
 * expires and its file is deleted from storage. Rejected/removed posts' files are deleted too.
 * Cleanup runs in the background after normal requests (no scheduled job needed).
 */

/** SQL condition for a moment that's live right now (table alias p). */
export const ACTIVE_SQL = `(p.status = 'live' AND p.expires_at > NOW())`;

/** SQL to set when a moment goes live. */
export const GO_LIVE_SQL = `status = 'live', published_at = COALESCE(published_at, NOW()),
  expires_at = COALESCE(expires_at, NOW() + INTERVAL '${MOMENT_HOURS} hours')`;

let lastCleanup = 0;

/** Expire old moments and delete files nobody can see any more. Cheap; safe to call often. */
export async function cleanupMoments(force = false) {
  if (!force && Date.now() - lastCleanup < 60_000) return;
  lastCleanup = Date.now();

  await query(`UPDATE posts SET status = 'expired', needs_admin = FALSE
                WHERE status = 'live' AND expires_at <= NOW()`);

  const gone = await query<{ id: number; media_key: string }>(
    `SELECT id::int, media_key FROM posts
      WHERE NOT file_deleted
        AND (status IN ('expired', 'removed')
             OR (status = 'rejected' AND created_at < NOW() - INTERVAL '2 days'))
      LIMIT 50`,
  );
  for (const p of gone) {
    await deleteStored(p.media_key);
    await query(`UPDATE posts SET file_deleted = TRUE, thumb = '' WHERE id = $1`, [p.id]);
  }
}

export async function logUpload(userId: number | null, kind: "moment" | "avatar" | "trim", bytes: number) {
  await query(`INSERT INTO upload_log (user_id, kind, bytes) VALUES ($1, $2, $3)`, [userId, kind, bytes]);
}

export async function momentsToday(userId: number) {
  const r = await queryOne<{ n: number }>(
    `SELECT COUNT(*)::int AS n FROM posts WHERE user_id = $1 AND created_at > NOW() - INTERVAL '1 day'`,
    [userId],
  );
  return r?.n ?? 0;
}

export function dailyLimitReached(count: number) {
  return MAX_MOMENTS_PER_DAY > 0 && count >= MAX_MOMENTS_PER_DAY;
}

export interface Usage {
  storageBytes: number;
  uploads30d: number;
  transferBytes30d: number;
  storagePct: number;
  uploadsPct: number;
  transferPct: number;
  videosPaused: boolean;
  photosPaused: boolean;
}

/** How close Famora is to the free storage limits (estimates). */
export async function getUsage(): Promise<Usage> {
  const r = await queryOne<{ storage: string; uploads: number; transfer: string }>(
    `SELECT
       (SELECT COALESCE(SUM(media_bytes), 0) FROM posts WHERE NOT file_deleted)::text AS storage,
       (SELECT COUNT(*) FROM upload_log WHERE created_at > NOW() - INTERVAL '30 days')::int AS uploads,
       (SELECT COALESCE(SUM(p.media_bytes), 0) FROM views v JOIN posts p ON p.id = v.post_id
         WHERE v.created_at > NOW() - INTERVAL '30 days')::text AS transfer`,
  );
  const storageBytes = Number(r?.storage || 0);
  const uploads30d = r?.uploads || 0;
  const transferBytes30d = Number(r?.transfer || 0);
  const storagePct = storageBytes / (FREE_STORAGE_MB * 1024 * 1024);
  const uploadsPct = uploads30d / FREE_UPLOADS_PER_MONTH;
  const transferPct = transferBytes30d / (FREE_TRANSFER_GB * 1024 ** 3);
  const worst = Math.max(storagePct, uploadsPct, transferPct);
  return {
    storageBytes,
    uploads30d,
    transferBytes30d,
    storagePct,
    uploadsPct,
    transferPct,
    videosPaused: worst >= PAUSE_VIDEOS_AT,
    photosPaused: worst >= PAUSE_PHOTOS_AT,
  };
}
