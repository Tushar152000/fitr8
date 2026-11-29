-- AlterTable
ALTER TABLE "coach_messages" ADD COLUMN     "cards" JSONB,
ADD COLUMN     "feedback" TEXT,
ADD COLUMN     "suggestions" TEXT[] DEFAULT ARRAY[]::TEXT[];
