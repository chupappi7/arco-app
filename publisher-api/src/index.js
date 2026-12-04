import { json, HttpError, match, readJson, now } from './http.js';
import { tkFor, TikTokError } from './tiktok.js';
import { oauthIntake, metaIntake, igIntake, thIntake, ytIntake, rotateApiKey, revokeApiKey, revealApiKey, renameApiKey, logout } from './auth.js';
import { ytFor } from './youtube.js';
import { startEmail, verifyEmail, callerFor, need, myWorkspaces, switchWorkspace, addWorkspace, updateWorkspace,
  logoutEverywhere, transferOwnership, listMembers, invite, cancelInvite, acceptInvite, updateMember, removeMember } from './users.js';
import { metaFor, MetaError } from './meta.js';
import { listAccounts, creatorInfoFor, disconnect, refreshInstagramTokens, setInboxMode } from './accounts.js';
import * as L from './limits.js';
import { uploadMedia, serveMedia, copyMedia, videoTicket, uploadVideo, uploadCors, putPoster } from './media.js';
import { listLibrary, addToLibrary, moveInLibrary, removeFromLibrary } from './library.js';
import { listFolders, createFolder, updateFolder, deleteFolder } from './folders.js';
import { comparePosts } from './experiments.js';
import { freeSlots, schedulePlan, undoBatch, approvePost, findPosts, resolveBrand, workspaceInfo, parseWhen } from './planner.js';
import { mcp } from './mcp.js';
import { createPost, listPosts, cancelPost, retryPost, listDrafts, updatePost } from './posts.js';
import { tick, publishNow } from './publisher.js';
import { notifyFailures } from './notify.js';
import { writeCaptions, aiUsage } from './ai.js';
import { runCleanup, deleteWorkspace } from './cleanup.js';
import { refreshStats, getStats, STATS_PER_TICK } from './stats.js';
import { listBrands, createBrand, renameBrand, deleteBrand, assign } from './brands.js';
import { listCompetitors, addCompetitor, removeCompetitor, refreshCompetitors } from './competitors.js';
import { listNotifications, markSeen, runNotifications } from './notifications.js';
import { needSiteAdmin, adminEmails, canExperiment, assertActive, adminOverview, adminWorkspace, suspendWorkspace, unsuspendWorkspace,
  adminDeleteWorkspace, listBlocks, addBlock, removeBlock } from './admin.js';

async function me(req, env, { who }) {
  const ws = who.ws;
  const row = await env.DB.prepare('SELECT name, timezone, slots, api_key_hash, api_key_hint, api_key_name, api_key_at, api_key_used_at, api_key_enc IS NOT NULL AS api_key_copyable, ai_review FROM workspaces WHERE id = ?').bind(ws).first();
  const user = who.userId ? await env.DB.prepare('SELECT email FROM users WHERE id = ?').bind(who.userId).first() : null;
  return json({
    user: user ? { id: who.userId, email: user.email } : null,
    site_admin: !!user && who.via === 'session' && adminEmails(env).includes(user.email),
    experiments: await canExperiment(env, who),
    // A workspace from before email sign-in: the page asks for an email.
    needs_email: who.via === 'legacy',
    workspace: { id: ws, name: row?.name || 'My workspace', timezone: row?.timezone || null, slots: row?.slots ? JSON.parse(row.slots) : null, role: who.role, brand_scope: who.scope },
    workspaces: await myWorkspaces(env, who.userId),
    workspace_id: ws,
    accounts: await listAccounts(env, who),
    brands: await listBrands(env, who),
    api_key_set: !!row?.api_key_hash,
    api_key_hint: row?.api_key_hash ? row.api_key_hint || null : null,
    api_key_name: row?.api_key_hash ? row.api_key_name || 'Main key' : null,
    api_key_at: row?.api_key_hash ? row.api_key_at || null : null,
    api_key_used_at: row?.api_key_hash ? row.api_key_used_at || null : null,
    api_key_copyable: !!row?.api_key_copyable,
    ai_review: row ? !!row.ai_review : false,
    limits: { accounts: L.MAX_ACCOUNTS, queued: L.MAX_QUEUED, images: L.MAX_IMAGES,
              image_bytes: L.MAX_IMAGE_BYTES, workspace_bytes: L.MAX_WORKSPACE_BYTES,
              min_lead_seconds: L.MIN_LEAD_SECONDS, ig_images: L.IG_MAX_IMAGES, ig_caption: L.IG_MAX_CAPTION,
              th_images: L.TH_MAX_IMAGES, th_caption: L.TH_MAX_CAPTION,
              video_bytes: L.MAX_VIDEO_BYTES },
    facebook_enabled: !!(env.META_APP_ID && env.META_APP_SECRET),
    instagram_enabled: !!(env.IG_APP_ID && env.IG_APP_SECRET),
    threads_enabled: !!(env.TH_APP_ID && env.TH_APP_SECRET),
    youtube_enabled: !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
    ai_enabled: !!(env.ANTHROPIC_API_KEY || env.__ai),
    competitors_enabled: !!env.GOOGLE_API_KEY,
  });
}

