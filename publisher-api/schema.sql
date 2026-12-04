CREATE TABLE IF NOT EXISTS workspaces (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL DEFAULT 'My workspace',
  timezone TEXT,                           -- IANA zone; NULL means the viewer's own
  slots TEXT,                              -- default posting times, JSON {days, times}
  created_at INTEGER NOT NULL,
  api_key_hash TEXT,
  api_key_hint TEXT,
  api_key_enc TEXT,
  api_key_name TEXT,
  api_key_at INTEGER,
  api_key_used_at INTEGER,
  ai_review INTEGER NOT NULL DEFAULT 0,     -- 1: posts an AI agent makes wait as drafts for approval (off: Drafts is not in the app)
  suspended_at INTEGER,                    -- set by the site admin: nobody can use it and nothing posts
  suspended_reason TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS workspaces_api_key ON workspaces(api_key_hash);

CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  open_id TEXT NOT NULL UNIQUE,         -- TikTok open_id, or ig:<id> / fb:<page id>
  platform TEXT NOT NULL DEFAULT 'tiktok', -- tiktok | instagram | facebook
  meta_user_id TEXT,                       -- the Facebook user who connected it
  can_sign_in INTEGER NOT NULL DEFAULT 0,  -- 1 if signing in with it opens its workspace
  brand_id TEXT,                           -- the brand it is grouped under, or NULL
  username TEXT NOT NULL DEFAULT '',
  display_name TEXT NOT NULL DEFAULT '',
  avatar_url TEXT NOT NULL DEFAULT '',
  refresh_token_enc TEXT NOT NULL,
  access_token_enc TEXT,
  access_expires_at INTEGER,
  needs_reconnect INTEGER NOT NULL DEFAULT 0,
  connected_at INTEGER NOT NULL,
  token_updated_at INTEGER NOT NULL,
  followers INTEGER,                       -- last follower count read from the platform
  stats_at INTEGER,                        -- when it was read
  insights_denied_at INTEGER,              -- the account's token cannot read insights (views, reach)
  inbox_mode INTEGER NOT NULL DEFAULT 0,   -- TikTok: 1 sends new posts to the app as drafts the person posts
  imported_at INTEGER,                     -- TikTok: when posts made outside Publisher were last read in
  import_cursor TEXT                       -- TikTok: where the first read-back through the list got to, until done
);
CREATE INDEX IF NOT EXISTS accounts_ws ON accounts(workspace_id);
CREATE INDEX IF NOT EXISTS accounts_meta_user ON accounts(meta_user_id);

-- Brands group a workspace's accounts the way Business Suite groups a Page
-- with its Instagram: "Client Bakery" = its TikTok, Instagram and Page.
CREATE TABLE IF NOT EXISTS brands (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  name TEXT NOT NULL,
  slots TEXT,                              -- posting times, JSON {days, times}; NULL = workspace default
  voice TEXT,                              -- brand voice for AI writing: how it sounds, example posts
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS brands_ws ON brands(workspace_id);

-- People. They sign in with email; TikTok, Instagram and Facebook are only
-- connections a workspace owns, never a way in.
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER
);

-- Who belongs to which workspace, as what. A member (not admin or owner) may
-- be limited to some brands: brand_ids is a JSON list, NULL meaning all.
CREATE TABLE IF NOT EXISTS memberships (
  workspace_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL,                      -- owner | admin | member
  brand_ids TEXT,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, user_id)
);
CREATE INDEX IF NOT EXISTS memberships_user ON memberships(user_id);

