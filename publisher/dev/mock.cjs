// Local stand-in for the Worker API, with sample data around "now", for
// working on the page without the real backend:
//   node publisher/dev/mock.cjs   →   http://localhost:4777/app.html
// Cookies: out=1 shows the sign-in page, empty=1 a workspace with nothing in it.
// New posts publish after ~5 s; Instagram ones fail, to show the failure path.
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..', 'public'), PORT = Number(process.env.PORT) || 4777;
const now = () => Math.floor(Date.now() / 1000), H = h => now() + Math.round(h * 3600);
const me = {
  user: { id: 'u1', email: 'thinh@arco.app' }, needs_email: false, site_admin: true, experiments: true,
  workspace: { id: 'ws1', name: 'ARCO Agency', timezone: null, slots: { days: [1, 2, 3, 4, 5], times: ['12:30', '18:00'] }, role: 'owner', brand_scope: null },
  workspaces: [{ id: 'ws1', name: 'ARCO Agency', role: 'owner' }, { id: 'ws2', name: 'Side project', role: 'owner' }],
  accounts: [
    { id: 'a1', platform: 'tiktok', username: 'arco.app', display_name: 'ARCO', avatar_url: '', brand_id: 'b1', needs_reconnect: 0 },
    { id: 'a2', platform: 'instagram', username: 'arco.app', display_name: 'ARCO', avatar_url: '', brand_id: 'b1', needs_reconnect: 0 },
    { id: 'a3', platform: 'facebook', username: 'ARCO Page', display_name: 'ARCO Page', avatar_url: '', brand_id: 'b1', needs_reconnect: 0 },
    { id: 'a8', platform: 'threads', username: 'arco.app', display_name: 'ARCO', avatar_url: '', brand_id: 'b1', needs_reconnect: 0 },
    { id: 'a7', platform: 'youtube', username: 'arcoapp', display_name: 'ARCO', avatar_url: '', brand_id: 'b1', needs_reconnect: 0 },
    { id: 'a4', platform: 'facebook', username: 'Client Bakery', display_name: 'Client Bakery', avatar_url: '', brand_id: 'b2', needs_reconnect: 0 },
    { id: 'a5', platform: 'tiktok', username: 'emilia', display_name: 'Emilia', avatar_url: '', brand_id: null, needs_reconnect: 1 },
    { id: 'a6', platform: 'instagram', username: 'arco.focus', display_name: 'ARCO Focus', avatar_url: '', brand_id: null, needs_reconnect: 0 },
  ],
  brands: [{ id: 'b1', name: 'ARCO', slots: null, voice: '' }, { id: 'b2', name: 'Client Bakery', slots: null, voice: '' }],
  api_key_set: false,
  limits: { accounts: 25, queued: 200, images: 35, image_bytes: 5242880, workspace_bytes: 209715200, min_lead_seconds: 300, ig_images: 10, ig_caption: 2200 },
  facebook_enabled: true, instagram_enabled: true, threads_enabled: true, youtube_enabled: true, ai_enabled: true, competitors_enabled: true,
};
const acc = id => me.accounts.find(a => a.id === id);
// Library: a few photos already filed in folders, plus loose ones.
let lib = ['f1a', 'f1b', 'f1c', 'f2a', 'f2b', 'l1', 'l2'].map((k, i) => ({ key: 'ws1/' + k, url: `/fake/${k}.svg`, brand_id: i < 3 ? 'b2' : i < 5 ? 'b1' : null,
  name: `${k}.jpg`, bytes: (i + 1) * 1.3e6, content_type: 'image/jpeg', folder_id: i < 3 ? 'fld1' : i < 5 ? 'fld2' : null, position: i < 3 ? i : i - 3, created_at: 1 }));
let folders = [{ id: 'fld1', name: 'Black Friday promo', brand_id: 'b2', note: '20% off with code BF20. Not before Friday.', created_at: 2 },
  { id: 'fld2', name: 'Focus mode explained', brand_id: 'b1', note: 'Link in bio', tags: { batch: 'series 1', hook: 'problem' }, created_at: 1 }, { id: 'fld3', name: 'Croissants, behind the scenes', brand_id: 'b2', note: null, created_at: 3 }];
