-- 30-day account deletion: sign-in blocked until this time, then the account is erased.
ALTER TABLE "users" ADD COLUMN "deleteAfter" TIMESTAMP(3);

CREATE INDEX "users_deleteAfter_idx" ON "users"("deleteAfter");
