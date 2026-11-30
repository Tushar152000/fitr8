-- CreateTable
CREATE TABLE "photo_purges" (
    "userId" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" VARCHAR(500),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "photo_purges_pkey" PRIMARY KEY ("userId")
);

-- CreateIndex
CREATE INDEX "photo_purges_createdAt_idx" ON "photo_purges"("createdAt");