me.ai_review = true;
const folderJson = f => { const items = lib.filter(i => i.folder_id === f.id).sort((a, b) => a.position - b.position)
    .map(i => ({ key: i.key, url: i.url, kind: /^video/.test(i.content_type || '') ? 'video' : 'photo', name: i.name }));
  const ps = posts.filter(x => x.folder_id === f.id), has = st => ps.some(x => x.status === st);
  const status = has('published') ? 'posted' : has('queued') ? 'scheduled' : has('draft') ? 'awaiting_approval' : 'unused';
  return { ...f, brand: f.brand_id ? me.brands.find(b => b.id === f.brand_id)?.name : null, kind: items.some(i => i.kind === 'video') ? 'video' : items.length ? 'photos' : 'empty',
    items, status, next_at: ps.filter(x => x.status !== 'published').map(x => x.scheduled_at).sort()[0] || null,
    posted_at: ps.filter(x => x.status === 'published').map(x => x.scheduled_at).sort().pop() || null }; };
const mk = (id, a, st, h, cap, extra = {}) => ({ id, account_id: a, platform: acc(a).platform, username: acc(a).username, status: st, title: '', caption: cap,
  images: [`/fake/${id}.svg`, `/fake/${id}b.svg`], image_keys: ['k' + id], cover_index: 0, settings: {}, scheduled_at: H(h),
  post_url: st === 'published' ? 'https://example.com/p' : null, fail_reason: st === 'failed' ? 'Instagram could not process the images: aspect ratio not supported' : null,
  group_id: null, updated_at: H(h), stats: null, ...extra });
const comp = (id, handle, title, subs, change) => ({ id, platform: 'youtube', brand_id: null, channel_id: 'UC' + id, handle, title, avatar_url: '', subscribers: subs, views: subs * 40, videos: 120,
  subscribers_change_7d: change, stats_at: now(), url: 'https://www.youtube.com/@' + handle,
  recent: [...Array(10)].map((_, i) => ({ id: id + 'v' + i, title: ['How I study 10 hours a day', 'Phone in another room: 30 days', 'My focus setup 2026', 'Stop doomscrolling (what worked)', 'Deep work for students'][i % 5], published_at: now() - (i * 3 + 1) * 86400, thumb: '', views: i === 2 ? 48000 : 3000 + ((i * 1777) % 9000), likes: 100, comments: 10 })) });
