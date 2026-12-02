import { env as baseEnv } from 'cloudflare:test';
import { describe, it, expect, beforeEach } from 'vitest';
import { resetDb, callWorker, signUp } from './helpers.js';
import { startEmail, verifyEmail } from '../src/users.js';
import { claimDue } from '../src/publisher.js';
import { encrypt } from '../src/crypto.js';

const T = 1_800_000_000;
const RU = 'https://arco-publisher.vercel.app/api/auth/callback';
const ADMIN = 'boss@test.dev';
const env = { ...baseEnv, ADMIN_EMAILS: ` ${ADMIN.toUpperCase()} , other@test.dev` };
const as = (sid, path, method = 'GET', body) =>
  callWorker(path, { method, headers: { Cookie: `tt_sid=${sid}` }, body, env: { ADMIN_EMAILS: env.ADMIN_EMAILS } });
const settings = JSON.stringify({ privacy_level: 'PUBLIC_TO_EVERYONE', disable_comment: false,
  auto_add_music: false, brand_organic: false, branded_content: false });

async function connectTikTok(sid) {
  return callWorker('/internal/oauth', { method: 'POST', headers: { 'X-Internal-Secret': baseEnv.INTERNAL_SECRET },
    body: { code: 'c', code_verifier: 'v', redirect_uri: RU, session_id: sid }, env: { ADMIN_EMAILS: env.ADMIN_EMAILS } });
}

async function queuePost(ws, accountId, at) {
  const id = 'pst_' + Math.random().toString(16).slice(2, 10);
  await baseEnv.DB.prepare(`INSERT INTO posts (id, workspace_id, account_id, status, image_keys, settings,
      scheduled_at, next_attempt_at, created_at, updated_at) VALUES (?, ?, ?, 'queued', '[]', ?, ?, ?, ?, ?)`)
    .bind(id, ws, accountId, settings, at, at, T, T).run();
  return id;
}

