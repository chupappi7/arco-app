// The site admin: the person running ARCO Publisher, not a workspace's own
// admin. Their emails live in the ADMIN_EMAILS secret (comma separated), so
// no address is written into the code. They can see every workspace, suspend
// one (nobody can use it and nothing it queued is posted until it is lifted),
// block emails from signing in and accounts from being connected, and delete
// a workspace outright.

import { HttpError, now } from './http.js';
import { normEmail } from './users.js';
import { deleteWorkspace } from './cleanup.js';

const KINDS = ['email', 'account'];
const DAY = 86400;

export function adminEmails(env) {
  return String(env.ADMIN_EMAILS || '').split(',').map(e => e.trim().toLowerCase()).filter(Boolean);
}

// Only a person signed in with email, never an API key, and only one listed.
export async function needSiteAdmin(env, who) {
  const list = adminEmails(env);
  if (!who?.userId || !list.length) throw new HttpError(404, 'Not found');
  const user = await env.DB.prepare('SELECT email FROM users WHERE id = ?').bind(who.userId).first();
  if (!user || !list.includes(user.email)) throw new HttpError(404, 'Not found');
  return user.email;
}

// Experiments are for the site admins only: in the app for an admin signed
// in, and over an API key for a workspace an admin belongs to.
export async function canExperiment(env, who) {
  const list = adminEmails(env);
  if (!list.length || !who?.ws) return false;
  if (who.via === 'session') {
    const user = who.userId ? await env.DB.prepare('SELECT email FROM users WHERE id = ?').bind(who.userId).first() : null;
    return !!user && list.includes(String(user.email).toLowerCase());
  }
  const row = await env.DB.prepare(`SELECT 1 FROM memberships m JOIN users u ON u.id = m.user_id
      WHERE m.workspace_id = ? AND lower(u.email) IN (${list.map(() => '?').join(',')}) LIMIT 1`).bind(who.ws, ...list).first();
  return !!row;
}

export async function isBlocked(env, kind, value) {
  if (!value) return false;
  return !!(await env.DB.prepare('SELECT 1 FROM blocks WHERE kind = ? AND value = ?').bind(kind, String(value)).first());
}

export async function assertAccountsAllowed(env, openIds) {
  if (!openIds.length) return;
  const marks = openIds.map(() => '?').join(',');
  const hit = await env.DB.prepare(`SELECT 1 FROM blocks WHERE kind = 'account' AND value IN (${marks}) LIMIT 1`)
    .bind(...openIds).first();
  if (hit) throw new HttpError(403, 'This account cannot be connected to ARCO Publisher.', 'blocked');
}

export function assertActive(who) {
  if (who?.suspended) {
    throw new HttpError(403, 'This workspace is suspended. Contact ARCO Publisher support.', 'suspended');
  }
}

async function wsExists(env, id) {
  const row = await env.DB.prepare('SELECT id, name, suspended_at FROM workspaces WHERE id = ?').bind(id).first();
  if (!row) throw new HttpError(404, 'Workspace not found');
  return row;
}

export async function adminOverview(env, t = now()) {
  const { results: workspaces } = await env.DB.prepare(`
    SELECT w.id, w.name, w.created_at, w.suspended_at, w.suspended_reason, w.api_key_used_at,
      (SELECT u.email FROM memberships m JOIN users u ON u.id = m.user_id
         WHERE m.workspace_id = w.id AND m.role = 'owner' LIMIT 1) AS owner_email,
      (SELECT COUNT(*) FROM memberships m WHERE m.workspace_id = w.id) AS members,
      (SELECT MAX(u.last_seen_at) FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.workspace_id = w.id) AS last_seen_at,
      (SELECT COUNT(*) FROM accounts a WHERE a.workspace_id = w.id) AS accounts,
      (SELECT GROUP_CONCAT(platform) FROM (SELECT DISTINCT a.platform FROM accounts a WHERE a.workspace_id = w.id)) AS platforms,
      (SELECT COUNT(*) FROM posts p WHERE p.workspace_id = w.id AND p.status = 'queued') AS queued,
      (SELECT COUNT(*) FROM posts p WHERE p.workspace_id = w.id AND p.status = 'published' AND COALESCE(p.source, '') != 'import' AND p.updated_at > ?) AS published_7d,
      (SELECT COUNT(*) FROM posts p WHERE p.workspace_id = w.id AND p.status = 'failed' AND p.updated_at > ?) AS failed_7d
    FROM workspaces w ORDER BY w.created_at DESC LIMIT 500`).bind(t - 7 * DAY, t - 7 * DAY).all();
  const totals = await env.DB.prepare(`SELECT
      (SELECT COUNT(*) FROM workspaces) AS workspaces,
      (SELECT COUNT(*) FROM workspaces WHERE suspended_at IS NOT NULL) AS suspended,
      (SELECT COUNT(*) FROM users) AS users,
      (SELECT COUNT(*) FROM accounts) AS accounts,
      (SELECT COUNT(*) FROM posts WHERE status = 'queued') AS queued,
      (SELECT COUNT(*) FROM posts WHERE status = 'published' AND COALESCE(source, '') != 'import' AND updated_at > ?) AS published_7d,
      (SELECT COUNT(*) FROM posts WHERE status = 'failed' AND updated_at > ?) AS failed_7d`).bind(t - 7 * DAY, t - 7 * DAY).first();
  return {
    totals,
    workspaces: workspaces.map(w => ({ ...w, platforms: w.platforms ? w.platforms.split(',') : [] })),
  };
}

