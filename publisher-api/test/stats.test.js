import { env as baseEnv } from 'cloudflare:test';
import { describe, it, expect, beforeEach } from 'vitest';
import { resetDb, fakeTk } from './helpers.js';
import { encrypt } from '../src/crypto.js';
import { refreshStats, getStats, IMPORT_EVERY } from '../src/stats.js';
import { MetaError } from '../src/meta.js';
import { TikTokError } from '../src/tiktok.js';

const T = 1_800_000_000;
const env = baseEnv;

async function account(id, platform, ws = 'ws1', extra = {}) {
  const enc = await encrypt(`tok-${id}`, env.TOKEN_KEY);
  await env.DB.prepare(`INSERT INTO accounts (id, workspace_id, open_id, platform, username, refresh_token_enc, access_token_enc,
      connected_at, token_updated_at, brand_id) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1, ?)`)
    .bind(id, ws, `${platform === 'tiktok' ? '' : platform === 'instagram' ? 'ig:' : 'fb:'}${id}-remote`, platform, id, enc, enc, extra.brand ?? null).run();
}
async function post(id, accountId, at, { ws = 'ws1', status = 'published', remote = `m-${id}`, stats = null, statsAt = null } = {}) {
  await env.DB.prepare(`INSERT INTO posts (id, workspace_id, account_id, status, image_keys, settings, scheduled_at,
      next_attempt_at, public_post_id, stats, stats_at, created_at, updated_at) VALUES (?, ?, ?, ?, '[]', '{}', ?, ?, ?, ?, ?, 1, 1)`)
    .bind(id, ws, accountId, status, at, at, remote, stats && JSON.stringify(stats), statsAt).run();
}

function fakeMeta(over = {}) {
  const calls = [];
  return {
    calls,
    igMediaStats: async (tok, id, o = {}) => { calls.push(['ig', id, !!o.insights]);
      return { like_count: 12, comments_count: 3,
        ...(o.insights ? { insights: { data: [{ name: 'views', values: [{ value: 900 }] }, { name: 'saved', values: [{ value: 4 }] }] } } : {}) }; },
    igAccountStats: async () => { calls.push(['igacc']); return { followers_count: 1500 }; },
    fbPostStats: async (tok, id) => { calls.push(['fb', id]);
      return { reactions: { summary: { total_count: 7 } }, comments: { summary: { total_count: 2 } }, shares: { count: 1 } }; },
    fbPageStats: async (tok, id) => { calls.push(['fbpage', id]); return { followers_count: 300, picture: { data: { url: 'https://cdn/new.jpg' } } }; },
    ...over,
  };
}