let seenAt = 0;
const ntfs = [
  { id: 'n1', kind: 'breakout', tone: 'win', title: 'Breakout: 12.4K views', body: '4.2× what this account usually gets. Post it again on another account.', post_id: 'p6', account_id: 'a1', brand_id: 'b1', created_at: now() - 1800 },
  { id: 'n2', kind: 'views', tone: 'win', title: 'A post passed 10K views', body: null, post_id: 'p6', account_id: 'a1', brand_id: 'b1', created_at: now() - 3 * 3600 },
  { id: 'n3', kind: 'zero', tone: 'bad', title: '2 posts with 0 views', body: "Instagram hasn't shown them to anyone yet. Common on new accounts or reused clips.", post_id: 'p8', account_id: 'a2', brand_id: 'b1', created_at: now() - 5 * 3600 },
  { id: 'n7', kind: 'empty', tone: 'bad', title: 'Nothing scheduled tomorrow for 2 accounts', body: '@antalanoclips (TikTok), @mariliniclips (TikTok). They posted this week. Queue something to keep the streak.', brand_id: 'b2', created_at: now() - 6 * 3600 },
  { id: 'n4', kind: 'competitor', tone: 'info', title: 'Study With Jess has a breakout', body: '"My focus setup 2026": 48K views, 5.8× their usual.', url: 'https://www.youtube.com/', brand_id: 'b1', created_at: now() - 26 * 3600 },
  { id: 'n6', kind: 'followers', tone: 'win', title: '1K followers', body: '1.1K now.', account_id: 'a1', brand_id: 'b1', created_at: now() - 72 * 3600 },
];
let comps = [comp('c1', 'studywithjess', 'Study With Jess', 412000, 3100), comp('c2', 'focusdaily', 'Focus Daily', 38500, -120)];
const posts = [
  mk('p1', 'a3', 'published', -3, 'New drop: Jordan 4 Bred, sizes 40-45 in stock', { stats: { likes: 48, comments: 9, shares: 4 } }),
  mk('p2', 'a2', 'failed', -1.2, '3 apps that saved my mornings this week'),
  mk('p3', 'a2', 'queued', 1.5, 'Block your phone for one hour. Here is how'),
  mk('p4', 'a1', 'queued', 4, 'The 5-minute plan I make every night'),
  mk('p5', 'a4', 'queued', 7, 'Weekend restock: fresh sourdough'),
  mk('p6', 'a1', 'published', -26, 'Focus mode, explained in 6 slides', { stats: { views: 12400, likes: 830, comments: 41, shares: 22 } }),
  mk('p7', 'a6', 'published', -50, 'Morning routine that works', { stats: { likes: 212, comments: 17, views: 4810 } }),
  mk('p8', 'a1', 'published', -20, 'Same clip, second account', { stats: { views: 0, likes: 0, comments: 0 }, stats_at: Math.floor(Date.now() / 1000) - 3600 }),
  mk('p8', 'a3', 'queued', 30, 'Tomorrow: new colorway'),
  mk('p9', 'a1', 'queued', 52, 'Study timer setup'),
  mk('im1', 'a1', 'published', -8, 'posted from the app #studytok', { images: [], image_keys: [], source: 'import', stats: { views: 2310, likes: 140, comments: 6, shares: 3, cover: '/fake/p6.svg' } }),
  mk('ib1', 'a1', 'inbox', -2, 'POV: you finally lock in for 3 hours #focus #studytok', { settings: { privacy_level: 'PUBLIC_TO_EVERYONE', inbox: true } }),
  // One post to three accounts at the same minute: the week shows it as one card.
  ...['a1', 'a2', 'a6'].map((a, i) => mk(`g${i}`, a, 'queued', 3, 'Focus mode, explained', { folder_id: 'fld2', scheduled_at: Math.floor(H(3) / 60) * 60 })),
  mk('d1', 'a2', 'draft', -20, 'Draft: weekend vibes'),
  // An AI plan waiting for approval: one post to two Bakery accounts... and ARCO's TikTok.
  mk('ai1', 'a1', 'draft', 26, 'Your focus, explained in 7 slides. Which one surprised you?', { source: 'ai', batch_id: 'bat_1', folder_id: 'fld2', group_id: 'grp_ai1', settings: { privacy_level: '' } }),
  mk('ai2', 'a2', 'draft', 26, 'Your focus, explained in 7 slides 🧠 #focus #productivity', { source: 'ai', batch_id: 'bat_1', folder_id: 'fld2', group_id: 'grp_ai1' }),
  mk('ai3', 'a4', 'draft', 75, 'Black Friday starts now: 20% off everything with code BF20.', { source: 'ai', batch_id: 'bat_1', folder_id: 'fld1', group_id: 'grp_ai2' }),
];
const svg = id => { const n = [...id].reduce((s, c) => s + c.charCodeAt(0), 0); const h = [[28, 12], [205, 225], [110, 95], [320, 295], [42, 30], [250, 265]][n % 6];
  return `<svg xmlns='http://www.w3.org/2000/svg' width='400' height='500'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='hsl(${h[0]},60%,78%)'/><stop offset='1' stop-color='hsl(${h[1]},42%,42%)'/></linearGradient></defs><rect width='400' height='500' fill='url(#g)'/></svg>`; };
const media = {}, tickets = {};
const body = q => new Promise(r => { let b = ''; q.on('data', d => b += d); q.on('end', () => { try { r(JSON.parse(b || '{}')); } catch { r({}); } }); });
let adm = [
  { id: 'ws_a1b2c3d4', name: 'ARCO Agency', created_at: now() - 60 * 86400, suspended_at: null, suspended_reason: null, api_key_used_at: now() - 600,
    owner_email: 'owner@arco.test', members: 2, last_seen_at: now() - 3600, accounts: 8, platforms: ['tiktok', 'instagram', 'facebook'], queued: 22, published_7d: 70, failed_7d: 1 },
  { id: 'ws_k3v1n000', name: 'Niche network', created_at: now() - 2 * 86400, suspended_at: null, suspended_reason: null, api_key_used_at: null,
    owner_email: 'kevin@example.test', members: 1, last_seen_at: now() - 7200, accounts: 5, platforms: ['tiktok'], queued: 16, published_7d: 51, failed_7d: 3 },
  { id: 'ws_old00001', name: 'Spam test', created_at: now() - 20 * 86400, suspended_at: now() - 5 * 86400, suspended_reason: 'mass AI posts',
    owner_email: 'spam@example.test', members: 1, last_seen_at: now() - 6 * 86400, accounts: 1, platforms: ['tiktok'], queued: 0, published_7d: 0, failed_7d: 0 },
];
let blocks = [{ kind: 'email', value: 'spam@example.test', note: 'workspace ws_old00001: mass AI posts', created_at: now() - 5 * 86400 }];
const admDetail = w => ({ workspace: { id: w.id, name: w.name, timezone: 'America/New_York', created_at: w.created_at, suspended_at: w.suspended_at,
    suspended_reason: w.suspended_reason, has_api_key: !!w.api_key_used_at, api_key_used_at: w.api_key_used_at },
  members: [{ email: w.owner_email, role: 'owner', last_seen_at: w.last_seen_at, blocked: blocks.some(b => b.value === w.owner_email) }],
  accounts: Array.from({ length: Math.min(w.accounts, 5) }, (_, i) => ({ id: 'a' + i, platform: w.platforms[i % w.platforms.length], open_id: 'open-' + i,
    username: ['gymgrind', 'moneytips', 'studyhacks', 'dogtraining', 'stoicdaily'][i], display_name: '', needs_reconnect: i === 3 ? 1 : 0, connected_at: w.created_at,
    blocked: false, published: 10 + i * 3 })),
  posts: Array.from({ length: 6 }, (_, i) => ({ id: 'p' + i, status: ['queued', 'queued', 'published', 'published', 'failed', 'published'][i],
    scheduled_at: now() + (2 - i) * 7200, updated_at: now(), post_url: i === 2 ? 'https://example.com/p' : null,
    fail_reason: i === 4 ? 'TikTok rejected the post: spam risk' : null, source: i === 1 ? 'ai' : null,
    caption: ['5 habits that changed my mornings', 'the 50/30/20 rule explained', 'how i study 6 hours a day', 'stop your dog pulling in 3 days', 'marcus aurelius on discipline', 'gym split for beginners'][i],
    platform: 'tiktok', username: 'gymgrind' })) });
