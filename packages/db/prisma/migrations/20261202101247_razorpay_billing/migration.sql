-- CreateTable
CREATE TABLE "razorpay_plans" (
    "id" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "razorpay_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "razorpay_subscriptions" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "status" TEXT NOT NULL,
    "trialEndsAt" TIMESTAMP(3),
    "currentStart" TIMESTAMP(3),
    "currentEnd" TIMESTAMP(3),
    "chargeAt" TIMESTAMP(3),
    "endedAt" TIMESTAMP(3),
    "cancelAtPeriodEnd" BOOLEAN NOT NULL DEFAULT false,
    "paidCount" INTEGER NOT NULL DEFAULT 0,
    "syncedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "razorpay_subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "razorpay_payments" (
    "id" TEXT NOT NULL,
    "subscriptionId" TEXT,
    "userId" TEXT,
    "invoiceId" TEXT,
    "amountPaise" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "status" TEXT NOT NULL,
    "method" TEXT,
    "paidAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "razorpay_payments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "razorpay_plans_period_amountPaise_key" ON "razorpay_plans"("period", "amountPaise");

-- CreateIndex
CREATE INDEX "razorpay_subscriptions_userId_idx" ON "razorpay_subscriptions"("userId");

-- CreateIndex
CREATE INDEX "razorpay_subscriptions_status_currentEnd_idx" ON "razorpay_subscriptions"("status", "currentEnd");

-- CreateIndex
CREATE INDEX "razorpay_payments_userId_idx" ON "razorpay_payments"("userId");

-- CreateIndex
CREATE INDEX "razorpay_payments_subscriptionId_idx" ON "razorpay_payments"("subscriptionId");

-- AddForeignKey
ALTER TABLE "razorpay_subscriptions" ADD CONSTRAINT "razorpay_subscriptions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "razorpay_payments" ADD CONSTRAINT "razorpay_payments_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "razorpay_subscriptions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