describe('refreshStats', () => {
  beforeEach(() => resetDb(env));

  it('reads Instagram and Facebook posts and accounts, and leaves TikTok to its own client', async () => {
    await account('ig1', 'instagram'); await account('fb1', 'facebook'); await account('tt1', 'tiktok');
    await post('p1', 'ig1', T - 3600); await post('p2', 'fb1', T - 7200); await post('p3', 'tt1', T - 3600);
    const mt = fakeMeta();
    const done = await refreshStats(env, mt, fakeTk(), T, 6);
    expect(done).toEqual({ posts: 2, accounts: 2 });
    const p1 = await env.DB.prepare('SELECT stats FROM posts WHERE id = ?').bind('p1').first();
    expect(JSON.parse(p1.stats)).toEqual({ likes: 12, comments: 3, views: 900, saves: 4 });
    const p2 = await env.DB.prepare('SELECT stats FROM posts WHERE id = ?').bind('p2').first();
    expect(JSON.parse(p2.stats)).toEqual({ likes: 7, comments: 2, shares: 1 });
    expect(mt.calls.some(c => c[1] === 'm-p3')).toBe(false);
    const fb = await env.DB.prepare('SELECT followers, avatar_url FROM accounts WHERE id = ?').bind('fb1').first();
    expect(fb.followers).toBe(300);
    expect(fb.avatar_url).toBe('https://cdn/new.jpg');
    expect(mt.calls).toContainEqual(['fbpage', 'fb1-remote']);
  });

  it('falls back to likes and comments when insights are not allowed, and stops asking for a week', async () => {
    await account('ig1', 'instagram');
    await post('p1', 'ig1', T - 3600); await post('p2', 'ig1', T - 3600);
    const mt = fakeMeta({ igMediaStats: async (tok, id, o = {}) => {
      mt.calls.push(['ig', id, !!o.insights]);
      if (o.insights) throw new MetaError('instagram stats: (#10) Application does not have permission', { code: '10' });
      return { like_count: 5, comments_count: 1 };
    } });
    await refreshStats(env, mt, fakeTk(), T, 6);
    const rows = (await env.DB.prepare('SELECT stats FROM posts ORDER BY id').all()).results;
    expect(rows.map(r => JSON.parse(r.stats))).toEqual([{ likes: 5, comments: 1 }, { likes: 5, comments: 1 }]);
    // One insights attempt, then the second post goes straight to the basic call.
    expect(mt.calls.filter(c => c[0] === 'ig' && c[2]).length).toBe(1);
    const a = await env.DB.prepare('SELECT insights_denied_at FROM accounts WHERE id = ?').bind('ig1').first();
    expect(a.insights_denied_at).toBe(T);
  });

  it('respects the call budget and the refresh schedule', async () => {
    await account('ig1', 'instagram');
    for (let i = 0; i < 8; i++) await post(`p${i}`, 'ig1', T - 3600);
    // Old post read 2 hours ago: not due (daily). Young post read 2 hours ago: not due (3-hourly).
    await post('old', 'ig1', T - 10 * 86400, { stats: { likes: 1 }, statsAt: T - 7200 });
    await post('young', 'ig1', T - 86400, { stats: { likes: 1 }, statsAt: T - 7200 });
    await post('gone', 'ig1', T - 40 * 86400);
    const mt = fakeMeta();
    const done = await refreshStats(env, mt, fakeTk(), T, 4);
    expect(done.accounts + done.posts).toBe(4);
    const read = mt.calls.filter(c => c[0] === 'ig').map(c => c[1]);
    expect(read).not.toContain('m-old'); expect(read).not.toContain('m-young'); expect(read).not.toContain('m-gone');
    expect(await refreshStats(env, mt, fakeTk(), T, 0)).toEqual({ posts: 0, accounts: 0 });
  });

  it('marks an account for reconnecting when its token is dead', async () => {
    await account('ig1', 'instagram'); await post('p1', 'ig1', T - 3600);
    const dead = async () => { throw new MetaError('Reconnect this account', { code: 'needs_reconnect' }); };
    await refreshStats(env, fakeMeta({ igAccountStats: dead, igMediaStats: dead }), fakeTk(), T, 6);
    const a = await env.DB.prepare('SELECT needs_reconnect FROM accounts WHERE id = ?').bind('ig1').first();
    expect(a.needs_reconnect).toBe(1);
  });
});