describe('site admin', () => {
  let admin, kevin;
  beforeEach(async () => {
    await resetDb(baseEnv);
    admin = await signUp(baseEnv, ADMIN);
    kevin = await signUp(baseEnv, 'kevin@test.dev');
  });

  it('keeps Experiments to the site admins, in the app and over their API key', async () => {
    expect((await as(kevin.sid, '/v1/experiments')).status).toBe(404);
    expect((await (await as(kevin.sid, '/v1/me')).json()).experiments).toBe(false);
    expect((await as(admin.sid, '/v1/experiments')).status).toBe(200);
    expect((await (await as(admin.sid, '/v1/me')).json()).experiments).toBe(true);
    const names = async sid => {
      const { api_key } = await (await as(sid, '/v1/api-key', 'POST')).json();
      const h = { Authorization: `Bearer ${api_key}` };
      const list = await (await callWorker('/mcp', { method: 'POST', headers: h, body: { jsonrpc: '2.0', id: 1, method: 'tools/list' }, env: { ADMIN_EMAILS: env.ADMIN_EMAILS } })).json();
      const call = await (await callWorker('/mcp', { method: 'POST', headers: h, body: { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'compare_posts', arguments: {} } }, env: { ADMIN_EMAILS: env.ADMIN_EMAILS } })).json();
      return { tools: list.result.tools.map(t => t.name), call };
    };
    const k = await names(kevin.sid), a = await names(admin.sid);
    expect(k.tools).not.toContain('compare_posts');
    expect(k.call.error.code).toBe(-32602);
    expect(a.tools).toContain('compare_posts');
    expect(a.call.result.isError).toBeFalsy();
  });

  it('is invisible to everyone not in ADMIN_EMAILS, API keys included', async () => {
    expect((await as(kevin.sid, '/v1/admin/overview')).status).toBe(404);
    const { api_key } = await (await as(admin.sid, '/v1/api-key', 'POST')).json();
    const viaKey = await callWorker('/v1/admin/overview', { headers: { Authorization: `Key ${api_key}` }, env: { ADMIN_EMAILS: env.ADMIN_EMAILS } });
    expect(viaKey.status).toBe(404);
    // With no ADMIN_EMAILS set, nobody is the site admin.
    const unset = await callWorker('/v1/admin/overview', { headers: { Cookie: `tt_sid=${admin.sid}` } });
    expect(unset.status).toBe(404);
    expect((await as(admin.sid, '/v1/admin/overview')).status).toBe(200);
  });

  it('lists every workspace with its owner, accounts and posts', async () => {
    await connectTikTok(kevin.sid);
    const { totals, workspaces } = await (await as(admin.sid, '/v1/admin/overview')).json();
    expect(totals).toMatchObject({ workspaces: 2, users: 2, accounts: 1, suspended: 0 });
    const k = workspaces.find(w => w.id === kevin.ws);
    expect(k).toMatchObject({ owner_email: 'kevin@test.dev', accounts: 1, platforms: ['tiktok'], members: 1 });
    const detail = await (await as(admin.sid, `/v1/admin/workspaces/${kevin.ws}`)).json();
    expect(detail.accounts[0]).toMatchObject({ platform: 'tiktok', username: 'creator', blocked: false });
    expect(detail.accounts[0]).not.toHaveProperty('refresh_token_enc');
    expect(detail.members[0]).toMatchObject({ email: 'kevin@test.dev', role: 'owner' });
  });

  it('suspending locks the workspace out of the page, its API key and account connecting', async () => {
    const { api_key } = await (await as(kevin.sid, '/v1/api-key', 'POST')).json();
    const res = await as(admin.sid, `/v1/admin/workspaces/${kevin.ws}/suspend`, 'POST', { reason: 'unpaid' });
    expect(res.status).toBe(200);
    expect((await res.json()).workspace).toMatchObject({ suspended_reason: 'unpaid' });

    // The old session was signed out; a fresh one is refused with a clear code.
    expect((await as(kevin.sid, '/v1/me')).status).toBe(401);
    const { newSession } = await import('../src/users.js');
    const fresh = await newSession(baseEnv, kevin.userId, kevin.ws);
    const me = await as(fresh, '/v1/me');
    expect(me.status).toBe(403);
    expect((await me.json()).code).toBe('suspended');
    expect((await as(fresh, '/v1/logout', 'POST')).status).toBe(200);

    const key = await callWorker('/v1/accounts', { headers: { Authorization: `Key ${api_key}` } });
    expect(key.status).toBe(403);
    const fresh2 = await newSession(baseEnv, kevin.userId, kevin.ws);
    expect((await connectTikTok(fresh2)).status).toBe(403);
    // Other workspaces are untouched.
    expect((await as(admin.sid, '/v1/me')).status).toBe(200);
  });

  it('a suspended workspace posts nothing; lifting it fails what came due meanwhile and posts the rest', async () => {
    await connectTikTok(kevin.sid);
    const acc = await baseEnv.DB.prepare('SELECT id FROM accounts WHERE workspace_id = ?').bind(kevin.ws).first();
    const due = await queuePost(kevin.ws, acc.id, T);
    const later = await queuePost(kevin.ws, acc.id, T + 7200);
    await as(admin.sid, `/v1/admin/workspaces/${kevin.ws}/suspend`, 'POST', {});
    expect(await claimDue(baseEnv, T + 10)).toHaveLength(0);

    const { unsuspendWorkspace } = await import('../src/admin.js');
    await unsuspendWorkspace(baseEnv, kevin.ws, T + 60);
    const p = id => baseEnv.DB.prepare('SELECT status, fail_reason FROM posts WHERE id = ?').bind(id).first();
    expect(await p(due)).toMatchObject({ status: 'failed' });
    expect((await p(due)).fail_reason).toMatch(/suspended/);
    expect(await p(later)).toMatchObject({ status: 'queued' });
    expect((await claimDue(baseEnv, T + 7300)).map(r => r.id)).toEqual([later]);
  });

  it('blocking emails and accounts on suspend stops signing up again and reconnecting elsewhere', async () => {
    await connectTikTok(kevin.sid);
    await as(admin.sid, `/v1/admin/workspaces/${kevin.ws}/suspend`, 'POST', { block_emails: true, block_accounts: true });
    const { blocks } = await (await as(admin.sid, '/v1/admin/blocks')).json();
    expect(blocks.map(b => `${b.kind}:${b.value}`).sort()).toEqual(['account:open-1', 'email:kevin@test.dev']);

    const sent = [];
    const mailEnv = { ...baseEnv, __mail: { send: async m => { sent.push(m); } } };
    expect(await startEmail(mailEnv, { email: 'Kevin@test.dev' })).toEqual({ ok: true });
    expect(sent).toHaveLength(0);
    await expect(verifyEmail(mailEnv, { email: 'kevin@test.dev', code: '123456' })).rejects.toMatchObject({ status: 403 });

    // The same TikTok account cannot be connected to a brand-new workspace.
    const other = await signUp(baseEnv, 'kevin2@test.dev');
    expect((await connectTikTok(other.sid)).status).toBe(403);

    // Removing the block lets it through again.
    await as(admin.sid, '/v1/admin/blocks/remove', 'POST', { kind: 'account', value: 'open-1' });
    await as(admin.sid, `/v1/admin/workspaces/${kevin.ws}/delete`, 'POST', { confirm: kevin.ws });
    expect((await connectTikTok(other.sid)).status).toBe(200);
  });

  it('a blocked account posts nothing even in a workspace that is not suspended', async () => {
    await connectTikTok(kevin.sid);
    const acc = await baseEnv.DB.prepare('SELECT id FROM accounts WHERE workspace_id = ?').bind(kevin.ws).first();
    await queuePost(kevin.ws, acc.id, T);
    await as(admin.sid, '/v1/admin/blocks', 'POST', { kind: 'account', value: 'open-1', note: 'spam' });
    expect(await claimDue(baseEnv, T + 10)).toHaveLength(0);
  });

  it('deleting needs the workspace id typed back', async () => {
    expect((await as(admin.sid, `/v1/admin/workspaces/${kevin.ws}/delete`, 'POST', { confirm: 'yes' })).status).toBe(400);
    expect((await as(admin.sid, `/v1/admin/workspaces/${kevin.ws}/delete`, 'POST', { confirm: kevin.ws })).status).toBe(200);
    expect(await baseEnv.DB.prepare('SELECT 1 FROM workspaces WHERE id = ?').bind(kevin.ws).first()).toBeNull();
  });
});
