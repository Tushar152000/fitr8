-- The Home hydration card's glass size, kept on the account (was a per-phone setting that reset).
ALTER TABLE "profiles" ADD COLUMN "glassMl" INTEGER NOT NULL DEFAULT 250;