describe('getStats', () => {
  beforeEach(() => resetDb(env));

  it('totals the period, ranks top posts, and reports follower change', async () => {
    await account('ig1', 'instagram'); await account('fb1', 'facebook'); await account('tt1', 'tiktok');
    await post('a', 'ig1', T - 86400, { stats: { likes: 10, comments: 2, views: 500 }, statsAt: T - 60 });
    await post('b', 'fb1', T - 2 * 86400, { stats: { likes: 3, comments: 1, shares: 2 }, statsAt: T - 60 });
    await post('c', 'tt1', T - 3600);
    await post('old', 'ig1', T - 20 * 86400, { stats: { likes: 99 }, statsAt: T - 60 });
    await env.DB.prepare('UPDATE accounts SET followers = 1500, stats_at = ? WHERE id = ?').bind(T - 60, 'ig1').run();
    await env.DB.prepare(`INSERT INTO follower_history VALUES ('ig1', ?, 1450), ('ig1', ?, 1500)`)
      .bind(new Date((T - 5 * 86400) * 1000).toISOString().slice(0, 10), new Date(T * 1000).toISOString().slice(0, 10)).run();

    const s = await getStats(env, 'ws1', 7, T);
    expect(s.published).toBe(3);
    expect(s.tracked).toBe(2);
    expect(s.totals).toEqual({ views: 500, likes: 13, comments: 3, shares: 2 });
    expect(s.top.map(p => p.id)).toEqual(['a', 'b']);
    expect(s.top[0].stats.views).toBe(500);
    expect(s.posts.length).toBe(s.published);
    expect(s.followers).toEqual({ total: 1500, change: 50 });
    expect(s.tiktok_pending).toBe(true);
    expect((await getStats(env, 'ws1', 30, T)).totals.likes).toBe(112);
    const one = await getStats(env, 'ws1', 7, T, 'all', 'all', 'fb1');
    expect(one.published).toBe(1);
    expect(one.totals).toEqual({ likes: 3, comments: 1, shares: 2 });
    expect(one.accounts.map(a => a.id)).toEqual(['fb1']);
    expect(s.accounts.find(a => a.id === 'ig1')).toMatchObject({ published: 1, views: 500 });
    expect(s.accounts.find(a => a.id === 'tt1')).toMatchObject({ published: 1, views: null });
  });

  it('carries the folder tags of each post', async () => {
    await account('ig1', 'instagram'); await post('p1', 'ig1', T - 3600); await post('p2', 'ig1', T - 7200);
    await env.DB.prepare(`INSERT INTO library_folders (id, workspace_id, name, tags, created_at, updated_at) VALUES ('f1', 'ws1', 'A', ?, 1, 1)`)
      .bind(JSON.stringify({ batch: 'series 7', hook: 'pov' })).run();
    await env.DB.prepare(`UPDATE posts SET folder_id = 'f1' WHERE id = 'p1'`).run();
    const st = await getStats(env, 'ws1', 7, T);
    expect(st.posts.find(p => p.id === 'p1').tags).toEqual({ batch: 'series 7', hook: 'pov' });
    expect(st.posts.find(p => p.id === 'p2').tags).toEqual({});
  });

  it('all time: from the first published post, with no previous period', async () => {
    await account('ig1', 'instagram');
    await post('a', 'ig1', T - 86400, { stats: { likes: 10, views: 500 }, statsAt: T - 60 });
    await post('old', 'ig1', T - 200 * 86400, { stats: { likes: 99, views: 40 }, statsAt: T - 60 });
    const s = await getStats(env, 'ws1', 0, T);
    expect(s).toMatchObject({ days: 0, span: 201, published: 2, previous: null, totals: { likes: 109, views: 540 } });
    expect(s.series).toHaveLength(201);
    expect(s.accounts[0]).toMatchObject({ published: 2, views: 540 });
    await expect(getStats(env, 'ws1', 14, T)).rejects.toThrow(/all time/);
  });

  it('shows nothing from another workspace or outside a member\'s brands', async () => {
    await account('ig1', 'instagram', 'ws1', { brand: 'b1' }); await account('ig2', 'instagram', 'ws1', { brand: 'b2' });
    await account('igx', 'instagram', 'ws2');
    await post('a', 'ig1', T - 3600, { stats: { likes: 1 }, statsAt: T });
    await post('b', 'ig2', T - 3600, { stats: { likes: 10 }, statsAt: T });
    await post('x', 'igx', T - 3600, { ws: 'ws2', stats: { likes: 100 }, statsAt: T });
    expect((await getStats(env, 'ws1', 7, T)).totals.likes).toBe(11);
    const member = await getStats(env, { ws: 'ws1', scope: ['b1'] }, 7, T);
    expect(member.totals.likes).toBe(1);
    expect(member.accounts.map(a => a.id)).toEqual(['ig1']);
    await expect(getStats(env, 'ws1', 9, T)).rejects.toThrow('days');
  });

  it('narrows to one brand, or to accounts in no brand, inside the caller\'s scope', async () => {
    await account('ig1', 'instagram', 'ws1', { brand: 'b1' }); await account('ig2', 'instagram', 'ws1', { brand: 'b2' });
    await account('ig3', 'instagram');
    await post('a', 'ig1', T - 3600, { stats: { likes: 1 }, statsAt: T });
    await post('b', 'ig2', T - 3600, { stats: { likes: 10 }, statsAt: T });
    await post('c', 'ig3', T - 3600, { stats: { likes: 100 }, statsAt: T });
    const b2 = await getStats(env, 'ws1', 7, T, 'all', 'b2');
    expect(b2.totals.likes).toBe(10);
    expect(b2.accounts.map(a => a.id)).toEqual(['ig2']);
    expect((await getStats(env, 'ws1', 7, T, 'all', 'none')).totals.likes).toBe(100);
    const outside = await getStats(env, { ws: 'ws1', scope: ['b1'] }, 7, T, 'all', 'b2');
    expect(outside.published).toBe(0);
    expect(outside.accounts).toEqual([]);
  });
});

