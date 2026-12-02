-- TikTok inbox mode: an account can send its posts to the TikTok app as
-- drafts the person posts by hand (for new accounts still warming up).
-- Run once, after 018, before deploying the Worker that reads it:
--   npx wrangler d1 execute arco-publisher --remote --file=migrations/019-inbox-mode.sql
ALTER TABLE accounts ADD COLUMN inbox_mode INTEGER NOT NULL DEFAULT 0;