export async function adminWorkspace(env, id) {
  const ws = await env.DB.prepare(`SELECT id, name, timezone, created_at, suspended_at, suspended_reason,
      api_key_hash IS NOT NULL AS has_api_key, api_key_used_at FROM workspaces WHERE id = ?`).bind(id).first();
  if (!ws) throw new HttpError(404, 'Workspace not found');
  const [members, accounts, posts] = await Promise.all([
    env.DB.prepare(`SELECT u.email, m.role, u.last_seen_at,
        EXISTS (SELECT 1 FROM blocks b WHERE b.kind = 'email' AND b.value = u.email) AS blocked
        FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.workspace_id = ? ORDER BY m.created_at`).bind(id).all(),
    env.DB.prepare(`SELECT a.id, a.platform, a.open_id, a.username, a.display_name, a.needs_reconnect, a.connected_at,
        EXISTS (SELECT 1 FROM blocks b WHERE b.kind = 'account' AND b.value = a.open_id) AS blocked,
        (SELECT COUNT(*) FROM posts p WHERE p.account_id = a.id AND p.status = 'published' AND COALESCE(p.source, '') != 'import') AS published
        FROM accounts a WHERE a.workspace_id = ? ORDER BY a.platform, a.username`).bind(id).all(),
    env.DB.prepare(`SELECT p.id, p.status, p.scheduled_at, p.updated_at, p.post_url, p.fail_reason, p.source,
        substr(p.caption, 1, 120) AS caption, a.platform, a.username
        FROM posts p LEFT JOIN accounts a ON a.id = p.account_id
        WHERE p.workspace_id = ? ORDER BY p.scheduled_at DESC LIMIT 30`).bind(id).all(),
  ]);
  return { workspace: { ...ws, has_api_key: !!ws.has_api_key }, members: members.results.map(m => ({ ...m, blocked: !!m.blocked })),
    accounts: accounts.results.map(a => ({ ...a, blocked: !!a.blocked })), posts: posts.results };
}

// Suspending signs everyone out of it and pauses its queue; nothing is deleted.
// block_emails / block_accounts also stop its people signing up again and its
// accounts being connected to a fresh workspace.
export async function suspendWorkspace(env, id, body = {}) {
  await wsExists(env, id);
  const t = now();
  const reason = body.reason == null ? null : String(body.reason).slice(0, 300);
  const statements = [
    env.DB.prepare('UPDATE workspaces SET suspended_at = COALESCE(suspended_at, ?), suspended_reason = ? WHERE id = ?').bind(t, reason, id),
    env.DB.prepare('DELETE FROM sessions WHERE workspace_id = ?').bind(id),
  ];
  const note = `workspace ${id}${reason ? `: ${reason}` : ''}`.slice(0, 300);
  if (body.block_emails) {
    statements.push(env.DB.prepare(`INSERT OR IGNORE INTO blocks (kind, value, note, created_at)
        SELECT 'email', u.email, ?, ? FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.workspace_id = ?`).bind(note, t, id));
    statements.push(env.DB.prepare(`DELETE FROM sessions WHERE user_id IN (SELECT user_id FROM memberships WHERE workspace_id = ?)`).bind(id));
  }
  if (body.block_accounts) {
    statements.push(env.DB.prepare(`INSERT OR IGNORE INTO blocks (kind, value, note, created_at)
        SELECT 'account', open_id, ?, ? FROM accounts WHERE workspace_id = ?`).bind(note, t, id));
  }
  await env.DB.batch(statements);
  return adminWorkspace(env, id);
}

// Lifting it lets people back in. Posts whose time passed while it was
// suspended are marked failed with a reason (the owner can retry them), so a
// week of paused posts does not all go out at once; future ones post on time.
export async function unsuspendWorkspace(env, id, t = now()) {
  await wsExists(env, id);
  await env.DB.batch([
    env.DB.prepare('UPDATE workspaces SET suspended_at = NULL, suspended_reason = NULL WHERE id = ?').bind(id),
    env.DB.prepare(`UPDATE posts SET status = 'failed', fail_reason = 'Not posted: the workspace was suspended at the time it was due.',
        notified = 1, updated_at = ? WHERE workspace_id = ? AND status = 'queued' AND next_attempt_at <= ?`).bind(t, id, t),
  ]);
  return adminWorkspace(env, id);
}

export async function adminDeleteWorkspace(env, id, body = {}) {
  const ws = await wsExists(env, id);
  if (body.confirm !== ws.id) throw new HttpError(400, 'Send confirm: the workspace id, to delete it');
  await deleteWorkspace(env, id);
  return { ok: true };
}

export async function listBlocks(env) {
  const { results } = await env.DB.prepare('SELECT kind, value, note, created_at FROM blocks ORDER BY created_at DESC').all();
  return { blocks: results };
}

function cleanBlock(body) {
  const kind = String(body?.kind ?? '');
  if (!KINDS.includes(kind)) throw new HttpError(400, 'kind is email or account');
  let value = String(body?.value ?? '').trim();
  if (kind === 'email') value = normEmail(value);
  if (!value || value.length > 200) throw new HttpError(400, 'value is required');
  return { kind, value };
}

export async function addBlock(env, body) {
  const { kind, value } = cleanBlock(body);
  const note = body?.note == null ? null : String(body.note).slice(0, 300);
  const statements = [env.DB.prepare(`INSERT INTO blocks (kind, value, note, created_at) VALUES (?, ?, ?, ?)
      ON CONFLICT (kind, value) DO UPDATE SET note = excluded.note`).bind(kind, value, note, now())];
  if (kind === 'email') {
    statements.push(env.DB.prepare('DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE email = ?)').bind(value));
  }
  await env.DB.batch(statements);
  return listBlocks(env);
}

export async function removeBlock(env, body) {
  const { kind, value } = cleanBlock(body);
  await env.DB.prepare('DELETE FROM blocks WHERE kind = ? AND value = ?').bind(kind, value).run();
  return listBlocks(env);
}
