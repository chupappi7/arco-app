-- Posts made outside Publisher, read in from each TikTok account's own list.
ALTER TABLE accounts ADD COLUMN imported_at INTEGER;
CREATE INDEX IF NOT EXISTS posts_account ON posts(account_id, public_post_id);
