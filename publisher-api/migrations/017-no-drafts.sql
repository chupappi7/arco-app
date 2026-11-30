-- Drafts left the app, so posts an AI schedules go straight onto the calendar.
-- New workspaces get ai_review 0 from schema.sql; this turns it off for existing ones.
-- Run once, after 016:
--   npx wrangler d1 execute arco-publisher --remote --file=migrations/017-no-drafts.sql
UPDATE workspaces SET ai_review = 0;
