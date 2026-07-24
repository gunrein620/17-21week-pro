import { strict as assert } from "node:assert";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, it } from "node:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import type {
  AnnouncementPushTarget,
  WebPushSubscriptionInput
} from "@roomlog/types";
import { PrismaWebPushRepository } from "./prisma-web-push.repository";
import { WebPushSubscriptionOwnershipError } from "./web-push.repository";

const databaseUrl = process.env.ROOMLOG_TEST_DATABASE_URL;
const createdUserIds: string[] = [];
const clients: PrismaClient[] = [];
const repositories: PrismaWebPushRepository[] = [];

function subscription(name: string): WebPushSubscriptionInput {
  return {
    endpoint: `https://push.example/${name}`,
    expirationTime: null,
    keys: { p256dh: `p256dh-${name}`, auth: `auth-${name}` },
    userAgent: "iPhone"
  };
}

function target(tenantId: string, announcementId: string): AnnouncementPushTarget {
  return {
    tenantId,
    payload: {
      type: "announcement",
      announcementId,
      title: "점검 안내",
      body: "오늘 점검합니다.",
      url: `/tenant/messaging/02/${announcementId}`,
      category: "life",
      unreadCount: 1,
      sentAt: "2026-07-24T00:00:00.000Z"
    }
  };
}

async function fixture() {
  const client = new PrismaClient({
    adapter: new PrismaPg({ connectionString: databaseUrl! })
  });
  const repository = new PrismaWebPushRepository(databaseUrl!);
  const tenantId = `tenant_push_${randomUUID()}`;
  await client.userAccount.create({
    data: {
      id: tenantId,
      email: `${tenantId}@roomlog.test`,
      passwordHash: "test",
      name: "푸시 테스트 세입자",
      role: "TENANT"
    }
  });
  clients.push(client);
  repositories.push(repository);
  createdUserIds.push(tenantId);
  return { client, repository, tenantId };
}

async function createTenant(client: PrismaClient, label: string) {
  const tenantId = `tenant_push_${label}_${randomUUID()}`;
  await client.userAccount.create({
    data: {
      id: tenantId,
      email: `${tenantId}@roomlog.test`,
      passwordHash: "test",
      name: `푸시 테스트 세입자 ${label}`,
      role: "TENANT"
    }
  });
  createdUserIds.push(tenantId);
  return tenantId;
}

afterEach(async () => {
  for (const client of clients.splice(0)) {
    if (createdUserIds.length) {
      await client.webPushDelivery.deleteMany({
        where: { subscription: { userId: { in: createdUserIds } } }
      });
      await client.userAccount.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    await client.$disconnect();
  }
  createdUserIds.length = 0;
  await Promise.all(repositories.splice(0).map((repository) => repository.close()));
});

describe("PrismaWebPushRepository", () => {
  it("declares the durable subscription and delivery schema", () => {
    const root = resolve(__dirname, "../../../../prisma");
    const schema = readFileSync(resolve(root, "schema.prisma"), "utf8");
    const migration = readFileSync(
      resolve(root, "migrations/20260724000000_tenant_web_push/migration.sql"),
      "utf8"
    );

    assert.match(schema, /model WebPushSubscription/);
    assert.match(schema, /model WebPushDelivery/);
    assert.match(migration, /WebPushDelivery_announcementId_subscriptionId_key/);
    assert.doesNotMatch(migration, /WebPushDelivery_announcementId_fkey/);
  });

  it(
    "upserts one endpoint and enqueues once per active subscription",
    { skip: !databaseUrl },
    async () => {
      const { repository, tenantId } = await fixture();
      await repository.upsertSubscription(tenantId, subscription("sub-1"));
      await repository.upsertSubscription(tenantId, {
        ...subscription("sub-1"),
        keys: { p256dh: "p256dh-updated", auth: "auth-updated" }
      });

      assert.equal(await repository.enqueue([target(tenantId, "mann-1")]), 1);
      assert.equal(await repository.enqueue([target(tenantId, "mann-1")]), 0);

      const claimed = await repository.claimPending(
        10,
        new Date("2100-01-01T00:00:00.000Z"),
        new Date("2100-01-01T00:01:00.000Z")
      );
      assert.equal(claimed.length, 1);
      assert.equal(claimed[0].subscription.keys.p256dh, "p256dh-updated");
    }
  );

  it("does not enqueue disabled subscriptions", { skip: !databaseUrl }, async () => {
    const { repository, tenantId } = await fixture();
    const input = subscription("sub-2");
    await repository.upsertSubscription(tenantId, input);
    assert.equal(await repository.disableSubscription(tenantId, input.endpoint), true);
    assert.equal(await repository.enqueue([target(tenantId, "mann-2")]), 0);
  });

  it(
    "cancels the previous tenant's pending deliveries before transferring an endpoint",
    { skip: !databaseUrl },
    async () => {
      const { client, repository, tenantId: firstTenantId } = await fixture();
      const secondTenantId = await createTenant(client, "second");
      const input = subscription("shared-device");

      await repository.upsertSubscription(firstTenantId, input);
      assert.equal(await repository.enqueue([target(firstTenantId, "mann-private")]), 1);
      await assert.rejects(
        () => repository.upsertSubscription(secondTenantId, input),
        WebPushSubscriptionOwnershipError
      );

      assert.equal(
        (
          await repository.claimPending(
            10,
            new Date("2100-01-01T00:00:00.000Z"),
            new Date("2100-01-01T00:01:00.000Z")
          )
        ).length,
        0
      );
      await repository.upsertSubscription(
        secondTenantId,
        subscription("shared-device-recreated")
      );
      assert.equal(await repository.enqueue([target(secondTenantId, "mann-second")]), 1);
    }
  );

  it(
    "stops every queued delivery after an endpoint expires",
    { skip: !databaseUrl },
    async () => {
      const { repository, tenantId } = await fixture();
      const input = subscription("expired-device");
      await repository.upsertSubscription(tenantId, input);
      await repository.enqueue([
        target(tenantId, "mann-expired-1"),
        target(tenantId, "mann-expired-2")
      ]);
      const [claimed] = await repository.claimPending(
        1,
        new Date("2100-01-01T00:00:00.000Z"),
        new Date("2100-01-01T00:01:00.000Z")
      );

      await repository.disableExpiredSubscription(
        claimed.subscription.id,
        claimed.id,
        claimed.lockToken,
        "HTTP 410"
      );

      assert.equal(
        (
          await repository.claimPending(
            10,
            new Date("2100-01-01T00:02:00.000Z"),
            new Date("2100-01-01T00:03:00.000Z")
          )
        ).length,
        0
      );
    }
  );
});
