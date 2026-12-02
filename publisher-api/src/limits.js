export const MAX_ACCOUNTS = 25;
export const MAX_QUEUED = 200;
export const MAX_IMAGES = 35;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_WORKSPACE_BYTES = 20 * 1024 * 1024 * 1024;
// A library video is removed this long after its last post went out, unless
// another post still waits to use it.
export const KEEP_POSTED_VIDEO = 30 * 86400;
export const MIN_LEAD_SECONDS = 5 * 60;
export const KEEP_AFTER_DONE = 7 * 86400;
export const KEEP_UNATTACHED = 86400;
export const SESSION_TTL = 30 * 86400;
export const RETRY_DELAYS = [60, 300, 600]; // seconds before retries 1, 2, 3
export const PER_ACCOUNT_PER_TICK = 5;
export const PUBLISH_TIMEOUT = 3600;
export const PRIVACY = ['PUBLIC_TO_EVERYONE', 'MUTUAL_FOLLOW_FRIENDS', 'FOLLOWER_OF_CREATOR', 'SELF_ONLY'];

// Instagram's content publishing API: carousels hold 10, captions 2,200
// characters with at most 30 hashtags, and images must be JPEG.
export const IG_MAX_IMAGES = 10;
export const IG_MAX_CAPTION = 2200;
export const IG_MAX_HASHTAGS = 30;

// Outbound calls (TikTok, Meta) one cron tick may make. Workers on the free
// plan allow 50 per invocation, and one post to ten accounts at the same
// minute would blow straight through that; whatever does not fit waits a minute.
export const TICK_FETCH_BUDGET = 45;
export const POLL_RESERVE = 10;

export const MAX_BRANDS = 25;
export const FB_MAX_CAPTION = 63206;
export const MAX_DRAFTS = 200;
export const AI_DAILY_LIMIT = 50;
export const MAX_LIBRARY = 500;

// Video: one file per post, kept in the library and never copied. 100 MB is
// the request body cap of the Workers free plan, and uploads go straight to
// the Worker in one request.
export const MAX_VIDEO_BYTES = 100 * 1024 * 1024;
export const UPLOAD_TICKET_TTL = 3600;
export const TIKTOK_VIDEO_CAPTION = 2200;
export const IG_REEL_MIN_MS = 3000;
export const IG_REEL_MAX_MS = 15 * 60 * 1000;
export const FB_VIDEO_MAX_MS = 20 * 60 * 1000;
export const MAX_FOLDERS = 300;
// YouTube: a title up to 100 characters, a description up to 5000; a vertical
// video up to 3 minutes is a Short. Channels that are not verified with a
// phone number can upload up to 15 minutes.
export const YT_MAX_TITLE = 100;
export const YT_MAX_DESCRIPTION = 5000;
export const YT_SHORTS_MAX_MS = 180_000;
export const YT_VIDEO_MAX_MS = 15 * 60_000;
export const YT_PRIVACY = ['public', 'unlisted', 'private'];

// Threads: posts up to 500 characters, carousels of 2 to 20, videos up to 5 minutes.
export const TH_MAX_IMAGES = 20;
export const TH_MAX_CAPTION = 500;
export const TH_VIDEO_MAX_MS = 5 * 60_000;
// TikTok inbox mode: at most 5 drafts waiting per account in any 24 hours,
// until the person posts them. A sent draft is checked every 10 minutes for
// 14 days to learn when it went live.
export const INBOX_MAX_PENDING = 5;
export const INBOX_CHECK_EVERY = 600;
export const INBOX_WATCH = 14 * 86400;