describe('Facebook post views', () => {
  beforeEach(() => resetDb(env));
  it('reads views and reach with read_insights, and the basic counts without it', async () => {
    await account('fb1', 'facebook'); await account('fb2', 'facebook');
    await post('p1', 'fb1', T - 3600); await post('p2', 'fb2', T - 3600);
    const mt = fakeMeta({ fbPostStats: async (tok, id, o = {}) => {
      if (o.insights && tok.includes('fb2')) { const e = new MetaError('no read_insights'); e.code = 200; throw e; }
      return { reactions: { summary: { total_count: 7 } }, comments: { summary: { total_count: 2 } }, shares: { count: 1 },
        ...(o.insights ? { insights: { data: [{ name: 'post_media_view', values: [{ value: 640 }] }, { name: 'post_total_media_view_unique', values: [{ value: 410 }] }] } } : {}) }; } });
    await refreshStats(env, mt, fakeTk(), T, 6);
    const s1 = JSON.parse((await env.DB.prepare("SELECT stats FROM posts WHERE id = 'p1'").first()).stats);
    const s2 = JSON.parse((await env.DB.prepare("SELECT stats FROM posts WHERE id = 'p2'").first()).stats);
    expect(s1).toEqual({ likes: 7, comments: 2, shares: 1, views: 640, reach: 410 });
    expect(s2).toEqual({ likes: 7, comments: 2, shares: 1 });
  });
});

describe('Facebook without pages_read_user_content', () => {
  beforeEach(() => resetDb(env));
  it('stops asking for a week and says so in the stats', async () => {
    await account('fb1', 'facebook'); await post('p1', 'fb1', T - 3600); await post('p2', 'fb1', T - 3600);
    const mt = fakeMeta({ fbPostStats: async (tok, id) => { mt.calls.push(['fb', id]);
      throw new MetaError('facebook stats: (#10) This endpoint requires the pages_read_user_content permission', { code: '10' }); } });
    await refreshStats(env, mt, fakeTk(), T, 6);
    // One post, asked with views and then without; the second post is not asked.
    expect(mt.calls.filter(c => c[0] === 'fb').map(c => c[1])).toEqual(['m-p1', 'm-p1']);
    const s = await getStats(env, 'ws1', 7, T);
    expect(s.facebook_limited).toBe(true);
    expect(s.tracked).toBe(0);
  });
});

