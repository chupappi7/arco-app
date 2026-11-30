import { env } from 'cloudflare:test';
import { describe, it, expect, beforeEach } from 'vitest';
import { resetDb } from './helpers.js';
import { runCleanup, deleteWorkspace } from '../src/cleanup.js';

const T = 1_800_000_000;
async function img(key, { deleteAfter = null, postId = null, ws = 'ws_1' } = {}) {
  await env.MEDIA.put(key, new Uint8Array([0xff, 0xd8, 0xff]));
  await env.DB.prepare(`INSERT INTO media (key, workspace_id, bytes, content_type, created_at, post_id, delete_after)
      VALUES (?, ?, 3, 'image/jpeg', ?, ?, ?)`).bind(key, ws, T, postId, deleteAfter).run();
}

describe('cleanup', () => {
  beforeEach(() => resetDb(env));

  it('deletes only images whose delete_after has passed', async () => {
    await img('ws_1/old.jpg', { deleteAfter: T - 1 });
    await img('ws_1/later.jpg', { deleteAfter: T + 100 });
    await img('ws_1/queued.jpg', { postId: 'pst_q' });          // attached to a live post: never deleted
    const r = await runCleanup(env, T);
    expect(r.images).toBe(1);
    expect(await env.MEDIA.head('ws_1/old.jpg')).toBeNull();
    expect(await env.MEDIA.head('ws_1/later.jpg')).not.toBeNull();
    expect(await env.MEDIA.head('ws_1/queued.jpg')).not.toBeNull();
  });

  it('takes a video\'s still with it', async () => {
    await img('ws_1/clip.mp4', { deleteAfter: T - 1 });
    await env.MEDIA.put('ws_1/clip.mp4.jpg', new Uint8Array([0xff, 0xd8, 0xff]));
    await runCleanup(env, T);
    expect(await env.MEDIA.head('ws_1/clip.mp4')).toBeNull();
    expect(await env.MEDIA.head('ws_1/clip.mp4.jpg')).toBeNull();
  });

  it('removes a library video 30 days after it was posted, unless a post still waits for it', async () => {
    const post = (id, key, status, at) => env.DB.prepare(`INSERT INTO posts (id, workspace_id, account_id, status, image_keys, settings,
        scheduled_at, next_attempt_at, video_key, created_at, updated_at) VALUES (?, 'ws_1', 'acc_1', ?, '[]', '{}', ?, ?, ?, 1, 1)`)
      .bind(id, status, at, at, key).run();
    for (const k of ['old', 'recent', 'requeued', 'unposted']) await img(`ws_1/${k}.mp4`);
    await post('p1', 'ws_1/old.mp4', 'published', T - 31 * 86400);
    await post('p2', 'ws_1/recent.mp4', 'published', T - 5 * 86400);
    await post('p3', 'ws_1/requeued.mp4', 'published', T - 40 * 86400);
    await post('p4', 'ws_1/requeued.mp4', 'queued', T + 86400);
    await runCleanup(env, T);
    expect(await env.MEDIA.head('ws_1/old.mp4')).toBeNull();
    for (const k of ['recent', 'requeued', 'unposted']) expect(await env.MEDIA.head(`ws_1/${k}.mp4`)).not.toBeNull();
  });

  it('removes expired sessions', async () => {
    await env.DB.prepare('INSERT INTO sessions (id_hash, workspace_id, expires_at) VALUES (?, ?, ?)').bind('h1', 'ws_1', T - 1).run();
    await env.DB.prepare('INSERT INTO sessions (id_hash, workspace_id, expires_at) VALUES (?, ?, ?)').bind('h2', 'ws_1', T + 1).run();
    expect((await runCleanup(env, T)).sessions).toBe(1);
  });

  it('deleteWorkspace removes every row and image for that workspace only', async () => {
    await env.DB.prepare('INSERT INTO workspaces (id, created_at) VALUES (?, ?), (?, ?)').bind('ws_1', T, 'ws_2', T).run();
    await img('ws_1/a.jpg');
    await img('ws_2/b.jpg', { ws: 'ws_2' });
    await env.DB.prepare('INSERT INTO sessions (id_hash, workspace_id, expires_at) VALUES (?, ?, ?)').bind('h1', 'ws_1', T + 99).run();
    await deleteWorkspace(env, 'ws_1');
    expect(await env.MEDIA.head('ws_1/a.jpg')).toBeNull();
    expect(await env.MEDIA.head('ws_2/b.jpg')).not.toBeNull();
    for (const t of ['workspaces', 'sessions', 'media']) {
      const { n } = await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE ${t === 'workspaces' ? 'id' : 'workspace_id'} = 'ws_1'`).first();
      expect(n).toBe(0);
    }
  });
});

import { strictDb } from './d1limit.js';

describe('cleanup at production D1 limits', () => {
  beforeEach(() => resetDb(env));

  it('removes 150 expired images in one pass without exceeding 100 bound parameters', async () => {
    for (let i = 0; i < 150; i++) await img(`ws_1/e${i}.jpg`, { deleteAfter: T - 1 });
    const strict = { ...env, DB: strictDb(env.DB) };
    const r = await runCleanup(strict, T);
    expect(r.images).toBe(150);
    const { n } = await env.DB.prepare('SELECT COUNT(*) AS n FROM media').first();
    expect(n).toBe(0);
  });

  it('deleteWorkspace with 150 images leaves no rows behind', async () => {
    await env.DB.prepare('INSERT INTO workspaces (id, created_at) VALUES (?, ?)').bind('ws_1', T).run();
    for (let i = 0; i < 150; i++) await img(`ws_1/d${i}.jpg`);
    await deleteWorkspace({ ...env, DB: strictDb(env.DB) }, 'ws_1');
    const { n } = await env.DB.prepare(`SELECT COUNT(*) AS n FROM media WHERE workspace_id = 'ws_1'`).first();
    expect(n).toBe(0);
    expect(await env.MEDIA.head('ws_1/d0.jpg')).toBeNull();
  });
});