const body = req => readJson(req);

// [method, pattern, handler, access]. access is 'public', 'internal', 'site'
// (the site admin), or the lowest role allowed: 'member', 'admin', 'owner'. Handlers get `who`
// ({ ws, userId, role, scope }) and pass it, not a bare workspace id, to
// anything that reads accounts or posts, so brand limits apply everywhere.
export const ROUTES = [
  // The site admin (ADMIN_EMAILS), across every workspace. Answers 404 to anyone else.
  ['GET', '/v1/admin/overview', async (req, env) => json(await adminOverview(env)), 'site'],
  ['GET', '/v1/admin/workspaces/:id', async (req, env, { params }) => json(await adminWorkspace(env, params.id)), 'site'],
  ['POST', '/v1/admin/workspaces/:id/suspend', async (req, env, { params }) => json(await suspendWorkspace(env, params.id, await body(req))), 'site'],
  ['POST', '/v1/admin/workspaces/:id/unsuspend', async (req, env, { params }) => json(await unsuspendWorkspace(env, params.id)), 'site'],
  ['POST', '/v1/admin/workspaces/:id/delete', async (req, env, { params }) => json(await adminDeleteWorkspace(env, params.id, await body(req))), 'site'],
  ['GET', '/v1/admin/blocks', async (req, env) => json(await listBlocks(env)), 'site'],
  ['POST', '/v1/admin/blocks', async (req, env) => json(await addBlock(env, await body(req))), 'site'],
  ['POST', '/v1/admin/blocks/remove', async (req, env) => json(await removeBlock(env, await body(req))), 'site'],

  ['POST', '/internal/oauth', async (req, env, { tk }) => json(await oauthIntake(env, tk, await body(req))), 'internal'],
  ['POST', '/internal/meta-oauth', async (req, env) => json(await metaIntake(env, metaFor(env), await body(req))), 'internal'],
  ['POST', '/internal/ig-oauth', async (req, env) => json(await igIntake(env, metaFor(env), await body(req))), 'internal'],
  ['POST', '/internal/th-oauth', async (req, env) => json(await thIntake(env, metaFor(env), await body(req))), 'internal'],
  ['POST', '/internal/yt-oauth', async (req, env) => json(await ytIntake(env, ytFor(env), await body(req))), 'internal'],
  ['POST', '/internal/email-verify', async (req, env) => json(await verifyEmail(env, await body(req))), 'internal'],
  ['POST', '/v1/auth/email/start', async (req, env) => json(await startEmail(env, await body(req))), 'public'],

  ['GET', '/v1/me', me, 'member'],
  ['DELETE', '/v1/me', async (req, env, { who }) => { await deleteWorkspace(env, who.ws); return json({ ok: true }); }, 'owner'],
  ['POST', '/v1/logout', async (req, env) => { await logout(env, req); return json({ ok: true }); }, 'member'],
  ['POST', '/v1/logout-all', async (req, env, { who }) => json(await logoutEverywhere(env, who)), 'member'],
  ['POST', '/v1/api-key', async (req, env, { who }) => json({ api_key: await rotateApiKey(env, who.ws) }), 'owner'],
  ['GET', '/v1/api-key', async (req, env, { who }) => json({ api_key: await revealApiKey(env, who.ws) }), 'owner'],
  ['PATCH', '/v1/api-key', async (req, env, { who }) => json(await renameApiKey(env, who.ws, (await body(req)).name)), 'owner'],
  ['DELETE', '/v1/api-key', async (req, env, { who }) => { await revokeApiKey(env, who.ws); return json({ ok: true }); }, 'owner'],

  ['POST', '/v1/workspaces', async (req, env, { who }) => json(await addWorkspace(env, who, await body(req))), 'member'],
  ['POST', '/v1/session/workspace', async (req, env, { who }) => json(await switchWorkspace(env, who, await body(req))), 'member'],
  ['PATCH', '/v1/workspace', async (req, env, { who }) => json(await updateWorkspace(env, who, await body(req))), 'admin'],
  ['POST', '/v1/workspace/transfer', async (req, env, { who }) => json(await transferOwnership(env, who, await body(req))), 'owner'],
  ['GET', '/v1/members', async (req, env, { who }) => json(await listMembers(env, who)), 'admin'],
  ['POST', '/v1/invites', async (req, env, { who }) => json(await invite(env, who, await body(req))), 'admin'],
  ['DELETE', '/v1/invites/:id', async (req, env, { who, params }) => json(await cancelInvite(env, who, params.id)), 'admin'],
  ['POST', '/v1/invites/accept', async (req, env, { who }) => json(await acceptInvite(env, who, await body(req))), 'member'],
  ['PATCH', '/v1/members/:id', async (req, env, { who, params }) => json(await updateMember(env, who, params.id, await body(req))), 'admin'],
  ['DELETE', '/v1/members/:id', async (req, env, { who, params }) => json(await removeMember(env, who, params.id)), 'member'],

  ['GET', '/v1/accounts', async (req, env, { who }) => json({ accounts: await listAccounts(env, who) }), 'member'],
  ['DELETE', '/v1/accounts/:id', async (req, env, { who, params }) => { await disconnect(env, who, params.id); return json({ ok: true }); }, 'admin'],
  ['PATCH', '/v1/accounts/:id', async (req, env, { who, params }) => {
    const b = await body(req);
    if (b && 'inbox_mode' in b) return json(await setInboxMode(env, who, params.id, !!b.inbox_mode));
    return json(await assign(env, who.ws, [params.id], b.brand_id ?? null));
  }, 'admin'],
  ['GET', '/v1/accounts/:id/creator-info', async (req, env, { who, params, tk }) => json(await creatorInfoFor(env, tk, who, params.id)), 'member'],
  ['GET', '/v1/brands', async (req, env, { who }) => json({ brands: await listBrands(env, who) }), 'member'],
  ['POST', '/v1/brands', async (req, env, { who }) => json(await createBrand(env, who.ws, await body(req))), 'admin'],
  ['PATCH', '/v1/brands/:id', async (req, env, { who, params }) => json(await renameBrand(env, who.ws, params.id, await body(req))), 'admin'],
  ['DELETE', '/v1/brands/:id', async (req, env, { who, params }) => json(await deleteBrand(env, who.ws, params.id)), 'admin'],
  ['POST', '/v1/brands/:id/accounts', async (req, env, { who, params }) =>
    json(await assign(env, who.ws, (await body(req)).account_ids, params.id)), 'admin'],

  ['POST', '/v1/media', async (req, env, { who }) => json(await uploadMedia(env, who.ws, req)), 'member'],
  ['GET', '/v1/library', async (req, env, { who, url }) => json(await listLibrary(env, who, url.searchParams.get('brand') || 'all')), 'member'],
  ['POST', '/v1/library', async (req, env, { who }) => json(await addToLibrary(env, who, await body(req))), 'member'],
  ['PATCH', '/v1/library', async (req, env, { who }) => json(await moveInLibrary(env, who, await body(req))), 'member'],
  ['POST', '/v1/library/remove', async (req, env, { who }) => json(await removeFromLibrary(env, who, await body(req))), 'member'],
  ['GET', '/v1/folders', async (req, env, { who, url }) => json({ folders: await listFolders(env, who,
    { brand: url.searchParams.get('brand') || 'all', status: url.searchParams.get('status') || 'all' }) }), 'member'],
  ['POST', '/v1/folders', async (req, env, { who }) => json(await createFolder(env, who, await body(req))), 'member'],
  ['PATCH', '/v1/folders/:id', async (req, env, { who, params }) => json(await updateFolder(env, who, params.id, await body(req))), 'member'],
  ['DELETE', '/v1/folders/:id', async (req, env, { who, params, url }) =>
    json(await deleteFolder(env, who, params.id, { removeItems: url.searchParams.get('remove_items') === '1' })), 'member'],
  ['GET', '/v1/slots', async (req, env, { who, url }) => {
    const info = await workspaceInfo(env, who.ws), from = url.searchParams.get('from');
    return json(await freeSlots(env, who, await resolveBrand(env, who, url.searchParams.get('brand') ?? 'none'),
      { info, count: Math.min(50, Math.max(1, Number(url.searchParams.get('count')) || 10)), from: from ? parseWhen(from, info.timezone) : undefined }));
  }, 'member'],
  ['POST', '/v1/plans', async (req, env, { who, tk }) => json(await schedulePlan(env, tk, who, await body(req))), 'member'],
  ['POST', '/v1/batches/:id/undo', async (req, env, { who, params }) => json(await undoBatch(env, who, params.id)), 'member'],
  ['GET', '/v1/agenda', async (req, env, { who, url }) => json(await findPosts(env, who, Object.fromEntries(
    ['from', 'to', 'brand', 'status'].filter(k => url.searchParams.has(k)).map(k => [k, url.searchParams.get(k)])))), 'member'],
  ['POST', '/v1/posts/:id/approve', async (req, env, { who, params, tk }) => json(await approvePost(env, tk, who, params.id, await body(req))), 'member'],
  ['POST', '/mcp', mcp, 'member'],
  ['GET', '/mcp', async () => new Response('ARCO Publisher MCP: POST JSON-RPC here.', { status: 405, headers: { Allow: 'POST' } }), 'public'],
  ['POST', '/v1/media/copy', async (req, env, { who }) => json(await copyMedia(env, who, (await body(req)).keys)), 'member'],
  ['POST', '/v1/media/video', async (req, env, { who }) => json(await videoTicket(env, who, await body(req), req)), 'member'],
  ['PUT', '/v1/media/poster', async (req, env, { who, url }) => json(await putPoster(env, who, url.searchParams.get('key'), req)), 'member'],
  // The page PUTs a video here directly (cross-origin), with a ticket from above.
  ['OPTIONS', '/upload/:token', async (req, env) => new Response(null, { status: 204, headers: uploadCors(env) }), 'public'],
  ['PUT', '/upload/:token', async (req, env, { params }) => {
    let res;
    try { res = json(await uploadVideo(env, params.token, req)); } catch (err) { res = toResponse(err); }
    for (const [k, v] of Object.entries(uploadCors(env))) res.headers.set(k, v);
    return res;
  }, 'public'],
  ['GET', '/media/:ws/:file', async (req, env, { params }) => serveMedia(env, `${params.ws}/${params.file}`, 'GET', req), 'public'],
  // TikTok's fetcher, or a CDN in front of it, may check an image with HEAD first.
  ['HEAD', '/media/:ws/:file', async (req, env, { params }) => serveMedia(env, `${params.ws}/${params.file}`, 'HEAD'), 'public'],
  ['POST', '/v1/posts', async (req, env, { who, tk, ctx }) => {
    const post = await createPost(env, tk, who, await body(req));
    if (post.status === 'queued' && post.scheduled_at <= now()) {
      ctx.waitUntil(publishNow(env, tk, post.id).then(() => notifyFailures(env)).catch(e => console.error('publishNow', e)));
    }
    return json(post);
  }, 'member'],
  ['GET', '/v1/posts', async (req, env, { who, url }) => {
    const from = Number(url.searchParams.get('from')), to = Number(url.searchParams.get('to'));
    if (!Number.isInteger(from) || !Number.isInteger(to) || to <= from || to - from > 62 * 86400) {
      throw new HttpError(400, 'from and to must be epoch seconds, at most 62 days apart');
    }
    return json({ posts: await listPosts(env, who, from, to) });
  }, 'member'],
  ['GET', '/v1/stats', async (req, env, { who, url }) => json(await getStats(env, who, Number(url.searchParams.get('days') || 7),
    undefined, url.searchParams.get('platform') || 'all', url.searchParams.get('brand') || 'all', url.searchParams.get('account') || null, url.searchParams.get('source') || 'all')), 'member'],
  ['GET', '/v1/experiments', async (req, env, { who, url }) => {
    if (!(await canExperiment(env, who))) throw new HttpError(404, 'Not found');
    const q = url.searchParams, where = {};
    for (const [k, v] of q) if (k.startsWith('tag.')) where[k.slice(4)] = v;
    return json(await comparePosts(env, who, { by: q.get('by') || 'batch', age: q.get('age') || 'latest', days: q.get('days') || 90,
      brand: q.get('brand') || 'all', platform: q.get('platform') || 'all', account: q.get('account') || null, where }));
  }, 'member'],
  ['GET', '/v1/notifications', async (req, env, { who, url }) => json(await listNotifications(env, who, url.searchParams.get('brand') || 'all')), 'member'],
  ['POST', '/v1/notifications/seen', async (req, env, { who }) => json(await markSeen(env, who)), 'member'],
  ['GET', '/v1/competitors', async (req, env, { who, url }) => json({ competitors: await listCompetitors(env, who, url.searchParams.get('brand') || 'all') }), 'member'],
  ['POST', '/v1/competitors', async (req, env, { who }) => json(await addCompetitor(env, who, await body(req))), 'member'],
  ['DELETE', '/v1/competitors/:id', async (req, env, { who, params }) => json(await removeCompetitor(env, who, params.id)), 'member'],
  ['POST', '/v1/ai/captions', async (req, env, { who }) => json(await writeCaptions(env, who, await body(req))), 'member'],
  ['GET', '/v1/ai/usage', async (req, env, { who }) => json(await aiUsage(env, who)), 'member'],
  ['GET', '/v1/drafts', async (req, env, { who }) => json({ drafts: await listDrafts(env, who) }), 'member'],
  ['PATCH', '/v1/posts/:id', async (req, env, { who, params }) => json(await updatePost(env, who, params.id, await body(req))), 'member'],
  ['DELETE', '/v1/posts/:id', async (req, env, { who, params }) => json(await cancelPost(env, who, params.id)), 'member'],
  ['POST', '/v1/posts/:id/retry', async (req, env, { who, params }) => json(await retryPost(env, who, params.id)), 'member'],
];

