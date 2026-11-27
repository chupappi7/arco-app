// Experiments: compare groups of published posts. Posts get their tags from
// the library folder they were made from (batch, version, hook, format...),
// and are grouped by one tag, or by account, platform or brand. Numbers are
// either the latest read or the snapshot at a fixed age (1h, 24h, 3d, 7d),
// so a post from yesterday is not measured against one from last month.
//
// Views differ a lot between accounts, so each post is also measured against
// its own account's median ("index" 1.0 = a normal post for that account).

import { HttpError, now } from './http.js';
import { wsOf, inScope } from './scope.js';
import { parseTags } from './folders.js';
import { SNAPSHOT_AGES } from './stats.js';

const DAY = 86400;
export const AGES = ['latest', ...SNAPSHOT_AGES.map(([k]) => k)];
const BUILT_IN = ['account', 'platform', 'brand', 'folder'];
const SMALL = 5;

const median = xs => {
  const v = xs.filter(Number.isFinite).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
};
const sum = (list, k) => list.reduce((n, p) => n + (p.s[k] || 0), 0);
// A rate over the posts that report views, so Facebook (no views) does not drag it to 0.
const rate = (list, k) => {
  const withViews = list.filter(p => p.s.views > 0 && p.s[k] != null);
  const v = sum(withViews, 'views');
  return v ? Math.round((sum(withViews, k) / v) * 10000) / 100 : null;
};
const round = (x, d = 2) => (x == null ? null : Math.round(x * 10 ** d) / 10 ** d);

// where: tag filters, e.g. { format: 'slideshow' }; '(untagged)' matches posts without that tag.
export async function comparePosts(env, w, { by = 'batch', age = 'latest', days = 90, brand = 'all', platform = 'all', account = null, where = {} } = {}, t = now()) {
  if (!AGES.includes(age)) throw new HttpError(400, `age must be one of ${AGES.join(', ')}`);
  days = Number(days);
  if (!Number.isFinite(days) || days < 1 || days > 365) throw new HttpError(400, 'days must be 1-365');
  const key = String(by || 'batch').trim().toLowerCase();
  const ws = wsOf(w), sc = inScope(w, 'a.brand_id');
  const f = [];
  const binds = [ws, t - days * DAY, ...sc.binds];
  if (brand && brand !== 'all') { if (brand === 'none') f.push('a.brand_id IS NULL'); else { f.push('a.brand_id = ?'); binds.push(String(brand)); } }
  if (platform && platform !== 'all') { f.push('a.platform = ?'); binds.push(String(platform)); }
  if (account) { f.push('a.id = ?'); binds.push(String(account)); }
  const { results } = await env.DB.prepare(`SELECT p.id, p.account_id, p.caption, p.scheduled_at, p.stats, p.post_url, p.folder_id,
        a.platform, a.username, a.display_name, a.brand_id, b.name AS brand_name, lf.name AS folder_name, lf.tags,
        ps.stats AS snap
      FROM posts p JOIN accounts a ON a.id = p.account_id
      LEFT JOIN brands b ON b.id = a.brand_id
      LEFT JOIN library_folders lf ON lf.id = p.folder_id
      LEFT JOIN post_snapshots ps ON ps.post_id = p.id AND ps.age = ?
      WHERE p.workspace_id = ? AND p.status = 'published' AND p.scheduled_at > ?${sc.sql}${f.map(x => ' AND ' + x).join('')}
      ORDER BY p.scheduled_at DESC LIMIT 2000`).bind(age === 'latest' ? '' : age, ...binds).all();

  const tagKeys = new Map();
  const posts = [];
  for (const r of results) {
    const tags = parseTags(r.tags);
    for (const [k, v] of Object.entries(tags)) { if (!tagKeys.has(k)) tagKeys.set(k, new Set()); tagKeys.get(k).add(v); }
    if (Object.entries(where || {}).some(([k, v]) => (tags[k] ?? '(untagged)') !== String(v).toLowerCase())) continue;
    const raw = age === 'latest' ? r.stats : r.snap;
    if (!raw) continue;
    let s; try { s = JSON.parse(raw); } catch { continue; }
    const handle = `${r.platform === 'facebook' ? '' : '@'}${r.username || r.display_name || '?'}`;
    const group = key === 'account' ? `${handle} (${r.platform})` : key === 'platform' ? r.platform
      : key === 'brand' ? (r.brand_name || 'no brand') : key === 'folder' ? (r.folder_name || '(no folder)') : (tags[key] ?? '(untagged)');
    posts.push({ id: r.id, account_id: r.account_id, handle, platform: r.platform, at: r.scheduled_at, url: r.post_url,
      caption: (r.caption || '').split('\n').find(Boolean)?.slice(0, 90) || '', folder: r.folder_name, tags, group, s });
  }

  // Each account's normal post, over the same selection.
  const byAccount = new Map();
  for (const p of posts) if (p.s.views != null) byAccount.set(p.account_id, [...(byAccount.get(p.account_id) || []), p.s.views]);
  const base = new Map([...byAccount].map(([id, v]) => [id, median(v)]));
  for (const p of posts) { const b = base.get(p.account_id); p.index = b > 0 && p.s.views != null ? p.s.views / b : null; }

  const groups = new Map();
  for (const p of posts) groups.set(p.group, [...(groups.get(p.group) || []), p]);
  const out = [...groups].map(([name, list]) => {
    const views = list.map(p => p.s.views).filter(v => v != null);
    const top = [...list].sort((a, b) => (b.s.likes || 0) / Math.max(b.s.views || 0, 1) - (a.s.likes || 0) / Math.max(a.s.views || 0, 1));
    return {
      group: name, posts: list.length, small: list.length < SMALL,
      median_views: median(views), avg_views: views.length ? Math.round(views.reduce((a, b) => a + b, 0) / views.length) : null,
      views: views.length ? views.reduce((a, b) => a + b, 0) : null,
      likes: sum(list, 'likes'), comments: sum(list, 'comments'), shares: sum(list, 'shares'), saves: sum(list, 'saves'),
      like_rate: rate(list, 'likes'), comment_rate: rate(list, 'comments'), share_rate: rate(list, 'shares'), save_rate: rate(list, 'saves'),
      index: round(median(list.map(p => p.index))),
      zero_view_posts: list.filter(p => p.s.views === 0).length,
      examples: top.slice(0, 8).map(p => ({ post_id: p.id, handle: p.handle, platform: p.platform, at: p.at, url: p.url || null, caption: p.caption,
        views: p.s.views ?? null, likes: p.s.likes ?? null, shares: p.s.shares ?? null, index: round(p.index) })),
    };
  }).sort((a, b) => (b.like_rate ?? -1) - (a.like_rate ?? -1) || b.posts - a.posts);

  return {
    by: key, age, days, posts: posts.length, groups: out,
    group_keys: [...BUILT_IN, ...[...tagKeys.keys()].sort()],
    tags: Object.fromEntries([...tagKeys].map(([k, v]) => [k, [...v].sort()])),
    note: age === 'latest' ? 'Latest numbers: older posts have had longer to grow. Use age 24h, 3d or 7d for a fair comparison.'
      : `Only posts that have a ${age} reading count; snapshots started when this feature shipped.`,
  };
}
