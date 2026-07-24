CREATE TYPE "WebPushDeliveryState" AS ENUM ('PENDING', 'DELIVERED', 'FAILED');

CREATE TABLE "WebPushSubscription" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "expirationTime" BIGINT,
    "userAgent" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "WebPushSubscription_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "WebPushDelivery" (
    "id" TEXT NOT NULL,
    "announcementId" TEXT NOT NULL,
    "subscriptionId" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "state" "WebPushDeliveryState" NOT NULL DEFAULT 'PENDING',
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "availableAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lockedAt" TIMESTAMP(3),
    "lockToken" TEXT,
    "leaseExpiresAt" TIMESTAMP(3),
    "deliveredAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "WebPushDelivery_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "WebPushSubscription_endpoint_key" ON "WebPushSubscription"("endpoint");
CREATE INDEX "WebPushSubscription_userId_enabled_idx" ON "WebPushSubscription"("userId", "enabled");
CREATE UNIQUE INDEX "WebPushDelivery_announcementId_subscriptionId_key" ON "WebPushDelivery"("announcementId", "subscriptionId");
CREATE INDEX "WebPushDelivery_state_availableAt_idx" ON "WebPushDelivery"("state", "availableAt");
CREATE INDEX "WebPushDelivery_state_leaseExpiresAt_idx" ON "WebPushDelivery"("state", "leaseExpiresAt");

ALTER TABLE "WebPushSubscription"
ADD CONSTRAINT "WebPushSubscription_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "UserAccount"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "WebPushDelivery"
ADD CONSTRAINT "WebPushDelivery_subscriptionId_fkey"
FOREIGN KEY ("subscriptionId") REFERENCES "WebPushSubscription"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;
