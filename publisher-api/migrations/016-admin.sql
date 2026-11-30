-- Site admin: suspend a workspace, block emails and accounts. Run once, after 015:
--   npx wrangler d1 execute arco-publisher --remote --file=migrations/016-admin.sql
ALTER TABLE workspaces ADD COLUMN suspended_at INTEGER;
ALTER TABLE workspaces ADD COLUMN suspended_reason TEXT;
CREATE TABLE IF NOT EXISTS blocks (
  kind TEXT NOT NULL,
  value TEXT NOT NULL,
  note TEXT,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (kind, value)
);
