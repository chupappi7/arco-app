const OAUTH_TOKEN_URL = 'https://open.tiktokapis.com/v2/oauth/token/';
const CREATOR_INFO_URL = 'https://open.tiktokapis.com/v2/post/publish/creator_info/query/';
const CONTENT_INIT_URL = 'https://open.tiktokapis.com/v2/post/publish/content/init/';
const VIDEO_INIT_URL = 'https://open.tiktokapis.com/v2/post/publish/video/init/';
// Inbox mode: the post lands in the TikTok app as a draft the person posts themselves.
const INBOX_VIDEO_INIT_URL = 'https://open.tiktokapis.com/v2/post/publish/inbox/video/init/';
const STATUS_URL = 'https://open.tiktokapis.com/v2/post/publish/status/fetch/';
// Numbers: user.info.stats for the account, video.list for its posts.
const USER_STATS_URL = 'https://open.tiktokapis.com/v2/user/info/?fields=follower_count,likes_count,video_count,avatar_url';
const VIDEO_LIST_URL = 'https://open.tiktokapis.com/v2/video/list/?fields=id,create_time,title,video_description,share_url,cover_image_url,view_count,like_count,comment_count,share_count';
const VIDEO_QUERY_URL = 'https://open.tiktokapis.com/v2/video/query/?fields=id,view_count,like_count,comment_count,share_count,cover_image_url';

const TRANSIENT_CODES = new Set(['internal_error', 'rate_limit_exceeded']);

export class TikTokError extends Error {
  constructor(message, { code = 'unknown', httpStatus = 0, transient = false } = {}) {
    super(message);
    this.code = code;
    this.httpStatus = httpStatus;
    this.transient = transient;
  }
}

// Post ids are 19-digit numbers, past what a JavaScript number holds exactly,
// and the status endpoint sends them unquoted. Quote any such number before
// parsing so it arrives as the exact string.
async function readBody(res) {
  const text = (await res.text()).replace(/([:\[,]\s*)(-?\d{16,})(?=\s*[,\]}])/g, '$1"$2"');
  try { return JSON.parse(text); } catch { return {}; }
}

function httpFailure(res, body, label) {
  const transient = res.status >= 500 || res.status === 429;
  const code = body?.error?.code || body?.error || `http_${res.status}`;
  const msg = body?.error?.message || body?.error_description || `HTTP ${res.status}`;
  return new TikTokError(`${label}: ${msg}`, { code: String(code), httpStatus: res.status, transient });
}

const TIMEOUT_MS = 20_000;

