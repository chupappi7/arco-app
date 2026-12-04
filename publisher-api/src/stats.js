// Numbers from the platforms. The cron reads a few posts and accounts each
// minute with whatever outbound calls publishing left over: a post is read
// every 3 hours for its first 3 days, then daily until it is 30 days old;
// an account's followers every 6 hours, kept one row per day for trends.
//
// TikTok needs user.info.stats and video.list. Accounts connected before
// those scopes were requested lack them until they reconnect; such an account
// is left alone for a week at a time, the way Instagram insights are.

import { now, HttpError } from './http.js';
import { accessTokenFor } from './accounts.js';
import { wsOf, inScope } from './scope.js';
import { postJson } from './posts.js';
import { parseTags } from './folders.js';

// A post with its folder's tags (batch, version, hook...), to tell posts apart.
const withTags = (env, r) => ({ ...postJson(env, r), tags: parseTags(r.folder_tags) });
import { ytFor } from './youtube.js';
import { warmup } from './warmup.js';
import { randomToken } from './crypto.js';
import { INBOX_WATCH } from './limits.js';

const DAY = 86400;
export const FOLLOW_FOR = 30 * DAY;
const YOUNG = 3 * DAY;
const YOUNG_EVERY = 3 * 3600;
// The first hours are read hourly, so the 1h snapshot lands near 1h.
const FRESH = 6 * 3600;
const FRESH_EVERY = 3600;
// Fixed ages a post's numbers are kept at. A read counts for an age when the
// post is at least that old but not yet twice as old, so a late first read
// (TikTok can hand over a post's id hours late) is not filed as "1h".
export const SNAPSHOT_AGES = [['1h', 3600], ['24h', DAY], ['3d', 3 * DAY], ['7d', 7 * DAY]];
export const snapshotAge = age => SNAPSHOT_AGES.filter(([, s]) => age >= s && age < 2 * s).map(([k]) => k).pop() || null;
const ACCOUNT_EVERY = 6 * 3600;
const INSIGHTS_RETRY = 7 * DAY;
const ID_EVERY = 15 * 60;
const ID_MATCH = 3600;
export const STATS_PER_TICK = 6;

const utcDay = t => new Date(t * 1000).toISOString().slice(0, 10);
const count = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
// Graph says "no permission" as code 10, 200-299, or a 100 about permissions.
const denied = err => /^(10|2\d\d)$/.test(String(err.code)) || err.code === 'scope_not_authorized'
  || /permission|scope/i.test(err.message || '');
const resting = (a, t) => a.insights_denied_at && a.insights_denied_at > t - INSIGHTS_RETRY;
async function rest(env, account, t) {
  await env.DB.prepare('UPDATE accounts SET insights_denied_at = ? WHERE id = ?').bind(t, account.id).run();
  account.insights_denied_at = t;
}

async function markReconnect(env, accountId) {
  await env.DB.prepare('UPDATE accounts SET needs_reconnect = 1 WHERE id = ?').bind(accountId).run();
}

// Instagram: likes and comments always; views, reach, saves and shares when the
// token has the insights permission. Without it, the account is not asked
// again for a week, so each read stays one call.
async function readInstagram(env, mt, token, post, account, t) {
  const tryInsights = !account.insights_denied_at || account.insights_denied_at < t - INSIGHTS_RETRY;
  let r;
  try {
    r = await mt.igMediaStats(token, post.public_post_id, { insights: tryInsights });
    if (tryInsights && account.insights_denied_at) {
      await env.DB.prepare('UPDATE accounts SET insights_denied_at = NULL WHERE id = ?').bind(account.id).run();
      account.insights_denied_at = null;
    }
  } catch (err) {
    // Without insights the basic counts may still work (an unsupported
    // metric fails the whole call too).
    if (!tryInsights || err.code === 'needs_reconnect' || err.transient) throw err;
    if (denied(err)) {
      await env.DB.prepare('UPDATE accounts SET insights_denied_at = ? WHERE id = ?').bind(t, account.id).run();
      account.insights_denied_at = t;
    }
    r = await mt.igMediaStats(token, post.public_post_id);
  }
  const s = { likes: count(r.like_count), comments: count(r.comments_count) };
  for (const m of r.insights?.data || []) {
    const v = m.values?.[0]?.value ?? m.total_value?.value;
    const key = { views: 'views', reach: 'reach', saved: 'saves', shares: 'shares' }[m.name];
    if (key && v !== undefined) s[key] = count(v);
  }
  return s;
}

