-- Tags on library folders (batch, version, hook, format...) and each post's
-- numbers at fixed ages, for the Experiments page. Run once, after 014:
--   npx wrangler d1 execute arco-publisher --remote --file=migrations/015-experiments.sql
ALTER TABLE library_folders ADD COLUMN tags TEXT;
CREATE TABLE IF NOT EXISTS post_snapshots (
  post_id TEXT NOT NULL,
  age TEXT NOT NULL,
  at INTEGER NOT NULL,
  stats TEXT NOT NULL,
  PRIMARY KEY (post_id, age)
);
