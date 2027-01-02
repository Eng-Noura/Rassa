-- Receipts, instant activation awaiting review, and the grace period after a rejected payment.
ALTER TABLE "payment_requests" ADD COLUMN "method" TEXT, ADD COLUMN "receiptUrl" TEXT, ADD COLUMN "activatedAt" TIMESTAMP(3), ADD COLUMN "rejectReason" TEXT;
ALTER TABLE "users" ADD COLUMN "graceUntil" TIMESTAMP(3), ADD COLUMN "graceRuns" INTEGER NOT NULL DEFAULT 0, ADD COLUMN "billingNotice" TEXT;