// Without pages_read_user_content Facebook refuses to read the post at all;
// the account is then left alone for a week, like Instagram insights.
// Threads: views, likes, replies, reposts, quotes and shares in one call.
async function readThreads(env, mt, token, post) {
  const r = await mt.thMediaStats(token, post.public_post_id);
  const v = {};
  for (const m of r.data || []) v[m.name] = count(m.values?.[0]?.value ?? m.total_value?.value);
  const add = (...k) => k.some(x => v[x] != null) ? k.reduce((n, x) => n + (v[x] || 0), 0) : null;
  return { views: v.views ?? null, likes: v.likes ?? null, comments: v.replies ?? null, shares: add('reposts', 'quotes', 'shares') };
}

async function readFacebook(env, mt, token, post, account, t) {
  if (account.insights_denied_at && account.insights_denied_at > t - INSIGHTS_RETRY) return null;
  let r;
  try { r = await mt.fbPostStats(token, post.public_post_id, { insights: true }); }
  catch (err) {
    if (!denied(err)) throw err;
    // Pages connected before read_insights still give the basic counts.
    try { r = await mt.fbPostStats(token, post.public_post_id); }
    catch (err2) {
      if (!denied(err2)) throw err2;
      await env.DB.prepare('UPDATE accounts SET insights_denied_at = ? WHERE id = ?').bind(t, account.id).run();
      account.insights_denied_at = t;
      return null;
    }
  }
  const s = { likes: count(r.reactions?.summary?.total_count), comments: count(r.comments?.summary?.total_count),
    shares: count(r.shares?.count) };
  for (const m of r.insights?.data || []) {
    const key = { post_media_view: 'views', post_total_media_view_unique: 'reach' }[m.name];
    if (key) s[key] = count(m.values?.[0]?.value);
  }
  return s;
}

// TikTok hands over a public post's id only once its moderation is done,
// often after publishing has finished, and without the id the post's numbers
// cannot be read. So ask again (every 15 minutes, for as long as the post is
// followed), and when TikTok's status no longer knows the post, find it in the
// account's own recent posts by the time it went out: one unclaimed post
// within the hour, nearest first. Returns the calls spent.
// How far a listed post's time is from when this post went out, or null when
// it cannot be this post. An inbox draft goes out when the person posts it,
// any time between being sent and Publisher seeing it published.
const inboxOf = p => { try { return !!JSON.parse(p.settings || '{}').inbox; } catch { return false; } };
const matchGap = (p, ct) => {
  if (!ct) return null;
  if (inboxOf(p)) return ct >= p.scheduled_at - ID_MATCH && ct <= p.updated_at + ID_MATCH ? Math.abs(ct - p.updated_at) : null;
  const d = Math.abs(ct - p.scheduled_at);
  return d <= ID_MATCH ? d : null;
};
// Links a post to a TikTok id. A post imported from the account's list under
// that id was this one all along, so it goes.
async function linkTikTok(env, postId, accountId, id) {
  const dup = await env.DB.prepare(`SELECT id FROM posts WHERE account_id = ? AND public_post_id = ? AND source = 'import'`).bind(accountId, String(id)).first();
  await env.DB.batch([
    ...(dup ? [env.DB.prepare('DELETE FROM post_snapshots WHERE post_id = ?').bind(dup.id), env.DB.prepare('DELETE FROM posts WHERE id = ?').bind(dup.id)] : []),
    env.DB.prepare('UPDATE posts SET public_post_id = ?, stats_at = NULL WHERE id = ?').bind(String(id), postId),
  ]);
}