function sameSecret(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

function toResponse(err) {
  if (err instanceof HttpError) return json({ error: err.message, code: err.code }, err.status);
  if (err instanceof TikTokError || err instanceof MetaError || err?.code === 'needs_reconnect') {
    const reconnect = err.code === 'needs_reconnect';
    return json({ error: err.message, code: err.code }, reconnect ? 409 : 502);
  }
  console.error(err);
  return json({ error: 'Something went wrong on our side' }, 500);
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    // Claude's connectors take a link, not a header: /mcp/apk_… carries the key.
    const linked = url.pathname.match(/^\/mcp\/(apk_[0-9a-f]{64})\/?$/);
    if (linked) {
      const h = new Headers(req.headers);
      h.set('Authorization', `Bearer ${linked[1]}`);
      url.pathname = '/mcp';
      req = new Request(url, { method: req.method, headers: h, body: req.body });
    }
    try {
      for (const [method, pattern, handler, access] of ROUTES) {
        if (method !== req.method) continue;
        const params = match(pattern, url.pathname);
        if (!params) continue;
        const context = { params, url, tk: tkFor(env), who: null, ctx };
        if (access === 'internal' && !sameSecret(req.headers.get('X-Internal-Secret') || '', env.INTERNAL_SECRET)) {
          return json({ error: 'forbidden' }, 403);
        }
        if (access !== 'public' && access !== 'internal') {
          const who = await callerFor(env, req);
          if (!who) return json({ error: 'Sign in first' }, 401, url.pathname === '/mcp' ? { 'WWW-Authenticate': 'Bearer realm="ARCO Publisher"' } : {});
          if (access === 'site') await needSiteAdmin(env, who);
          else {
            need(who, access);
            // A suspended workspace can still sign out and see that it is suspended.
            if (url.pathname !== '/v1/logout' && url.pathname !== '/v1/logout-all') assertActive(who);
          }
          context.who = who;
        }
        return await handler(req, env, context);
      }
      return json({ error: 'Not found' }, 404);
    } catch (err) {
      return toResponse(err);
    }
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil((async () => {
      const tk = tkFor(env);
      const counts = await tick(env, tk);
      if (counts.started || counts.published || counts.failed) console.log('tick', JSON.stringify(counts));
      await notifyFailures(env).catch(e => console.error('notify', e));
      await refreshInstagramTokens(env, metaFor(env)).catch(e => console.error('ig refresh', e));
      // Stats use only what publishing left of the per-run call allowance.
      const spare = L.TICK_FETCH_BUDGET - counts.calls - 3;
      await refreshStats(env, metaFor(env), tk, now(), Math.min(STATS_PER_TICK, spare)).catch(e => console.error('stats', e));
      await refreshCompetitors(env).catch(e => console.error('competitors', e));
      await runNotifications(env).catch(e => console.error('notifications', e));
      // Nothing in cleanup is urgent, and each run reads the media table,
      // so every tenth minute rather than every tick (D1 rows_read cap).
      if (new Date(event.scheduledTime).getUTCMinutes() % 10 === 0) await runCleanup(env);
    })());
  },
};
