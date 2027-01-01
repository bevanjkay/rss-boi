-- Where a post is discussed, from the feed's <comments> element.
ALTER TABLE "entries" ADD COLUMN "comments_url" TEXT;

-- When a Hacker News story left the page its feed follows. Entries of other
-- feeds are never delisted.
ALTER TABLE "entries" ADD COLUMN "delisted_at" TIMESTAMP(3);
