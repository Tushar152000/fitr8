-- Premium per source (2026-12-05): website and store purchases each keep their own row.
ALTER TABLE "entitlements" ADD COLUMN "source" TEXT;

UPDATE "entitlements"
SET "source" = CASE
  WHEN "store" = 'RAZORPAY' THEN 'WEB'
  WHEN "store" = 'TEST' THEN 'TEST'
  ELSE 'STORE'
END;

ALTER TABLE "entitlements" ALTER COLUMN "source" SET NOT NULL;

ALTER TABLE "entitlements" DROP CONSTRAINT "entitlements_pkey";
ALTER TABLE "entitlements" ADD CONSTRAINT "entitlements_pkey" PRIMARY KEY ("userId", "source");