async function findTikTokIds(env, tk, load, t, budget) {
  const { results } = await env.DB.prepare(`SELECT p.id, p.account_id, p.publish_id, p.scheduled_at, p.settings, p.updated_at FROM posts p
      JOIN accounts a ON a.id = p.account_id
      WHERE p.status = 'published' AND a.platform = 'tiktok' AND a.needs_reconnect = 0 AND p.public_post_id IS NULL
        AND p.scheduled_at > ? AND (p.stats_at IS NULL OR p.stats_at < ?)
      ORDER BY COALESCE(p.stats_at, 0) LIMIT ?`).bind(t - FOLLOW_FOR, t - ID_EVERY, budget).all();
  let spent = 0;
  const lists = new Map();
  for (const p of results) {
    let id = null;
    try {
      const { token } = await load(p.account_id);
      if (p.publish_id) {
        spent++;
        try { id = (await tk.status(token, p.publish_id)).publicaly_available_post_id?.[0] ?? null; } catch {}
      }
      if (!id) {
        if (!lists.has(p.account_id)) { spent++; lists.set(p.account_id, await tk.listVideos(token).catch(() => [])); }
        const { results: taken } = await env.DB.prepare(`SELECT public_post_id FROM posts WHERE account_id = ? AND public_post_id IS NOT NULL
            AND (source IS NULL OR source != 'import')`).bind(p.account_id).all();
        const claimed = new Set(taken.map(r => String(r.public_post_id)));
        const near = lists.get(p.account_id).filter(v => !claimed.has(String(v.id)) && matchGap(p, v.create_time) != null)
          .sort((a, b) => matchGap(p, a.create_time) - matchGap(p, b.create_time));
        if (near.length) id = near[0].id;
      }
    } catch (err) { console.error('tiktok id', p.id, err.message); }
    if (id) await linkTikTok(env, p.id, p.account_id, id);
    else await env.DB.prepare('UPDATE posts SET stats_at = ? WHERE id = ?').bind(t, p.id).run();
  }
  return spent;
}

// Posts made outside Publisher (in the TikTok app, in TikTok Studio) come in
// from the account's own list, so Analytics and Warm-up see every post. The
// first pass reads back through the whole list, a few pages a tick, keeping
// its place in import_cursor; after that, the newest page every few hours,
// which also refreshes those posts' numbers. A listed post that may still be
// one of Publisher's own (too new, or a draft or post not yet linked) waits.
export const IMPORT_EVERY = 3 * 3600;
export const IMPORT_PAGES = 10;
const IMPORT_HOLD = 2 * 3600;
const ttStats = v => ({ views: count(v.view_count), likes: count(v.like_count), comments: count(v.comment_count),
  shares: count(v.share_count), cover: v.cover_image_url || undefined });

async function importTikTok(env, tk, load, t, budget) {
  const { results: accs } = await env.DB.prepare(`SELECT id, workspace_id, imported_at, import_cursor, insights_denied_at FROM accounts
      WHERE platform = 'tiktok' AND needs_reconnect = 0 AND (insights_denied_at IS NULL OR insights_denied_at < ?)
        AND (imported_at IS NULL OR import_cursor IS NOT NULL OR imported_at < ?)
      ORDER BY COALESCE(imported_at, 0) LIMIT 1`).bind(t - INSIGHTS_RETRY, t - IMPORT_EVERY).all();
  let spent = 0;
  for (const a of accs) {
    try {
      const { account, token } = await load(a.id);
      const back = !a.imported_at || a.import_cursor != null;
      const pages = back ? Math.max(1, Math.min(IMPORT_PAGES, budget)) : 1;
      const videos = [];
      let cursor = a.import_cursor ?? null, more = false;
      for (let i = 0; i < pages; i++) {
        spent++;
        let page;
        try { page = await tk.videoPage(token, cursor); }
        catch (err) { if (!denied(err)) throw err; await rest(env, account, t); return spent; }
        videos.push(...page.videos);
        more = page.has_more && page.cursor != null;
        if (!more) break;
        cursor = page.cursor;
      }
      const { results: own } = await env.DB.prepare(`SELECT id, public_post_id, source, status, scheduled_at, settings, updated_at
          FROM posts WHERE account_id = ? AND status IN ('published', 'publishing', 'inbox')`).bind(a.id).all();
      const held = new Map(own.filter(p => p.public_post_id).map(p => [String(p.public_post_id), p]));
      const loose = own.filter(p => p.status === 'published' && !p.public_post_id);
      const waiting = own.filter(p => p.status !== 'published' && p.scheduled_at > t - INBOX_WATCH);
      const stmts = [];
      for (const v of videos) {
        const vid = String(v.id), ct = Number(v.create_time) || 0;
        const have = held.get(vid);
        if (have) {
          if (have.source === 'import') stmts.push(env.DB.prepare(`UPDATE posts SET stats = ?, stats_at = ?, caption = ?, title = ?, post_url = COALESCE(?, post_url)
              WHERE id = ?`).bind(JSON.stringify(ttStats(v)), t, v.video_description || '', v.title || '', v.share_url || null, have.id));
          continue;
        }
        if (!ct || ct > t - IMPORT_HOLD) continue;
        const near = loose.filter(p => matchGap(p, ct) != null).sort((x, y) => matchGap(x, ct) - matchGap(y, ct))[0];
        if (near) {
          stmts.push(env.DB.prepare('UPDATE posts SET public_post_id = ?, stats_at = NULL WHERE id = ?').bind(vid, near.id));
          loose.splice(loose.indexOf(near), 1);
          continue;
        }
        if (waiting.some(p => p.scheduled_at - ID_MATCH <= ct)) continue;
        stmts.push(env.DB.prepare(`INSERT INTO posts (id, workspace_id, account_id, status, title, caption, image_keys, settings,
            scheduled_at, next_attempt_at, public_post_id, post_url, source, stats, stats_at, created_at, updated_at)
            VALUES (?, ?, ?, 'published', ?, ?, '[]', '{}', ?, ?, ?, ?, 'import', ?, ?, ?, ?)`)
          .bind('pst_' + randomToken('', 8), a.workspace_id, a.id, v.title || '', v.video_description || '', ct, ct, vid,
            v.share_url || null, JSON.stringify(ttStats(v)), t, t, t));
      }
      stmts.push(env.DB.prepare('UPDATE accounts SET imported_at = ?, import_cursor = ? WHERE id = ?').bind(t, back && more ? String(cursor) : null, a.id));
      await env.DB.batch(stmts);
    } catch (err) {
      if (err.code === 'needs_reconnect') await markReconnect(env, a.id);
      else { console.error('tiktok import', a.id, err.message); await env.DB.prepare('UPDATE accounts SET imported_at = ?, import_cursor = NULL WHERE id = ?').bind(t, a.id).run(); }
    }
  }
  return spent;
}

