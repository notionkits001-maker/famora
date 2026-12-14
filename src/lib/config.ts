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
