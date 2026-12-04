-- Where the first read-back through a TikTok account's list got to.
ALTER TABLE accounts ADD COLUMN import_cursor TEXT;