export async function refreshStats(env, mt, tk, t = now(), budget = STATS_PER_TICK) {
  const done = { posts: 0, accounts: 0 };
  if (budget <= 0) return done;
  const accounts = new Map();
  const load = async id => {
    if (!accounts.has(id)) {
      accounts.set(id, (async () => {
        const account = await env.DB.prepare('SELECT * FROM accounts WHERE id = ?').bind(id).first();
        return { account, token: await accessTokenFor(env, tk, account) };
      })());
    }
    return accounts.get(id);
  };

  // Accounts first, but at most a third of the budget, so posts keep moving.
  const accountBudget = Math.max(1, Math.floor(budget / 3));
  const { results: accs } = await env.DB.prepare(`SELECT id, platform, open_id, insights_denied_at FROM accounts
      WHERE needs_reconnect = 0 AND (stats_at IS NULL OR stats_at < ?)
        AND (platform != 'tiktok' OR insights_denied_at IS NULL OR insights_denied_at < ?)
      ORDER BY COALESCE(stats_at, 0) LIMIT ?`).bind(t - ACCOUNT_EVERY, t - INSIGHTS_RETRY, accountBudget).all();
  for (const a of accs) {
    budget--;
    try {
      const { token } = await load(a.id);
      let r;
      if (a.platform === 'tiktok') {
        try { r = await tk.userStats(token); }
        catch (err) { if (!denied(err)) throw err; await rest(env, a, t); continue; }
      } else if (a.platform === 'youtube') {
        const ch = await ytFor(env).myChannel(token);
        r = { subscribers: ch.subscribers, avatar_url: ch.avatar_url };
      } else if (a.platform === 'threads') {
        const [ins, me] = await Promise.all([mt.thAccountStats(token, a.open_id.slice(3)), mt.thMe(token).catch(() => ({}))]);
        const f = (ins.data || []).find(m => m.name === 'followers_count');
        r = { followers_count: f?.total_value?.value ?? f?.values?.[0]?.value, avatar_url: me.threads_profile_picture_url };
      } else r = a.platform === 'instagram' ? await mt.igAccountStats(token) : await mt.fbPageStats(token, a.open_id.slice(3));
      const followers = count(r.follower_count ?? r.followers_count ?? r.fan_count ?? r.subscribers);
      await env.DB.batch([
        // Platform photo links expire within weeks, so take a fresh one each read.
        env.DB.prepare('UPDATE accounts SET followers = ?, stats_at = ?, avatar_url = COALESCE(?, avatar_url) WHERE id = ?')
          .bind(followers, t, r.avatar_url || r.profile_picture_url || r.picture?.data?.url || null, a.id),
        env.DB.prepare(`INSERT INTO follower_history (account_id, day, followers) VALUES (?, ?, ?)
            ON CONFLICT (account_id, day) DO UPDATE SET followers = excluded.followers`).bind(a.id, utcDay(t), followers),
      ]);
      done.accounts++;
    } catch (err) {
      if (err.code === 'needs_reconnect') await markReconnect(env, a.id);
      // Anything else: try again next time, not every minute.
      else console.error('stats account', a.id, err.message), await env.DB.prepare('UPDATE accounts SET stats_at = ? WHERE id = ?').bind(t, a.id).run();
    }
  }

  if (budget <= 0) return done;
  budget -= await findTikTokIds(env, tk, load, t, Math.max(1, Math.floor(budget / 3)));
  // Posts made outside Publisher get a share too, or a busy tick never reaches them.
  if (budget >= 2) budget -= await importTikTok(env, tk, load, t, Math.floor(budget / 2));
  if (budget <= 0) return done;
  const { results: posts } = await env.DB.prepare(`SELECT p.id, p.account_id, p.public_post_id, p.scheduled_at, a.platform
      FROM posts p JOIN accounts a ON a.id = p.account_id
      WHERE p.status = 'published' AND a.needs_reconnect = 0
        AND (a.platform != 'tiktok' OR a.insights_denied_at IS NULL OR a.insights_denied_at < ?)
        AND p.public_post_id IS NOT NULL AND p.scheduled_at > ?
        AND (p.stats_at IS NULL OR (p.scheduled_at > ? AND p.stats_at < ?) OR (p.scheduled_at > ? AND p.stats_at < ?) OR p.stats_at < ?)
      ORDER BY COALESCE(p.stats_at, 0), p.scheduled_at DESC LIMIT ?`)
    .bind(t - INSIGHTS_RETRY, t - FOLLOW_FOR, t - FRESH, t - FRESH_EVERY, t - YOUNG, t - YOUNG_EVERY, t - DAY, budget).all();
  const at = new Map(posts.map(p => [p.id, p.scheduled_at]));
  const save = async (id, s) => {
    const json = s ? JSON.stringify(s) : null, stmts = [env.DB.prepare('UPDATE posts SET stats = COALESCE(?, stats), stats_at = ? WHERE id = ?').bind(json, t, id)];
    const age = s && at.has(id) ? snapshotAge(t - at.get(id)) : null;
    if (age) stmts.push(env.DB.prepare('INSERT OR IGNORE INTO post_snapshots (post_id, age, at, stats) VALUES (?, ?, ?, ?)').bind(id, age, t, json));
    await env.DB.batch(stmts);
  };
  const ttByAccount = new Map();
  for (const p of posts.filter(x => x.platform === 'tiktok')) ttByAccount.set(p.account_id, [...(ttByAccount.get(p.account_id) || []), p]);
  for (const [accountId, list] of ttByAccount) {
    try {
      const { account, token } = await load(accountId);
      let videos;
      try { videos = await tk.videoStats(token, list.map(p => p.public_post_id)); }
      catch (err) { if (!denied(err)) throw err; await rest(env, account, t); continue; }
      const byId = new Map(videos.map(v => [String(v.id), v]));
      for (const p of list) {
        const v = byId.get(String(p.public_post_id));
        await save(p.id, v ? { views: count(v.view_count), likes: count(v.like_count), comments: count(v.comment_count), shares: count(v.share_count), cover: v.cover_image_url || undefined } : null);
        if (v) done.posts++;
      }
    } catch (err) {
      if (err.code === 'needs_reconnect') await markReconnect(env, accountId);
      else { console.error('stats tiktok', accountId, err.message); for (const p of list) await save(p.id, null); }
    }
  }
  // YouTube: like TikTok, every due video of a channel in one call.
  const ytByAccount = new Map();
  for (const p of posts.filter(x => x.platform === 'youtube')) ytByAccount.set(p.account_id, [...(ytByAccount.get(p.account_id) || []), p]);
  for (const [accountId, list] of ytByAccount) {
    try {
      const { token } = await load(accountId);
      const videos = await ytFor(env).videoStats(token, list.map(p => p.public_post_id));
      const byId = new Map(videos.map(v => [String(v.id), v.statistics || {}]));
      for (const p of list) {
        const v = byId.get(String(p.public_post_id));
        await save(p.id, v ? { views: count(v.viewCount), likes: count(v.likeCount), comments: count(v.commentCount) } : null);
        if (v) done.posts++;
      }
    } catch (err) {
      if (err.code === 'needs_reconnect') await markReconnect(env, accountId);
      else { console.error('stats youtube', accountId, err.message); for (const p of list) await save(p.id, null); }
    }
  }
  for (const p of posts.filter(x => x.platform !== 'tiktok' && x.platform !== 'youtube')) {
    try {
      const { account, token } = await load(p.account_id);
      const s = account.platform === 'instagram' ? await readInstagram(env, mt, token, p, account, t)
        : account.platform === 'threads' ? await readThreads(env, mt, token, p) : await readFacebook(env, mt, token, p, account, t);
      await save(p.id, s);
      if (s) done.posts++;
    } catch (err) {
      if (err.code === 'needs_reconnect') await markReconnect(env, p.account_id);
      else {
        console.error('stats post', p.id, err.message);
        await env.DB.prepare('UPDATE posts SET stats_at = ? WHERE id = ?').bind(t, p.id).run();
      }
    }
  }
  return done;
}

