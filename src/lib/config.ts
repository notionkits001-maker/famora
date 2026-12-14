// All the main Famora rules in one place, so they are easy to change.

export const APP_NAME = "Famora";
export const TAGLINE = "Everyone gets a chance.";

// Launch cities. Start with one; add more later.
export const CITIES = ["Jaipur", "Delhi", "Mumbai", "Bengaluru", "Pune", "Lucknow", "Indore"];

export const MIN_AGE = 18;

// Reports: pause a live post after this many reports, or if this share of viewers report it.
export const REPORTS_TO_PAUSE = 3;
export const REPORT_RATE_TO_PAUSE = 0.01;

// Creators become "trusted" (posts go live instantly, AI still checks) after this many approvals with no strikes.
export const APPROVALS_TO_TRUST = 10;
// Note: strikes never ban anyone automatically. Only an admin's Ban button bans a user.

// View-count milestones that send a notification.
export const MILESTONES = [100, 1_000, 10_000, 100_000];

// Upload limits.
export const MAX_PHOTO_MB = 10;
// Longer videos are accepted and automatically cut to the first MAX_VIDEO_SECONDS (keeps storage costs low).
export const MAX_VIDEO_SECONDS = 30;
// Largest video file a phone may send before cutting.
export const MAX_VIDEO_UPLOAD_MB = 100;
export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const VIDEO_TYPES = ["video/mp4", "video/webm", "video/quicktime"];

export const SESSION_DAYS = 30;

// ---------------------------------------------------------------------------
// Moments: every photo/video disappears after this many hours (and its file is deleted).
// ---------------------------------------------------------------------------
export const MOMENT_HOURS = 24;
// Most moments one person can post per day (stops spam from filling storage). 0 = no limit.
export const MAX_MOMENTS_PER_DAY = 10;

// ---------------------------------------------------------------------------
// Free-plan safety meter (Vercel Blob Hobby limits). Famora pauses new video uploads
// before a limit is reached, so the free plan never gets blocked.
// ---------------------------------------------------------------------------
export const FREE_STORAGE_MB = Number(process.env.FREE_STORAGE_MB || 1024); // 1 GB stored
export const FREE_UPLOADS_PER_MONTH = Number(process.env.FREE_UPLOADS_PER_MONTH || 2000); // uploads ("advanced operations")
export const FREE_TRANSFER_GB = Number(process.env.FREE_TRANSFER_GB || 10); // data sent to viewers per month
export const PAUSE_VIDEOS_AT = 0.9; // pause video uploads at 90% of any limit
export const PAUSE_PHOTOS_AT = 0.97; // pause photo uploads at 97%

// Phone-side shrinking targets.
export const VIDEO_MAX_SIDE = 720; // longest side of the shrunk video, in pixels (720p)
export const VIDEO_BITRATE = 1_000_000; // ~1 Mbps -> a 30s moment is about 4 MB
export const PHOTO_MAX_SIDE = 1080;