describe('TikTok numbers', () => {
  beforeEach(() => resetDb(env));
  const T2 = 1_800_000_000;

  it('reads followers and every due post of an account in one call', async () => {
    await account('tt1', 'tiktok');
    await post('a', 'tt1', T2 - 3600, { remote: '7500000000000000001' });
    await post('b', 'tt1', T2 - 7200, { remote: '7500000000000000002' });
    const calls = [];
    const tk = fakeTk({
      userStats: async () => { calls.push('user'); return { follower_count: 4200, likes_count: 9, video_count: 3 }; },
      videoStats: async (tok, ids) => { calls.push(['videos', ids]);
        return ids.map((id, i) => ({ id, view_count: 1000 * (i + 1), like_count: 50, comment_count: 4, share_count: 2 })); },
    });
    const done = await refreshStats(env, fakeMeta(), tk, T2, 6);
    expect(done).toEqual({ posts: 2, accounts: 1 });
    expect(calls.filter(c => Array.isArray(c)).length).toBe(1);
    const a = await env.DB.prepare('SELECT stats FROM posts WHERE id = ?').bind('a').first();
    expect(JSON.parse(a.stats)).toEqual({ views: 1000, likes: 50, comments: 4, shares: 2 });
    expect((await env.DB.prepare('SELECT followers FROM accounts WHERE id = ?').bind('tt1').first()).followers).toBe(4200);
    const st = await getStats(env, 'ws1', 7, T2);
    expect(st.totals.views).toBe(3000);
    expect(st.tiktok_pending).toBe(false);
  });

  it('asks TikTok again for a post id held back by moderation, then reads its numbers', async () => {
    await account('tt1', 'tiktok');
    await post('a', 'tt1', T2 - 3600, { remote: null });
    await env.DB.prepare("UPDATE posts SET publish_id = 'pub-a' WHERE id = 'a'").run();
    let ready = false;
    const tk = fakeTk({
      userStats: async () => ({ follower_count: 10 }),
      status: async () => ({ status: 'PUBLISH_COMPLETE', publicaly_available_post_id: ready ? ['7501'] : [] }),
      videoStats: async (tok, ids) => ids.map(id => ({ id, view_count: 321, like_count: 5, comment_count: 1, share_count: 0, cover_image_url: 'https://cdn/cover.jpg' })),
    });
    await refreshStats(env, fakeMeta(), tk, T2, 6);
    expect((await env.DB.prepare("SELECT public_post_id FROM posts WHERE id = 'a'").first()).public_post_id).toBe(null);
    ready = true;
    await refreshStats(env, fakeMeta(), tk, T2 + 300, 6);
    expect((await env.DB.prepare("SELECT public_post_id FROM posts WHERE id = 'a'").first()).public_post_id).toBe(null);
    await refreshStats(env, fakeMeta(), tk, T2 + 1000, 6);
    const row = await env.DB.prepare("SELECT public_post_id, stats FROM posts WHERE id = 'a'").first();
    expect(row.public_post_id).toBe('7501');
    expect(JSON.parse(row.stats).views).toBe(321);
    expect(JSON.parse(row.stats).cover).toBe('https://cdn/cover.jpg');
  });

  it('finds a post TikTok status forgot in the account\'s own list, by time, never one already taken', async () => {
    await account('tt1', 'tiktok');
    await post('a', 'tt1', T2 - 3600, { remote: null });
    await post('b', 'tt1', T2 - 3600 - 120, { remote: '7600' });
    const tk = fakeTk({
      userStats: async () => ({ follower_count: 10 }),
      status: async () => { throw new TikTokError('status fetch: not found', { code: 'invalid_params' }); },
      listVideos: async () => [{ id: '7600', create_time: T2 - 3600 - 100 }, { id: '7700', create_time: T2 - 3600 + 40 }, { id: '7800', create_time: T2 - 9 * 3600 }],
      videoStats: async (tok, ids) => ids.map(id => ({ id, view_count: 50 })),
    });
    await refreshStats(env, fakeMeta(), tk, T2, 6);
    expect((await env.DB.prepare("SELECT public_post_id FROM posts WHERE id = 'a'").first()).public_post_id).toBe('7700');
  });

  it('an account connected before the stats scopes is left alone and asked to reconnect', async () => {
    await account('tt1', 'tiktok'); await post('a', 'tt1', T2 - 3600, { remote: '75' });
    let n = 0;
    const no = async () => { n++; throw new TikTokError('tiktok stats: scope not authorized', { code: 'scope_not_authorized' }); };
    const tk = fakeTk({ userStats: no, videoStats: no });
    await refreshStats(env, fakeMeta(), tk, T2, 6);
    await refreshStats(env, fakeMeta(), tk, T2 + 600, 6);
    expect(n).toBe(1);
    const st = await getStats(env, 'ws1', 7, T2);
    expect(st.tiktok_reconnect).toBe(true);
    expect(st.tiktok_pending).toBe(false);
  });
});

describe('stats filters and series', () => {
  beforeEach(() => resetDb(env));
  const T3 = 1_800_000_000, day = t => new Date(t * 1000).toISOString().slice(0, 10);
  it('filters by platform, breaks down per platform, and gives a day-by-day series', async () => {
    await account('ig1', 'instagram'); await account('tt1', 'tiktok');
    await post('a', 'ig1', T3 - 86400, { stats: { likes: 10, comments: 2, views: 500 }, statsAt: T3 });
    await post('b', 'tt1', T3 - 3600, { stats: { views: 900, likes: 30, comments: 3, shares: 1 }, statsAt: T3 });
    await env.DB.prepare('UPDATE accounts SET followers = 100 WHERE id = ?').bind('ig1').run();
    await env.DB.prepare('UPDATE accounts SET followers = 50 WHERE id = ?').bind('tt1').run();
    await env.DB.prepare(`INSERT INTO follower_history VALUES ('ig1', ?, 90), ('ig1', ?, 100), ('tt1', ?, 50)`)
      .bind(day(T3 - 3 * 86400), day(T3), day(T3 - 86400)).run();
    await post('old', 'ig1', T3 - 10 * 86400, { stats: { likes: 4, views: 100 }, statsAt: T3 });
    const all = await getStats(env, 'ws1', 7, T3);
    expect(all.previous).toEqual({ published: 1, totals: { views: 100, likes: 4, comments: 0, shares: 0 } });
    expect(all.series.length).toBe(7);
    expect(all.series.at(-1)).toMatchObject({ day: day(T3), followers: 150, views: 900, engagement: 34 });
    expect(all.series.at(-4).followers).toBe(90);
    expect(all.by_platform.map(x => [x.platform, x.posts, x.views, x.followers])).toEqual([['tiktok', 1, 900, 50], ['instagram', 1, 500, 100]]);
    const tt = await getStats(env, 'ws1', 90, T3, 'tiktok');
    expect(tt.totals).toEqual({ views: 900, likes: 30, comments: 3, shares: 1 });
    expect(tt.accounts.map(a => a.id)).toEqual(['tt1']);
    expect(tt.series.length).toBe(90);
    await expect(getStats(env, 'ws1', 7, T3, 'myspace')).rejects.toThrow('platform');
  });
});

