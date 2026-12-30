CREATE TABLE "project_transfers" (
    "id" TEXT NOT NULL,
    "toUserId" TEXT NOT NULL,
    "fromName" TEXT NOT NULL,
    "projectName" TEXT NOT NULL,
    "projectNumber" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "file" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "respondedAt" TIMESTAMP(3),
    CONSTRAINT "project_transfers_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "project_transfers_toUserId_status_idx" ON "project_transfers"("toUserId", "status");