export function tiktok({ clientKey, clientSecret, fetch }) {
  // A dropped connection or a hung request is a blip, not a verdict: retry it.
  // The timeout also keeps one cron tick from outliving the stuck-post window.
  async function send(url, init, label) {
    try {
      return await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (err) {
      throw new TikTokError(`${label}: ${err.message || 'network error'}`, { code: 'network', transient: true });
    }
  }

  async function oauth(params, label) {
    const res = await send(OAUTH_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_key: clientKey, client_secret: clientSecret, ...params }).toString(),
    }, label);
    const body = await readBody(res);
    if (body.error === 'invalid_grant') {
      throw new TikTokError('Reconnect this account', { code: 'needs_reconnect', httpStatus: res.status });
    }
    if (!res.ok || body.error || !body.access_token) throw httpFailure(res, body, label);
    return body;
  }

  async function v2(url, accessToken, payload, label, method = 'POST') {
    const res = await send(url, {
      method,
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json; charset=UTF-8' },
      body: payload === undefined ? undefined : JSON.stringify(payload),
    }, label);
    const body = await readBody(res);
    if (!res.ok) throw httpFailure(res, body, label);
    const code = body?.error?.code;
    if (code && code !== 'ok') {
      if (code === 'access_token_invalid') {
        throw new TikTokError('Reconnect this account', { code: 'needs_reconnect', httpStatus: res.status });
      }
      throw new TikTokError(`${label}: ${body.error.message || code}`,
        { code, httpStatus: res.status, transient: TRANSIENT_CODES.has(code) });
    }
    return body.data || {};
  }

  return {
    exchangeCode: ({ code, codeVerifier, redirectUri }) => oauth(
      { code, grant_type: 'authorization_code', redirect_uri: redirectUri, code_verifier: codeVerifier },
      'code exchange'),
    refresh: refreshToken => oauth({ grant_type: 'refresh_token', refresh_token: refreshToken }, 'token refresh'),
    creatorInfo: accessToken => v2(CREATOR_INFO_URL, accessToken, undefined, 'creator info'),
    initPhoto: (accessToken, body) => v2(CONTENT_INIT_URL, accessToken, body, 'content init'),
    initVideo: (accessToken, body) => v2(VIDEO_INIT_URL, accessToken, body, 'video init'),
    initInboxVideo: (accessToken, body) => v2(INBOX_VIDEO_INIT_URL, accessToken, body, 'inbox video init'),
    status: (accessToken, publishId) => v2(STATUS_URL, accessToken, { publish_id: publishId }, 'status fetch'),
    userStats: accessToken => v2(USER_STATS_URL, accessToken, undefined, 'tiktok account stats', 'GET').then(d => d.user || {}),
    // Up to 20 posts per call.
    videoStats: (accessToken, ids) => v2(VIDEO_QUERY_URL, accessToken, { filters: { video_ids: ids.slice(0, 20) } }, 'tiktok stats')
      .then(d => d.videos || []),
    // The account's 20 most recent posts, newest first.
    listVideos: accessToken => v2(VIDEO_LIST_URL, accessToken, { max_count: 20 }, 'tiktok video list').then(d => d.videos || []),
    // One page of 20, newest first; pass the cursor it returns for the next.
    videoPage: (accessToken, cursor) => v2(VIDEO_LIST_URL, accessToken, { max_count: 20, ...(cursor ? { cursor } : {}) }, 'tiktok video list')
      .then(d => ({ videos: d.videos || [], cursor: d.cursor ?? null, has_more: !!d.has_more })),
  };
}

export const makeTikTok = env => tiktok({
  clientKey: env.TIKTOK_CLIENT_KEY, clientSecret: env.TIKTOK_CLIENT_SECRET, fetch: (...a) => fetch(...a),
});

export function buildPhotoBody({ title, caption, imageUrls, coverIndex, settings }) {
  return {
    media_type: 'PHOTO',
    post_mode: 'DIRECT_POST',
    post_info: {
      title,
      description: caption,
      privacy_level: settings.privacy_level,
      disable_comment: !!settings.disable_comment,
      // Always on: a slideshow without TikTok's recommended track goes out silent.
      auto_add_music: true,
      brand_organic_toggle: !!settings.brand_organic,
      brand_content_toggle: !!settings.branded_content,
    },
    source_info: { source: 'PULL_FROM_URL', photo_images: imageUrls, photo_cover_index: coverIndex },
  };
}

// Inbox drafts: TikTok keeps a photo post's title and description in the
// draft; a video draft takes no text, so its caption is copied from Publisher.
export function buildInboxPhotoBody({ title, caption, imageUrls, coverIndex }) {
  return {
    media_type: 'PHOTO',
    post_mode: 'MEDIA_UPLOAD',
    post_info: { title, description: caption },
    source_info: { source: 'PULL_FROM_URL', photo_images: imageUrls, photo_cover_index: coverIndex },
  };
}

export const buildInboxVideoBody = ({ videoUrl }) => ({ source_info: { source: 'PULL_FROM_URL', video_url: videoUrl } });

// A video has one text field, title, which is its caption (2,200 characters).
export function buildVideoBody({ title, caption, videoUrl, settings }) {
  return {
    post_info: {
      title: caption || title,
      privacy_level: settings.privacy_level,
      disable_comment: !!settings.disable_comment,
      disable_duet: !!settings.disable_duet,
      disable_stitch: !!settings.disable_stitch,
      brand_organic_toggle: !!settings.brand_organic,
      brand_content_toggle: !!settings.branded_content,
    },
    source_info: { source: 'PULL_FROM_URL', video_url: videoUrl },
  };
}

// Tests put a fake client on env.__tk; production builds a real one.
export const tkFor = env => env.__tk || makeTikTok(env);
