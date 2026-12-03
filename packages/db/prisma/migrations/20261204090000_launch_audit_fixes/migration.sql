-- Launch audit (2026-12-04): race-proof daily AI limits, idempotent workout and label saves,
-- meal list indexes.

-- Daily AI allowances that survive deleted chats and timezone changes (one row per user and kind).
CREATE TABLE "usage_windows" (
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "resetsAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "usage_windows_pkey" PRIMARY KEY ("userId","kind")
);

ALTER TABLE "usage_windows" ADD CONSTRAINT "usage_windows_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- A photo scan held for a meal's analysis (given back at most once).
ALTER TABLE "meal_logs" ADD COLUMN "scanHeld" BOOLEAN NOT NULL DEFAULT false;

-- The meal a label scan's first "Save and add" logged (a repeat save returns it).
ALTER TABLE "label_scans" ADD COLUMN "mealLogId" TEXT;

-- GET /meals (newest first) and recent-meal suggestions.
CREATE INDEX "meal_logs_userId_createdAt_idx" ON "meal_logs"("userId", "createdAt");

-- Streaks, history and day totals read only confirmed meals. Partial, so Prisma's schema ignores it.
CREATE INDEX "meal_logs_userId_date_confirmed_idx" ON "meal_logs"("userId", "date") WHERE "status" = 'CONFIRMED';

-- Double-submitted workout sets made duplicate rows. Keep the newest row per exercise, plan and day
-- (it holds the sets the user saw last), then make the key unique.
DELETE FROM "workout_logs" w
USING "workout_logs" newer
WHERE w."userId" = newer."userId"
  AND w."planId" = newer."planId"
  AND w."date" = newer."date"
  AND w."exerciseSlug" = newer."exerciseSlug"
  AND (w."createdAt", w."id") < (newer."createdAt", newer."id");

CREATE UNIQUE INDEX "workout_logs_userId_planId_date_exerciseSlug_key" ON "workout_logs"("userId", "planId", "date", "exerciseSlug");
