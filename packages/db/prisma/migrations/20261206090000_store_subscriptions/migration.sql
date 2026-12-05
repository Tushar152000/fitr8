-- In-app Premium straight from the App Store and Google Play (2026-12-06): one row per store
-- subscription, plus the per-user token put on every purchase. New tables only.
-- CreateTable
CREATE TABLE "store_subscriptions" (
    "id" TEXT NOT NULL,
    "store" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "userId" TEXT,
    "productId" TEXT NOT NULL,
    "period" TEXT,
    "status" TEXT NOT NULL,
    "accessUntil" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "willRenew" BOOLEAN NOT NULL DEFAULT false,
    "trial" BOOLEAN NOT NULL DEFAULT false,
    "nextPeriod" TEXT,
    "environment" TEXT NOT NULL,
    "accountToken" TEXT,
    "linkedExternalId" TEXT,
    "revokedOrderId" TEXT,
    "acknowledged" BOOLEAN NOT NULL DEFAULT true,
    "storeUpdatedAt" TIMESTAMP(3) NOT NULL,
    "checkedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "store_subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "store_account_tokens" (
    "userId" TEXT NOT NULL,
    "token" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "store_account_tokens_pkey" PRIMARY KEY ("userId")
);

-- CreateIndex
CREATE INDEX "store_subscriptions_userId_idx" ON "store_subscriptions"("userId");

-- CreateIndex
CREATE INDEX "store_subscriptions_status_accessUntil_idx" ON "store_subscriptions"("status", "accessUntil");

-- CreateIndex
CREATE UNIQUE INDEX "store_subscriptions_store_externalId_key" ON "store_subscriptions"("store", "externalId");

-- CreateIndex
CREATE UNIQUE INDEX "store_account_tokens_token_key" ON "store_account_tokens"("token");

-- AddForeignKey
ALTER TABLE "store_subscriptions" ADD CONSTRAINT "store_subscriptions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_account_tokens" ADD CONSTRAINT "store_account_tokens_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
