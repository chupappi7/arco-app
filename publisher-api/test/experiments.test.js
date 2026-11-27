import { env } from 'cloudflare:test';
import { describe, it, expect, beforeEach } from 'vitest';
import { resetDb, fakeTk } from './helpers.js';
import { encrypt } from '../src/crypto.js';
import { refreshStats, snapshotAge } from '../src/stats.js';
import { comparePosts } from '../src/experiments.js';
import { createFolder, updateFolder, listFolders } from '../src/folders.js';

const T = 1_800_000_000;

async function account(id, platform = 'tiktok') {
  const enc = await encrypt(`tok-${id}`, env.TOKEN_KEY);
  await env.DB.prepare(`INSERT INTO accounts (id, workspace_id, open_id, platform, username, refresh_token_enc, access_token_enc,
      connected_at, token_updated_at) VALUES (?, 'ws1', ?, ?, ?, ?, ?, 1, 1)`).bind(id, `${id}-remote`, platform, id, enc, enc).run();
}
async function post(id, accountId, at, { folder = null, stats = null } = {}) {
  await env.DB.prepare(`INSERT INTO posts (id, workspace_id, account_id, status, image_keys, settings, scheduled_at, next_attempt_at,
      public_post_id, folder_id, stats, stats_at, created_at, updated_at) VALUES (?, 'ws1', ?, 'published', '[]', '{}', ?, ?, ?, ?, ?, ?, 1, 1)`)
    .bind(id, accountId, at, at, `m-${id}`, folder, stats && JSON.stringify(stats), stats ? at : null).run();
}
async function folder(name, tags) {
  return (await createFolder(env, 'ws1', { name, tags })).id;
}

describe('folder tags', () => {
  beforeEach(() => resetDb(env));

  it('cleans tags, merges on update, removes with an empty value', async () => {
    const id = await folder('Bedtime', { Batch: 'Series 1', 'hook type': 'Problem' });
    expect((await listFolders(env, 'ws1', { id }))[0].tags).toEqual({ batch: 'series 1', hook_type: 'problem' });
    const f = await updateFolder(env, 'ws1', id, { tags: { version: 'refined', hook_type: '' } });
    expect(f.tags).toEqual({ batch: 'series 1', version: 'refined' });
    const g = await updateFolder(env, 'ws1', id, { tags: { format: 'ugc' }, replace_tags: true });
    expect(g.tags).toEqual({ format: 'ugc' });
    await expect(updateFolder(env, 'ws1', id, { tags: { '1bad': 'x' } })).rejects.toThrow(/Tag names/);
    expect((await updateFolder(env, 'ws1', id, { tags: '{"hook": "feature"}' })).tags).toEqual({ format: 'ugc', hook: 'feature' });
    expect((await updateFolder(env, 'ws1', id, { tags: 'topic: sleep, cta: store' })).tags).toEqual({ format: 'ugc', hook: 'feature', topic: 'sleep', cta: 'store' });
    await expect(updateFolder(env, 'ws1', id, { tags: [1] })).rejects.toThrow(/object/);
  });
});

describe('snapshots', () => {
  beforeEach(() => resetDb(env));

  it('files a reading under a fixed age only inside its window', () => {
    expect(snapshotAge(1800)).toBe(null);
    expect(snapshotAge(3600 + 60)).toBe('1h');
    expect(snapshotAge(3 * 3600)).toBe(null);
    expect(snapshotAge(30 * 3600)).toBe('24h');
    expect(snapshotAge(4 * 86400)).toBe('3d');
    expect(snapshotAge(8 * 86400)).toBe('7d');
    expect(snapshotAge(20 * 86400)).toBe(null);
  });

  it('keeps the first reading at each age and reads fresh posts hourly', async () => {
    await account('tt1');
    await post('a', 'tt1', T);
    let views = 100;
    const tk = fakeTk({ userStats: async () => ({ follower_count: 1 }),
      videoStats: async (tok, ids) => ids.map(id => ({ id, view_count: views, like_count: 5 })) });
    await refreshStats(env, {}, tk, T + 3700, 6);
    views = 150;
    await refreshStats(env, {}, tk, T + 3700 + 3601, 6); // still young: read again after an hour, but past 2h, no new 1h
    const snaps = (await env.DB.prepare("SELECT age, stats FROM post_snapshots WHERE post_id = 'a'").all()).results;
    expect(snaps.map(s => s.age)).toEqual(['1h']);
    expect(JSON.parse(snaps[0].stats).views).toBe(100);
    expect(JSON.parse((await env.DB.prepare("SELECT stats FROM posts WHERE id = 'a'").first()).stats).views).toBe(150);
    views = 900;
    await refreshStats(env, {}, tk, T + 26 * 3600, 6);
    const ages = (await env.DB.prepare("SELECT age FROM post_snapshots WHERE post_id = 'a' ORDER BY at").all()).results.map(r => r.age);
    expect(ages).toEqual(['1h', '24h']);
  });
});

describe('comparePosts', () => {
  beforeEach(() => resetDb(env));

  it('groups by a tag, with rates, account index and an untagged group', async () => {
    await account('big'); await account('small');
    const s1 = await folder('Snooze', { batch: 'series 1', hook: 'problem' });
    const s2 = await folder('Wake up', { batch: 'series 2', hook: 'feature' });
    await post('p1', 'big', T - 86400, { folder: s1, stats: { views: 700, likes: 30, shares: 1 } });
    await post('p2', 'big', T - 2 * 86400, { folder: s1, stats: { views: 800, likes: 10 } });
    await post('p3', 'big', T - 3 * 86400, { folder: s2, stats: { views: 650, likes: 1 } });
    await post('p4', 'small', T - 86400, { folder: s2, stats: { views: 100, likes: 2 } });
    await post('p5', 'small', T - 86400, { stats: { views: 0, likes: 0 } });
    const r = await comparePosts(env, 'ws1', { by: 'batch' }, T);
    expect(r.groups.map(g => g.group)).toEqual(['series 1', 'series 2', '(untagged)']);
    const one = r.groups[0];
    expect(one.posts).toBe(2);
    expect(one.median_views).toBe(750);
    expect(one.like_rate).toBe(2.67);
    expect(one.small).toBe(true);
    expect(r.groups[2].zero_view_posts).toBe(1);
    expect(r.group_keys).toEqual(expect.arrayContaining(['account', 'batch', 'hook']));
    expect(r.tags.hook).toEqual(['feature', 'problem']);
    // index: p4 is small's normal-sized post (median of 100 and 0 is 50, so 2.0)
    expect(r.groups[1].examples.find(e => e.post_id === 'p4').index).toBe(2);
    const where = await comparePosts(env, 'ws1', { by: 'account', where: { hook: 'feature' } }, T);
    expect(where.posts).toBe(2);
  });

  it('compares at a fixed age from snapshots only', async () => {
    await account('tt1');
    const f = await folder('A', { batch: 'x' });
    await post('p1', 'tt1', T - 10 * 86400, { folder: f, stats: { views: 5000, likes: 50 } });
    await post('p2', 'tt1', T - 2 * 86400, { folder: f, stats: { views: 300, likes: 9 } });
    await env.DB.prepare(`INSERT INTO post_snapshots (post_id, age, at, stats) VALUES ('p1', '24h', 1, '{"views":400,"likes":4}')`).run();
    const r = await comparePosts(env, 'ws1', { by: 'batch', age: '24h' }, T);
    expect(r.posts).toBe(1);
    expect(r.groups[0].median_views).toBe(400);
    await expect(comparePosts(env, 'ws1', { age: '2d' }, T)).rejects.toThrow(/age/);
  });
});
