-- The media cleanup's "was this video published?" check chose posts_drafts
-- (workspace_id, status) and read every published post in the workspace for
-- each library video: about 25k rows a run, every minute, which took the
-- account past D1's 5M rows_read daily cap (Dec 2026). With video_key first
-- and status in the index, both checks look up the one video directly.
-- Run once, after 017:
--   npx wrangler d1 execute arco-publisher --remote --file=migrations/018-posts-video-status.sql
CREATE INDEX IF NOT EXISTS posts_video_status ON posts(video_key, workspace_id, status);