CREATE TABLE IF NOT EXISTS invites (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  email TEXT NOT NULL,
  role TEXT NOT NULL,
  brand_ids TEXT,
  token_hash TEXT NOT NULL UNIQUE,
  invited_by TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS invites_ws ON invites(workspace_id);

-- One-time sign-in codes, stored only as a keyed hash.
CREATE TABLE IF NOT EXISTS login_codes (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS login_codes_email ON login_codes(email, created_at);

CREATE TABLE IF NOT EXISTS sessions (
  id_hash TEXT PRIMARY KEY,
  workspace_id TEXT,
  user_id TEXT,                            -- NULL only for sessions from before email sign-in
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS media (
  key TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  content_type TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  post_id TEXT,
  delete_after INTEGER,
  in_library INTEGER NOT NULL DEFAULT 0,   -- 1: kept in the library until removed
  brand_id TEXT,                           -- library only: the brand it is filed under, or NULL (shared)
  name TEXT,                               -- library only: the file name it was uploaded as
  duration_ms INTEGER,                     -- video only, as the browser read it
  width INTEGER,
  height INTEGER,
  folder_id TEXT,                          -- library only: the folder (one folder = one post)
  position INTEGER                         -- library only: order inside the folder, cover first
);
CREATE INDEX IF NOT EXISTS media_ws ON media(workspace_id);
CREATE INDEX IF NOT EXISTS media_library ON media(workspace_id, in_library);
CREATE INDEX IF NOT EXISTS media_folder ON media(folder_id);

-- Library folders: one folder holds one post's photos (in order) or video,
-- with a note for whoever writes the caption, person or AI agent.
CREATE TABLE IF NOT EXISTS library_folders (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  brand_id TEXT,
  name TEXT NOT NULL,
  note TEXT,
  tags TEXT,                               -- JSON: {batch, version, hook, format, topic, ...} for comparing posts
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS library_folders_ws ON library_folders(workspace_id);
CREATE INDEX IF NOT EXISTS media_delete ON media(delete_after);

CREATE TABLE IF NOT EXISTS posts (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  status TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  caption TEXT NOT NULL DEFAULT '',
  image_keys TEXT NOT NULL,               -- JSON list; [] for a video post
  video_key TEXT,                          -- a video post: the library video it points at
  cover_index INTEGER NOT NULL DEFAULT 0,
  settings TEXT NOT NULL,
  scheduled_at INTEGER NOT NULL,
  next_attempt_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  publish_id TEXT,
  public_post_id TEXT,
  post_url TEXT,
  group_id TEXT,                           -- posts made together (one composer submit)
  created_by TEXT,                         -- user who made it (told if it fails)
  folder_id TEXT,                          -- the library folder it was made from
  batch_id TEXT,                           -- the AI scheduling run that made it (undone as one)
  source TEXT,                             -- 'ai' when an agent made it through MCP; 'import' when posted outside Publisher
  notified INTEGER NOT NULL DEFAULT 0,     -- 1 once a failure has been emailed
  fail_reason TEXT,
  stats TEXT,                              -- JSON: likes, comments, shares, views, reach, saves
  stats_at INTEGER,                        -- when they were read
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS posts_due ON posts(status, next_attempt_at);
CREATE INDEX IF NOT EXISTS posts_folder ON posts(folder_id);
CREATE INDEX IF NOT EXISTS posts_batch ON posts(batch_id);
CREATE INDEX IF NOT EXISTS posts_stats ON posts(status, stats_at);

-- A post's numbers at fixed ages (1h, 24h, 3d, 7d), so posts can be compared
-- at the same age instead of by whatever their latest total is.
CREATE TABLE IF NOT EXISTS post_snapshots (
  post_id TEXT NOT NULL,
  age TEXT NOT NULL,
  at INTEGER NOT NULL,
  stats TEXT NOT NULL,
  PRIMARY KEY (post_id, age)
);

-- One follower count per account per UTC day, for "new followers".
CREATE TABLE IF NOT EXISTS follower_history (
  account_id TEXT NOT NULL,
  day TEXT NOT NULL,
  followers INTEGER NOT NULL,
  PRIMARY KEY (account_id, day)
);
CREATE INDEX IF NOT EXISTS posts_ws ON posts(workspace_id, scheduled_at);
CREATE INDEX IF NOT EXISTS posts_video ON posts(video_key);
CREATE INDEX IF NOT EXISTS posts_account ON posts(account_id, public_post_id);
-- The cleanup looks a video up by key and status; see migrations/018.
CREATE INDEX IF NOT EXISTS posts_video_status ON posts(video_key, workspace_id, status);
CREATE INDEX IF NOT EXISTS posts_drafts ON posts(workspace_id, status, updated_at);

-- AI generations per workspace per UTC day, for the free quota.
CREATE TABLE IF NOT EXISTS ai_usage (
  workspace_id TEXT NOT NULL,
  day TEXT NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, day)
);
CREATE TABLE IF NOT EXISTS competitors (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  brand_id TEXT,
  platform TEXT NOT NULL DEFAULT 'youtube',
  channel_id TEXT NOT NULL,
  handle TEXT,
  title TEXT,
  avatar_url TEXT,
  subscribers INTEGER,
  views INTEGER,
  videos INTEGER,
  recent TEXT,
  stats_at INTEGER,
  created_at INTEGER NOT NULL,
  UNIQUE (workspace_id, platform, channel_id)
);
CREATE TABLE IF NOT EXISTS competitor_days (
  competitor_id TEXT NOT NULL,
  day TEXT NOT NULL,
  subscribers INTEGER,
  views INTEGER,
  PRIMARY KEY (competitor_id, day)
);
CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  brand_id TEXT,
  key TEXT NOT NULL,
  kind TEXT NOT NULL,
  tone TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT,
  post_id TEXT,
  account_id TEXT,
  url TEXT,
  created_at INTEGER NOT NULL,
  UNIQUE (workspace_id, key)
);
CREATE INDEX IF NOT EXISTS notifications_ws ON notifications(workspace_id, created_at);
CREATE TABLE IF NOT EXISTS notification_seen (
  workspace_id TEXT NOT NULL,
  who TEXT NOT NULL,
  seen_at INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, who)
);

-- Emails that may not sign in and accounts (TikTok open_id, ig:/fb:/th:/yt: ids)
-- that may not be connected, set by the site admin.
CREATE TABLE IF NOT EXISTS blocks (
  kind TEXT NOT NULL,                      -- email | account
  value TEXT NOT NULL,
  note TEXT,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (kind, value)
);
