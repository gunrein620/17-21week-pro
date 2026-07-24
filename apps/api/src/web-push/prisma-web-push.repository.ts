import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { Prisma, PrismaClient } from "@prisma/client";
import type {
  AnnouncementPushPayload,
  AnnouncementPushTarget,
  WebPushSubscriptionInput
} from "@roomlog/types";
import type {
  ClaimedWebPushDelivery,
  WebPushRepository
} from "./web-push.repository";
import { WebPushSubscriptionOwnershipError } from "./web-push.repository";

export class PrismaWebPushRepository implements WebPushRepository {
  private readonly prisma: PrismaClient;

  constructor(databaseUrl: string) {
    this.prisma = new PrismaClient({
      adapter: new PrismaPg({ connectionString: databaseUrl })
    });
  }

  async upsertSubscription(userId: string, input: WebPushSubscriptionInput): Promise<void> {
    const ownershipConflict = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT 1 AS "locked"
        FROM (SELECT pg_advisory_xact_lock(hashtext(${input.endpoint}))) AS acquired
      `;
      const existing = await tx.webPushSubscription.findUnique({
        where: { endpoint: input.endpoint },
        select: { id: true, userId: true }
      });
      if (existing && existing.userId !== userId) {
        await tx.webPushDelivery.updateMany({
          where: { subscriptionId: existing.id, state: "PENDING" },
          data: {
            state: "FAILED",
            lastError: "Web Push subscription ownership changed.",
            lockedAt: null,
            lockToken: null,
            leaseExpiresAt: null
          }
        });
        await tx.webPushSubscription.update({
          where: { id: existing.id },
          data: { enabled: false }
        });
        return true;
      }

      await tx.webPushSubscription.upsert({
        where: { endpoint: input.endpoint },
        create: {
          id: randomUUID(),
          userId,
          endpoint: input.endpoint,
          p256dh: input.keys.p256dh,
          auth: input.keys.auth,
          expirationTime: input.expirationTime === null ? null : BigInt(input.expirationTime),
          userAgent: input.userAgent?.slice(0, 512),
          enabled: true,
          lastSeenAt: new Date()
        },
        update: {
          userId,
          p256dh: input.keys.p256dh,
          auth: input.keys.auth,
          expirationTime: input.expirationTime === null ? null : BigInt(input.expirationTime),
          userAgent: input.userAgent?.slice(0, 512),
          enabled: true,
          lastSeenAt: new Date()
        }
      });
      return false;
    });
    if (ownershipConflict) throw new WebPushSubscriptionOwnershipError();
  }

  async disableSubscription(userId: string, endpoint: string): Promise<boolean> {
    const result = await this.prisma.webPushSubscription.updateMany({
      where: { userId, endpoint, enabled: true },
      data: { enabled: false }
    });
    return result.count > 0;
  }

  async enqueue(targets: readonly AnnouncementPushTarget[]): Promise<number> {
    const targetByTenant = new Map(targets.map((target) => [target.tenantId, target]));
    if (targetByTenant.size === 0) return 0;

    const subscriptions = await this.prisma.webPushSubscription.findMany({
      where: {
        userId: { in: [...targetByTenant.keys()] },
        enabled: true
      },
      select: { id: true, userId: true }
    });
    const rows = subscriptions.flatMap((subscription) => {
      const target = targetByTenant.get(subscription.userId);
      if (!target) return [];
      return [{
        id: randomUUID(),
        announcementId: target.payload.announcementId,
        subscriptionId: subscription.id,
        payload: target.payload as unknown as Prisma.InputJsonValue
      }];
    });
    if (rows.length === 0) return 0;

    const result = await this.prisma.webPushDelivery.createMany({
      data: rows,
      skipDuplicates: true
    });
    return result.count;
  }

  async claimPending(
    limit: number,
    now: Date,
    leaseUntil: Date
  ): Promise<ClaimedWebPushDelivery[]> {
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT delivery."id"
        FROM "WebPushDelivery" AS delivery
        INNER JOIN "WebPushSubscription" AS subscription
          ON subscription."id" = delivery."subscriptionId"
        WHERE delivery."state" = 'PENDING'::"WebPushDeliveryState"
          AND subscription."enabled" = TRUE
          AND delivery."availableAt" <= ${now}
          AND (delivery."leaseExpiresAt" IS NULL OR delivery."leaseExpiresAt" <= ${now})
        ORDER BY delivery."availableAt" ASC, delivery."createdAt" ASC
        LIMIT ${limit}
        FOR UPDATE SKIP LOCKED
      `;
      const claimed: ClaimedWebPushDelivery[] = [];

      for (const { id } of rows) {
        const lockToken = randomUUID();
        const row = await tx.webPushDelivery.update({
          where: { id },
          data: {
            lockedAt: now,
            lockToken,
            leaseExpiresAt: leaseUntil,
            attemptCount: { increment: 1 }
          },
          include: { subscription: true }
        });
        claimed.push({
          id: row.id,
          lockToken,
          attemptCount: row.attemptCount,
          payload: row.payload as unknown as AnnouncementPushPayload,
          subscription: {
            id: row.subscription.id,
            endpoint: row.subscription.endpoint,
            expirationTime:
              row.subscription.expirationTime === null
                ? null
                : Number(row.subscription.expirationTime),
            keys: {
              p256dh: row.subscription.p256dh,
              auth: row.subscription.auth
            }
          }
        });
      }

      return claimed;
    });
  }

  async markDelivered(deliveryId: string, lockToken: string, deliveredAt: Date): Promise<void> {
    await this.prisma.webPushDelivery.updateMany({
      where: { id: deliveryId, lockToken, state: "PENDING" },
      data: {
        state: "DELIVERED",
        deliveredAt,
        lastError: null,
        lockedAt: null,
        lockToken: null,
        leaseExpiresAt: null
      }
    });
  }

  async reschedule(
    deliveryId: string,
    lockToken: string,
    availableAt: Date,
    error: string
  ): Promise<void> {
    await this.prisma.webPushDelivery.updateMany({
      where: { id: deliveryId, lockToken, state: "PENDING" },
      data: {
        availableAt,
        lastError: error,
        lockedAt: null,
        lockToken: null,
        leaseExpiresAt: null
      }
    });
  }

  async markFailed(deliveryId: string, lockToken: string, error: string): Promise<void> {
    await this.prisma.webPushDelivery.updateMany({
      where: { id: deliveryId, lockToken, state: "PENDING" },
      data: {
        state: "FAILED",
        lastError: error,
        lockedAt: null,
        lockToken: null,
        leaseExpiresAt: null
      }
    });
  }

  async disableExpiredSubscription(
    subscriptionId: string,
    deliveryId: string,
    lockToken: string,
    error: string
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const current = await tx.webPushDelivery.updateMany({
        where: { id: deliveryId, subscriptionId, lockToken, state: "PENDING" },
        data: {
          state: "FAILED",
          lastError: error,
          lockedAt: null,
          lockToken: null,
          leaseExpiresAt: null
        }
      });
      if (current.count === 0) return;

      await tx.webPushSubscription.updateMany({
        where: { id: subscriptionId },
        data: { enabled: false }
      });
      await tx.webPushDelivery.updateMany({
        where: { subscriptionId, state: "PENDING" },
        data: {
          state: "FAILED",
          lastError: error,
          lockedAt: null,
          lockToken: null,
          leaseExpiresAt: null
        }
      });
    });
  }

  async close(): Promise<void> {
    await this.prisma.$disconnect();
  }
}
