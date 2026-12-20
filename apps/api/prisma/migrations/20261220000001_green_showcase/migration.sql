BEGIN;
ALTER TYPE "PointReason" ADD VALUE 'DIGITAL_REWARD';

CREATE TABLE "ProjectShowcase" (
  "userId" TEXT PRIMARY KEY REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "version" INTEGER NOT NULL DEFAULT 1,
  "images" JSONB NOT NULL,
  "videos" JSONB NOT NULL
);

-- Only the API's table owner may access drafts. Direct client roles
-- exposed by a hosted data API must never read another account's links.
ALTER TABLE "ProjectShowcase" ENABLE ROW LEVEL SECURITY;
COMMIT;
