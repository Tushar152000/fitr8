-- CreateEnum
CREATE TYPE "SupportQuestionStatus" AS ENUM ('OPEN', 'ANSWERED', 'IGNORED');

-- CreateTable
CREATE TABLE "support_questions" (
    "id" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 1,
    "status" "SupportQuestionStatus" NOT NULL DEFAULT 'OPEN',
    "firstAskedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastAskedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "support_questions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "support_questions_key_key" ON "support_questions"("key");

-- CreateIndex
CREATE INDEX "support_questions_status_lastAskedAt_idx" ON "support_questions"("status", "lastAskedAt");