describe('posts made outside Publisher', () => {
  beforeEach(() => resetDb(env));
  const T4 = 1_800_000_000, H = 3600;
  const vid = (id, ct, views = 100, more = {}) => ({ id, create_time: ct, view_count: views, like_count: 1, comment_count: 0, share_count: 0,
    video_description: `caption ${id}`, title: '', share_url: `https://www.tiktok.com/@tt1/video/${id}`, cover_image_url: `https://cdn/${id}.jpg`, ...more });
  const rows = () => env.DB.prepare("SELECT id, public_post_id, source, caption, scheduled_at, stats FROM posts ORDER BY scheduled_at").all().then(r => r.results);
  const quiet = { userStats: async () => ({ follower_count: 10 }), videoStats: async () => [] };

  it('reads in every page of the account on the first pass, then only the newest, keeping the numbers fresh', async () => {
    await account('tt1', 'tiktok');
    const pages = [[vid('900', T4 - 10 * H), vid('800', T4 - 20 * H)], [vid('700', T4 - 90 * 86400)]];
    const seen = [];
    const tk = fakeTk({ ...quiet, videoPage: async (tok, cursor) => { seen.push(cursor);
      const i = cursor ? 1 : 0; return { videos: pages[i], cursor: i ? null : 'c1', has_more: !i }; } });
    await refreshStats(env, fakeMeta(), tk, T4, 6);
    const r = await rows();
    expect(r.map(x => x.public_post_id)).toEqual(['700', '800', '900']);
    expect(r.every(x => x.source === 'import')).toBe(true);
    expect(r[2].caption).toBe('caption 900');
    expect(r[2].scheduled_at).toBe(T4 - 10 * H);
    expect(seen).toEqual([null, 'c1']);
    pages[0][0].view_count = 5000;
    await refreshStats(env, fakeMeta(), tk, T4 + 600, 6);
    expect(seen.length).toBe(2);
    await refreshStats(env, fakeMeta(), tk, T4 + IMPORT_EVERY + 1, 6);
    expect(seen.slice(2)).toEqual([null]);
    expect(JSON.parse((await rows())[2].stats).views).toBe(5000);
    const st = await getStats(env, 'ws1', 0, T4 + IMPORT_EVERY + 1);
    expect(st.totals?.views ?? st.views).toBeGreaterThan(0);
  });

  it('never imports a post that is one of Publisher\'s own, and links it instead', async () => {
    await account('tt1', 'tiktok');
    await post('a', 'tt1', T4 - 5 * H, { remote: null });
    await post('b', 'tt1', T4 - 30 * H, { remote: '600' });
    const tk = fakeTk({ ...quiet, status: async () => ({ status: 'PUBLISH_COMPLETE', publicaly_available_post_id: [] }),
      videoPage: async () => ({ videos: [vid('650', T4 - 5 * H + 60), vid('600', T4 - 30 * H), vid('500', T4 - 50 * H)], has_more: false }) });
    await refreshStats(env, fakeMeta(), tk, T4, 6);
    const r = await rows();
    expect(r.find(x => x.id === 'a').public_post_id).toBe('650');
    expect(r.filter(x => x.source === 'import').map(x => x.public_post_id)).toEqual(['500']);
  });

  it('waits on a post too new to tell, or newer than a draft still in the inbox', async () => {
    await account('tt1', 'tiktok');
    await post('d', 'tt1', T4 - 20 * H, { status: 'inbox', remote: null });
    const tk = fakeTk({ ...quiet, videoPage: async () => ({ videos: [vid('3', T4 - 600), vid('2', T4 - 10 * H), vid('1', T4 - 40 * H)], has_more: false }) });
    await refreshStats(env, fakeMeta(), tk, T4, 6);
    expect((await rows()).filter(x => x.source === 'import').map(x => x.public_post_id)).toEqual(['1']);
  });

  it('an inbox draft posted hours after it was sent still finds its id, and takes it from an import', async () => {
    await account('tt1', 'tiktok');
    await post('i', 'tt1', T4 - 30 * H, { remote: null });
    await env.DB.prepare(`UPDATE posts SET settings = '{"inbox":true}', updated_at = ? WHERE id = 'i'`).bind(T4 - 20 * H).run();
    await post('x', 'tt1', T4 - 20 * H - 300, { remote: '777' });
    await env.DB.prepare("UPDATE posts SET source = 'import' WHERE id = 'x'").run();
    const tk = fakeTk({ ...quiet, status: async () => ({ status: 'PUBLISH_COMPLETE', publicaly_available_post_id: [] }),
      listVideos: async () => [{ id: '777', create_time: T4 - 20 * H - 300 }] });
    await env.DB.prepare('UPDATE accounts SET imported_at = ?').bind(T4).run();
    await refreshStats(env, fakeMeta(), tk, T4, 6);
    const r = await rows();
    expect(r.map(x => [x.id, x.public_post_id])).toEqual([['i', '777']]);
  });
});