const METRICS = ['views', 'reach', 'likes', 'comments', 'shares', 'saves'];

// GET /v1/stats?days=7|30|90|0&platform=all|tiktok|instagram|facebook: totals for
// posts published in the period, a day-by-day series for the charts, a
// breakdown per platform, the top posts, and followers per account with the
// change over the period. Limited to the caller's brands like everything else.
// days=0 is all time: from the first published post, with nothing to compare to.
export const PERIODS = [7, 30, 90, 0];
const PLATFORMS = ['tiktok', 'instagram', 'facebook', 'youtube', 'threads'];
export async function getStats(env, w, days, t = now(), platform = 'all', brand = 'all', account = null, source = 'all') {
  if (!PERIODS.includes(days)) throw new HttpError(400, 'days must be 7, 30, 90 or 0 (all time)');
  if (platform !== 'all' && !PLATFORMS.includes(platform)) throw new HttpError(400, 'unknown platform');
  const pf = platform === 'all' ? { sql: '', binds: [] } : { sql: ' AND a.platform = ?', binds: [platform] };
  // One account, on top of the platform and brand.
  if (account) { pf.sql += ' AND a.id = ?'; pf.binds.push(String(account)); }
  // 'publisher': only posts Publisher sent, without those read in from the platform.
  const own = source === 'publisher';
  if (own) pf.sql += " AND COALESCE(p.source, '') != 'import'";
  // One brand ('none' = accounts in no brand), on top of the caller's own scope.
  const bf = col => brand === 'all' || !brand ? { sql: '', binds: [] }
    : brand === 'none' ? { sql: ` AND ${col} IS NULL`, binds: [] } : { sql: ` AND ${col} = ?`, binds: [String(brand)] };
  const bp = bf('a.brand_id');
  const sc = inScope(w, 'a.brand_id');
  const allTime = days === 0;
  const from = allTime ? 0 : t - days * DAY;
  // Every query that needs nothing from another goes in one round trip: the
  // database can be far from where the Worker runs, so each trip costs.
  const asc = inScope(w), ab = bf('brand_id');
  const [{ results: rows }, { results: prevRows }, { results: all }, { results: imp }] = await env.DB.batch([
    env.DB.prepare(`SELECT p.*, a.username, a.platform, f.tags AS folder_tags FROM posts p JOIN accounts a ON a.id = p.account_id
      LEFT JOIN library_folders f ON f.id = p.folder_id
      WHERE p.workspace_id = ? AND p.status = 'published' AND p.scheduled_at >= ? AND p.scheduled_at <= ?${sc.sql}${pf.sql}
      ${bp.sql} ORDER BY p.scheduled_at DESC`).bind(wsOf(w), from, t, ...sc.binds, ...pf.binds, ...bp.binds),
    // The period before this one, for "up 12% on the previous 30 days".
    env.DB.prepare(`SELECT p.stats FROM posts p JOIN accounts a ON a.id = p.account_id
      WHERE p.workspace_id = ? AND p.status = 'published' AND p.scheduled_at >= ? AND p.scheduled_at < ? AND p.stats IS NOT NULL${sc.sql}${pf.sql}${bp.sql}`)
      .bind(wsOf(w), allTime ? 0 : from - days * DAY, allTime ? 0 : from, ...sc.binds, ...pf.binds, ...bp.binds),
    env.DB.prepare(`SELECT id, username, platform, avatar_url, followers, stats_at, insights_denied_at, connected_at FROM accounts
      WHERE workspace_id = ?${asc.sql}${ab.sql} ORDER BY platform, username`).bind(wsOf(w), ...asc.binds, ...ab.binds),
    env.DB.prepare(`SELECT 1 FROM posts p JOIN accounts a ON a.id = p.account_id
      WHERE p.workspace_id = ? AND p.source = 'import'${sc.sql}${bp.sql} LIMIT 1`).bind(wsOf(w), ...sc.binds, ...bp.binds),
  ]);
  // All time runs from the first published post (the oldest row).
  if (allTime) days = rows.length ? Math.min(3650, Math.max(7, Math.floor((t - rows[rows.length - 1].scheduled_at) / DAY) + 1)) : 7;

  // One entry per UTC day of the period, oldest first.
  const dayKeys = [...Array(days)].map((_, i) => utcDay(t - (days - 1 - i) * DAY));
  const perDay = new Map(dayKeys.map(d => [d, { day: d, posts: 0, views: 0, engagement: 0, followers: null }]));

  const totals = Object.fromEntries(METRICS.map(m => [m, 0]));
  const has = new Set();
  const byPlatform = Object.fromEntries(PLATFORMS.map(pl => [pl, { platform: pl, posts: 0, views: null, likes: null, comments: null, shares: null, followers: null }]));
  let tracked = 0, updated = 0;
  const views = new Map(), out = new Map();
  for (const r of rows) out.set(r.account_id, (out.get(r.account_id) || 0) + 1);
  const withStats = [];
  for (const r of rows) {
    const pl = r.platform || 'tiktok', d = perDay.get(utcDay(r.scheduled_at));
    byPlatform[pl].posts++;
    if (d) d.posts++;
    if (!r.stats) continue;
    const s = JSON.parse(r.stats);
    tracked++;
    updated = Math.max(updated, r.stats_at || 0);
    for (const m of METRICS) if (s[m] !== undefined) { totals[m] += s[m]; has.add(m); }
    for (const m of ['views', 'likes', 'comments', 'shares']) if (s[m] !== undefined) byPlatform[pl][m] = (byPlatform[pl][m] || 0) + s[m];
    if (s.views !== undefined) views.set(r.account_id, (views.get(r.account_id) || 0) + s.views);
    if (d) { d.views += s.views || 0; d.engagement += (s.likes || 0) + (s.comments || 0) + (s.shares || 0) + (s.saves || 0); }
    withStats.push({ r, s, score: (s.views || 0) + 10 * ((s.likes || 0) + (s.comments || 0) + (s.shares || 0) + (s.saves || 0)) });
  }
  const top = withStats.sort((a, b) => b.score - a.score).slice(0, 6).map(x => withTags(env, x.r));

  const prev = Object.fromEntries(METRICS.map(m => [m, 0]));
  for (const r of prevRows) { const ps = JSON.parse(r.stats); for (const m of METRICS) if (ps[m] !== undefined) prev[m] += ps[m]; }

  const startDay = dayKeys[0], today = dayKeys[days - 1];
  // Warm-up looks at each account's recent posts, whatever the period shown.
  const ids = all.map(a => a.id), qm = ids.map(() => '?').join(',');
  const recent = new Map(), published = new Map(), firstF = new Map();
  let hist = [];
  if (ids.length) {
    const [{ results: rp }, { results: pc }, { results: ff }, { results: hh }] = await env.DB.batch([
      env.DB.prepare(`SELECT account_id, scheduled_at, stats, stats_at FROM posts
        WHERE account_id IN (${qm}) AND status = 'published' AND COALESCE(source, '') != 'import' AND scheduled_at >= ? ORDER BY scheduled_at`).bind(...ids, t - 60 * DAY),
      env.DB.prepare(`SELECT account_id, COUNT(*) AS n FROM posts WHERE account_id IN (${qm}) AND status = 'published'
        AND COALESCE(source, '') != 'import' GROUP BY account_id`).bind(...ids),
      // Each account's first follower count in the period, for the change over it.
      env.DB.prepare(`SELECT f.account_id, f.day, f.followers FROM follower_history f JOIN (SELECT account_id, MIN(day) AS d FROM follower_history
        WHERE account_id IN (${qm}) AND day >= ? GROUP BY account_id) m ON m.account_id = f.account_id AND m.d = f.day`).bind(...ids, startDay),
      env.DB.prepare(`SELECT account_id, day, followers FROM follower_history WHERE account_id IN (${qm}) AND day <= ? ORDER BY day`).bind(...ids, today),
    ]);
    for (const r of ff) firstF.set(r.account_id, r);
    hist = hh;
    for (const r of rp) (recent.get(r.account_id) || recent.set(r.account_id, []).get(r.account_id))
      .push({ scheduled_at: r.scheduled_at, stats_at: r.stats_at, views: r.stats ? JSON.parse(r.stats).views : undefined });
    for (const r of pc) published.set(r.account_id, r.n);
  }
  const accounts = [];
  for (const a of all) {
    if (platform !== 'all' && (a.platform || 'tiktok') !== platform) continue;
    if (account && a.id !== account) continue;
    let change = null;
    if (a.followers !== null) {
      const first = firstF.get(a.id);
      if (first && first.day < today) change = a.followers - first.followers;
    }
    accounts.push({ id: a.id, username: a.username, platform: a.platform || 'tiktok', avatar_url: a.avatar_url,
      followers: a.followers, change, updated_at: a.stats_at, published: out.get(a.id) || 0, views: views.get(a.id) ?? null,
      limited: !!a.insights_denied_at && a.insights_denied_at > t - INSIGHTS_RETRY,
      warmup: warmup({ connected_at: a.connected_at, published: published.get(a.id) || 0, posts: recent.get(a.id) || [] }, t) });
  }
  const known = accounts.filter(a => a.followers !== null);
  const changes = known.filter(a => a.change !== null);
  for (const a of known) byPlatform[a.platform].followers = (byPlatform[a.platform].followers || 0) + a.followers;

  // Followers per day: each account's last known count carried forward.
  if (known.length) {
    const kn = new Set(known.map(a => a.id));
    hist = hist.filter(h => kn.has(h.account_id));
    const last = new Map();
    let i = 0;
    for (const d of dayKeys) {
      while (i < hist.length && hist[i].day <= d) { last.set(hist[i].account_id, hist[i].followers); i++; }
      if (last.size) perDay.get(d).followers = [...last.values()].reduce((n, v) => n + v, 0);
    }
  }

  const flagsFrom = all.map(a => ({ platform: a.platform || 'tiktok', followers: a.followers, limited: !!a.insights_denied_at && a.insights_denied_at > t - INSIGHTS_RETRY }));
  return {
    days: allTime ? 0 : days, span: days, platform, source: own ? 'publisher' : 'all', has_imports: imp.length > 0, published: rows.length, tracked, updated_at: updated || null,
    totals: Object.fromEntries(METRICS.filter(m => has.has(m)).map(m => [m, totals[m]])),
    previous: allTime ? null : { published: prevRows.length, totals: Object.fromEntries(METRICS.filter(m => has.has(m)).map(m => [m, prev[m]])) },
    followers: { total: known.length ? known.reduce((n, a) => n + a.followers, 0) : null,
      change: changes.length ? changes.reduce((n, a) => n + a.change, 0) : null },
    series: [...perDay.values()],
    by_platform: PLATFORMS.map(pl => byPlatform[pl]).filter(x => all.some(a => (a.platform || 'tiktok') === x.platform)),
    platforms: PLATFORMS.filter(pl => all.some(a => (a.platform || 'tiktok') === pl)),
    accounts, top, posts: rows.slice(0, 300).map(r => withTags(env, r)),
    tiktok_pending: flagsFrom.some(a => a.platform === 'tiktok' && a.followers === null && !a.limited),
    tiktok_reconnect: flagsFrom.some(a => a.platform === 'tiktok' && a.limited),
    facebook_limited: flagsFrom.some(a => a.platform === 'facebook' && a.limited),
  };
}