http.createServer(async (q, r) => {
  const u = new URL(q.url, 'http://x'), p = u.pathname, j = (o, s = 200) => { r.statusCode = s; r.setHeader('Content-Type', 'application/json'); r.end(JSON.stringify(o)); };
  const cookie = q.headers.cookie || '', empty = cookie.includes('empty=1'), quiet = cookie.includes('quiet=1');
  if (p.startsWith('/api/v1/') && cookie.includes('out=1')) return j({ error: 'Sign in first' }, 401);
  // New posts "publish" a few seconds after they are due.
  for (const x of posts) if (x.created && x.status === 'queued' && x.scheduled_at <= now() && Date.now() - x.created > 5000) {
    if (x.fail) { x.status = 'failed'; x.fail_reason = 'Instagram could not process the images: aspect ratio not supported'; }
    else { x.status = 'published'; x.post_url = 'https://example.com/p'; } }
  // Cookie noexp=1: someone who is not a site admin (no Experiments).
  if (p === '/api/v1/me' && cookie.includes('noexp=1')) return j({ ...me, site_admin: false, experiments: false });
  { const m = p.match(/^\/api\/v1\/accounts\/([^/]+)$/);
    if (m && q.method === 'PATCH') { const o = await body(q), x = acc(m[1]);
      if ('inbox_mode' in o) { x.inbox_mode = !!o.inbox_mode; return j({ id: x.id, inbox_mode: x.inbox_mode }); }
      x.brand_id = o.brand_id ?? null; return j({ ok: true }); } }
  if (p === '/api/v1/me') return j(empty ? { ...me, accounts: [], brands: [], workspace: { ...me.workspace, slots: null } }
    : cookie.includes('noslots=1') ? { ...me, workspace: { ...me.workspace, slots: null } }
    : cookie.includes('oldkey=1') ? { ...me, api_key_set: true, api_key_copyable: false, api_key_hint: null, api_key_used_at: now() - 2460 } : me);
  // Site admin (admin.html). Cookie notadmin=1 shows what anyone else sees.
  if (p.startsWith('/api/v1/admin/') && cookie.includes('notadmin=1')) return j({ error: 'Not found' }, 404);
  if (p === '/api/v1/admin/overview') return j({ totals: { workspaces: adm.length, suspended: adm.filter(w => w.suspended_at).length, users: 5, accounts: 14,
    queued: 38, published_7d: 121, failed_7d: 4 }, workspaces: adm });
  if (/^\/api\/v1\/admin\/workspaces\/[\w-]+$/.test(p)) { const w = adm.find(x => x.id === p.split('/').pop()); return w ? j(admDetail(w)) : j({ error: 'Workspace not found' }, 404); }
  if (/^\/api\/v1\/admin\/workspaces\/[\w-]+\/(suspend|unsuspend|delete)$/.test(p)) {
    const [, , , , , id, what] = p.split('/'), w = adm.find(x => x.id === id), o = await body(q);
    if (!w) return j({ error: 'Workspace not found' }, 404);
    if (what === 'delete') { if (o.confirm !== id) return j({ error: 'Send confirm: the workspace id, to delete it' }, 400); adm = adm.filter(x => x !== w); return j({ ok: true }); }
    if (what === 'suspend') { w.suspended_at = now(); w.suspended_reason = o.reason || null;
      if (o.block_emails) blocks.unshift({ kind: 'email', value: w.owner_email, note: 'workspace ' + id, created_at: now() });
      if (o.block_accounts) blocks.unshift({ kind: 'account', value: 'open-' + id, note: 'workspace ' + id, created_at: now() }); }
    else { w.suspended_at = null; w.suspended_reason = null; }
    return j(admDetail(w)); }
  if (p === '/api/v1/admin/blocks' && q.method === 'GET') return j({ blocks });
  if (p === '/api/v1/admin/blocks') { const o = await body(q); if (!o.value) return j({ error: 'value is required' }, 400);
    blocks.unshift({ kind: o.kind, value: o.value, note: o.note || null, created_at: now() }); return j({ blocks }); }
  if (p === '/api/v1/admin/blocks/remove') { const o = await body(q); blocks = blocks.filter(b => !(b.kind === o.kind && b.value === o.value)); return j({ blocks }); }
  if (p.startsWith('/fake/')) { r.setHeader('Content-Type', 'image/svg+xml'); return r.end(svg(p)); }
  if (p === '/api/v1/posts' && q.method === 'GET') return j({ posts: empty ? [] : quiet ? posts.filter(x => x.status === 'published' || x.status === 'failed').slice(0, 3).map((x, i) => i === 1 ? { ...x, username: '' } : x) : posts.filter(x => x.status !== 'draft') });
  if (p === '/api/v1/posts' && q.method === 'POST') { const o = await body(q), id = 'n' + Math.random().toString(16).slice(2, 8);
    const x = { ...mk(id, o.account_id, 'queued', 0, o.caption || ''), scheduled_at: o.scheduled_at || now(), images: (o.image_keys || []).map(k => '/media/' + k),
      image_keys: o.image_keys || [], video_key: o.video_key || null, video: o.video_key ? '/media/' + o.video_key : null, settings: o.settings || {}, folder_id: o.folder_id || null,
      created: Date.now(), fail: acc(o.account_id).platform === 'instagram' };
    posts.push(x); return j(x); }
  if (/^\/api\/v1\/posts\/\w+\/retry$/.test(p)) { const x = posts.find(y => y.id === p.split('/')[4]);
    if (x) Object.assign(x, { status: 'queued', fail: false, created: Date.now(), fail_reason: null }); return j(x || {}); }
  const libStore = () => { const l = lib.reduce((n, i) => n + (i.bytes || 0), 0); return { used: l + 640e6, library: l, limit: 5 * 1024 ** 3 }; };
  if (p === '/api/v1/notifications' && q.method === 'GET') return j({ unread: ntfs.filter(n => n.created_at > seenAt).length, seen_at: seenAt, items: ntfs.map(n => ({ ...n, unread: n.created_at > seenAt })) });
  if (p === '/api/v1/notifications/seen' && q.method === 'POST') { seenAt = now(); return j({ ok: true, seen_at: seenAt }); }
  if (p === '/api/v1/competitors' && q.method === 'GET') return j({ competitors: comps });
  if (p === '/api/v1/competitors' && q.method === 'POST') { const o = await body(q), h = String(o.channel).replace(/^.*@/, '').replace(/\/.*/, '');
    if (comps.some(c => c.handle === h)) return j({ error: `You already follow ${h}` }, 409);
    const c = comp('c' + comps.length, h, h.replace(/[._]/g, ' '), 800 + comps.length * 9000, 0); comps.push(c); return j(c); }
  if (p.startsWith('/api/v1/competitors/') && q.method === 'DELETE') { comps = comps.filter(c => c.id !== p.split('/').pop()); return j({ ok: true }); }
  if (p === '/api/v1/library' && q.method === 'GET') return j({ items: lib, storage: libStore() });
  if (p === '/api/v1/folders' && q.method === 'GET') return j({ folders: folders.map(folderJson).sort((a, b) => b.created_at - a.created_at) });
  if (p === '/api/v1/folders' && q.method === 'POST') { const o = await body(q), f = { id: 'fld' + Math.random().toString(16).slice(2, 7), name: o.name, brand_id: o.brand_id || null, note: o.note || null, created_at: now() };
    folders.push(f); return j(folderJson(f)); }
  if (/^\/api\/v1\/folders\/\w+$/.test(p)) { const f = folders.find(x => x.id === p.split('/')[4]); const o = await body(q);
    if (q.method === 'DELETE') { folders = folders.filter(x => x !== f); for (const i of lib) if (i.folder_id === f.id) i.folder_id = null; return j({ ok: true }); }
    if (o.name !== undefined) f.name = o.name; if (o.note !== undefined) f.note = o.note || null; if (o.tags !== undefined) f.tags = o.tags;
    if (o.brand_id !== undefined) { f.brand_id = o.brand_id; for (const i of lib) if (i.folder_id === f.id) i.brand_id = o.brand_id; }
    if (o.order) o.order.forEach((k, n) => { const i = lib.find(x => x.key === k); if (i) i.position = n; });
    return j(folderJson(f)); }
  if (/^\/api\/v1\/posts\/\w+\/approve$/.test(p)) { const x = posts.find(y => y.id === p.split('/')[4]), o = await body(q);
    if (x.platform === 'tiktok' && !o.privacy_level) return j({ error: 'Choose who can view this post' }, 400);
    Object.assign(x, { status: 'queued', settings: { ...x.settings, privacy_level: o.privacy_level } }); return j(x); }
  if (p === '/api/v1/api-key' && q.method === 'POST') { const k = 'apk_' + 'd3m0'.repeat(15) + 'a1b2'; Object.assign(me, { api_key_set: true, api_key_hint: 'a1b2', api_key_copyable: true, api_key_at: now(), api_key_name: me.api_key_name || 'Main key', _key: k }); return j({ api_key: k }); }
  if (p === '/api/v1/api-key' && q.method === 'GET') return j({ api_key: me._key });
  if (p === '/api/v1/api-key' && q.method === 'PATCH') { me.api_key_name = (await body(q)).name; return j({ name: me.api_key_name }); }
  if (p === '/api/v1/api-key' && q.method === 'DELETE') { Object.assign(me, { api_key_set: false, api_key_hint: null, api_key_copyable: false, api_key_at: null, api_key_name: null }); return j({ ok: true }); }
  if (p === '/api/v1/workspace' && q.method === 'PATCH') { const o = await body(q); if (o.ai_review !== undefined) me.ai_review = o.ai_review; return j({ ok: true }); }
  if (p === '/api/v1/library' && q.method === 'POST') { const o = await body(q);
    const f = folders.find(x => x.id === o.folder_id);
    for (const k of o.keys) lib.unshift({ key: k, url: '/media/' + k, brand_id: f ? f.brand_id : o.brand_id || null, name: (o.names || {})[k] || null, bytes: 1, created_at: now(),
      folder_id: f ? f.id : null, position: f ? lib.filter(i => i.folder_id === f.id).length : null });
    return j({ items: lib, storage: libStore() }); }
  if (p === '/api/v1/library' && q.method === 'PATCH') { const o = await body(q), f = folders.find(x => x.id === o.folder_id);
    for (const i of lib) if (o.keys.includes(i.key)) { if (f) Object.assign(i, { folder_id: f.id, brand_id: f.brand_id, position: 99 }); else Object.assign(i, { brand_id: o.brand_id, folder_id: null }); }
    return j({ ok: true }); }
  if (p === '/api/v1/library/remove') { const o = await body(q); lib = lib.filter(i => !o.keys.includes(i.key)); return j({ ok: true }); }
  if (p === '/api/v1/drafts') return j({ drafts: empty ? [] : posts.filter(x => x.status === 'draft') });
  if (p === '/api/v1/ai/usage') return j({ limit: 50, remaining: 47 });
  if (p === '/api/v1/members') return j({ members: [{ user_id: 'u1', email: 'thinh@arco.app', role: 'owner', brand_ids: null }, { user_id: 'u2', email: 'freelancer@studio.co', role: 'member', brand_ids: ['b2'] }], invites: [] });
  // Experiments: a canned comparison by batch (or account), with one group open-able.
  if (p === '/api/v1/experiments') { const by = u.searchParams.get('by') || 'batch';
    const ex = (id, h, c, v, l) => ({ post_id: id, handle: h, platform: 'tiktok', at: now() - 86400 * 3, url: null, caption: c, views: v, likes: l, shares: 0, index: v / 720 });
    const g = (group, posts, mv, lr, sr, idx, z, examples) => ({ group, posts, small: posts < 5, median_views: mv, avg_views: mv, views: mv * posts, likes: 0, comments: 0, shares: 0, saves: 0,
      like_rate: lr, comment_rate: 0, share_rate: sr, save_rate: null, index: idx, zero_view_posts: z, examples });
    const groups = by === 'account'
      ? [g('@arco.app (tiktok)', 12, 731, 1.4, 0.05, 1, 0, [ex('p4', '@arco.app', 'snooze 4 alarms', 733, 30)]), g('@arco.focus (instagram)', 9, 116, 0.6, 0, 1, 0, [])]
      : [g('series 6', 1, 594, 2.86, 0, 0.83, 0, [ex('p4', '@arco.app', 'if you study for 3 hours but only 40 minutes is real studying', 594, 17)]),
         g('series 1', 10, 750, 1.54, 0.03, 1.03, 0, [ex('p4', '@arco.app', 'if you snooze 4 alarms every morning', 733, 30), ex('p9', '@arco.app', 'you don\'t need 3 productivity apps', 155, 0)]),
         g('series 2', 5, 669, 1.01, 0.03, 0.92, 0, [ex('p8', '@arco.app', 'heavy sleepers: 5 stacked alarms', 665, 1)]),
         g('(untagged)', 4, 120, 0.4, 0, 0.5, 2, [])];
    return j({ by, age: u.searchParams.get('age') || 'latest', days: 90, posts: groups.reduce((n, x) => n + x.posts, 0), groups,
      group_keys: ['account', 'platform', 'brand', 'folder', 'batch', 'hook', 'version'], tags: { batch: ['series 1', 'series 2', 'series 6'], hook: ['feature', 'problem'], version: ['refined'] },
      note: 'Latest numbers: older posts have had longer to grow. Use age 24h, 3d or 7d for a fair comparison.' }); }
  if (p === '/api/v1/stats') { const d0 = Number(u.searchParams.get('days') ?? 30), d = d0 || 120, k = d0 ? d / 30 : 6, plat = u.searchParams.get('platform') || 'all';
    const br = u.searchParams.get('brand') || 'all', inB = a => br === 'all' || (br === 'none' ? !a.brand_id : a.brand_id === br);
    const accs = me.accounts.filter(a => (plat === 'all' || a.platform === plat) && inB(a));
    const own = u.searchParams.get('source') === 'publisher';
    const top = posts.filter(x => x.stats && (plat === 'all' || x.platform === plat) && inB(acc(x.account_id)) && !(own && x.source === 'import'));
    const series = [...Array(d)].map((_, i) => { const day = new Date((now() - (d - 1 - i) * 86400) * 1000).toISOString().slice(0, 10);
      return { day, posts: i % 3 ? 0 : 1, views: i % 3 ? 0 : 800 + (i * 137) % 900, engagement: i % 3 ? 0 : 40 + (i * 53) % 120, followers: 1700 + Math.round(i * 140 / d) + (i % 5) }; });
    return j({ days: d0, span: d, platform: plat, source: own ? 'publisher' : 'all', has_imports: true, published: Math.round(top.length * k), tracked: top.length, updated_at: now() - 5400,
      totals: plat === 'facebook' ? {} : { views: Math.round(17210 * k), likes: Math.round(1090 * k), comments: 67, shares: 26 }, previous: d0 === 0 ? null : { published: d0 === 7 ? 2 : Math.round(top.length * k * 0.8), totals: { views: 12400, likes: 1210, comments: 50, shares: 26 } }, followers: { total: 1842, change: 37 }, series,
      by_platform: ['tiktok', 'instagram', 'facebook'].filter(pl => plat === 'all' || pl === plat).map((pl, i) => ({ platform: pl, posts: 3 - i, views: pl === 'facebook' ? null : 9000 - i * 3000, likes: pl === 'facebook' ? null : 700 - i * 200, comments: null, shares: null, followers: [412, 650, 780][i] })),
      platforms: ['tiktok', 'instagram', 'facebook'],
      accounts: accs.map(a => ({ id: a.id, username: a.username, platform: a.platform, avatar_url: '', followers: 300 + a.id.charCodeAt(1) * 7, change: a.id === 'a2' ? 12 : 0, published: Math.round(3 * k), views: Math.round(4000 * k), limited: a.id === 'a5',
        warmup: [{ stage: 'new', days: 1, posts: 1, views: [], median: null, next: 'Post once a day this first week. Scroll your niche for a few minutes before and after each post.' },
          { stage: 'warming', days: 6, posts: 6, views: [0, 12, 30, 25, 80, 140], median: 30, next: 'Views are climbing. Keep posting daily.' },
          { stage: 'ready', days: 21, posts: 18, views: [180, 240, 210, 400, 320, 260, 510, 300, 280, 350], median: 320, next: 'Warmed up. Post your best formats and test new hooks.' },
          { stage: 'stuck', days: 14, posts: 12, views: [3, 0, 10, 0, 4, 0, 12, 2, 0, 5], median: 2, next: 'Last 5 posts are under 50 views. Check the account region and post fresh clips, not reposts.' }][a.id.charCodeAt(1) % 4] })),
      top, posts: [...top, ...[...Array(14)].map((_, i) => ({ ...top[i % top.length], id: `m${i}`, scheduled_at: now() - (i + 1) * 86400 * 1.7 - (i * 5 % 14) * 3600,
        tags: i % 3 === 2 ? {} : { batch: `series ${7 - (i >> 2)}`, hook: ['problem', 'feature', 'pov'][i % 3], ...(i % 4 ? {} : { version: 'refined' }) },
        stats: { views: 300 + (i * 977) % 4000, likes: 10 + (i * 131) % 300, comments: (i * 7) % 30, shares: (i * 3) % 12 } }))].filter(Boolean), tiktok_pending: false, tiktok_reconnect: true, facebook_limited: true }); }
  if (p.endsWith('/creator-info')) return j({ creator_username: 'arco.app', creator_nickname: 'ARCO', creator_avatar_url: '', comment_disabled: false, privacy_level_options: ['PUBLIC_TO_EVERYONE', 'MUTUAL_FOLLOW_FRIENDS', 'SELF_ONLY'] });
  // Videos: a ticket, then a PUT to the "Worker" (here, the same server).
  if (p === '/api/v1/media/video' && q.method === 'POST') { const o = await body(q);
    const key = 'ws1/' + Math.random().toString(16).slice(2) + (o.content_type === 'video/quicktime' ? '.mov' : '.mp4');
    tickets[key] = o; return j({ key, upload_url: `http://localhost:${PORT}/upload/${encodeURIComponent(key)}`, expires_at: now() + 3600 }); }
  if (p.startsWith('/upload/') && q.method === 'PUT') { const key = decodeURIComponent(p.slice(8)), o = tickets[key]; const ch = [];
    q.on('data', d => ch.push(d)); return q.on('end', () => { if (!o) return j({ error: 'This upload link is not valid' }, 403);
      media[key] = Buffer.concat(ch); delete tickets[key];
      lib.unshift({ key, url: '/media/' + key, brand_id: o.brand_id || null, name: o.name || null, bytes: o.bytes, content_type: o.content_type,
        duration_ms: o.duration_ms || null, width: o.width || null, height: o.height || null, created_at: now() });
      j({ key, url: '/media/' + key }); }); }
  if (p === '/api/v1/media' && q.method === 'POST') { const ch = []; q.on('data', d => ch.push(d)); return q.on('end', () => { const key = 'ws1/' + Math.random().toString(16).slice(2) + '.jpg'; media[key] = Buffer.concat(ch); j({ key, url: '/media/' + key }); }); }
  if (p === '/api/v1/media/copy') { const o = await body(q);
    return j({ media: (o.keys || []).map(k => { const key = 'ws1/' + Math.random().toString(16).slice(2) + '.jpg', fake = lib.find(i => i.key === k && i.url.startsWith('/fake/'));
      if (fake) return { key, url: fake.url }; media[key] = media[k]; return { key, url: '/media/' + key }; }) }); }
  if (p.startsWith('/media/') && media[p.slice(7)]) { r.setHeader('Content-Type', /\.mp4$/.test(p) ? 'video/mp4' : /\.mov$/.test(p) ? 'video/quicktime' : 'image/jpeg'); return r.end(media[p.slice(7)]); }
  if (p.startsWith('/api/')) { await body(q); return j({ ok: true }); }
  const f = path.join(root, p === '/' ? 'index.html' : p);
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.statusCode = 404; return r.end('not found'); }
  const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.svg': 'image/svg+xml' };
  r.setHeader('Content-Type', (types[path.extname(f)] || 'application/octet-stream') + '; charset=utf-8');
  fs.createReadStream(f).pipe(r);
}).listen(PORT, '127.0.0.1', () => console.log(`mock on http://localhost:${PORT}/app.html`));