describe('only posts sent with Publisher', () => {
  beforeEach(() => resetDb(env));
  const T5 = 1_800_000_000;
  it('leaves imported posts out of the numbers and out of warm-up', async () => {
    await account('tt1', 'tiktok');
    await post('own', 'tt1', T5 - 3600, { stats: { views: 300 }, statsAt: T5 });
    await post('old', 'tt1', T5 - 7200, { stats: { views: 9000 }, statsAt: T5 });
    await env.DB.prepare("UPDATE posts SET source = 'import' WHERE id = 'old'").run();
    const all = await getStats(env, 'ws1', 7, T5);
    expect(all.totals.views).toBe(9300);
    expect(all.has_imports).toBe(true);
    const own = await getStats(env, 'ws1', 7, T5, 'all', 'all', null, 'publisher');
    expect(own.totals.views).toBe(300);
    expect(own.posts.map(p => p.id)).toEqual(['own']);
    expect(own.source).toBe('publisher');
    expect(all.accounts.find(a => a.id === 'tt1').warmup.posts).toBe(1);
  });
});

describe('reading back a long list', () => {
  beforeEach(() => resetDb(env));
  it('keeps its place across ticks until the whole list is read, then reads only the newest page', async () => {
    await account('tt1', 'tiktok');
    const T6 = 1_800_000_000, seen = [];
    const tk = fakeTk({ userStats: async () => ({ follower_count: 1 }), videoStats: async () => [],
      videoPage: async (tok, cursor) => { seen.push(cursor); const i = cursor ? Number(cursor) : 0;
        return { videos: [{ id: `v${i}`, create_time: T6 - (i + 1) * 86400, view_count: 1 }], cursor: String(i + 1), has_more: i < 4 }; } });
    await refreshStats(env, fakeMeta(), tk, T6, 4);
    await refreshStats(env, fakeMeta(), tk, T6 + 60, 4);
    await refreshStats(env, fakeMeta(), tk, T6 + 120, 4);
    await refreshStats(env, fakeMeta(), tk, T6 + 180, 4);
    await refreshStats(env, fakeMeta(), tk, T6 + 240, 4);
    const n = (await env.DB.prepare("SELECT COUNT(*) AS n FROM posts WHERE source = 'import'").first()).n;
    expect(n).toBe(5);
    expect((await env.DB.prepare("SELECT import_cursor FROM accounts").first()).import_cursor).toBe(null);
    const before = seen.length;
    await refreshStats(env, fakeMeta(), tk, T6 + 300, 4);
    expect(seen.length).toBe(before);
  });
});
