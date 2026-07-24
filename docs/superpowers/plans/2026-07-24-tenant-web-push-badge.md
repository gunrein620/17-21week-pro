# Tenant Web Push and App Badge Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver manager and manager-AI announcements to an installed `woo-zu.com` tenant PWA as iPhone banners, deep-link to the announcement, and keep the Home Screen badge equal to the server-side unread announcement count.

**Architecture:** The installed Next.js PWA subscribes through its existing service worker and sends the standard `PushSubscription` through the authenticated tenant BFF. NestJS stores subscriptions and durable per-subscription deliveries in PostgreSQL, while a lease-based worker sends VAPID-authenticated Web Push messages. The existing messaging domain remains the source of announcement/read state and produces localized push targets after both manual and AI sends.

**Tech Stack:** Next.js 16 App Router, React 19, NestJS 11, Prisma 7/PostgreSQL, standard Push/Notifications/Badging APIs, `web-push` 3.6.7, Node test runner, Docker Compose.

## Global Constraints

- First supported device is iPhone 17e with iOS 26 and a Home Screen-installed `https://woo-zu.com` PWA.
- Badge value means only the count of announcements whose delivery state is `unread`; do not include chat, billing, defect, or marketing counts.
- Notification permission must only be requested from an explicit `알림 받기` button click.
- Use standard Web Push with VAPID; do not add Firebase, an Apple developer account, or a native app.
- Keep the current product display name `집우집주`; add manifest `id: "/"`.
- Store only `type`, `announcementId`, `title`, `body`, `url`, `category`, `unreadCount`, and `sentAt` in the push payload.
- The VAPID private key must never enter the browser bundle, repository, Docker image, response payload, or logs.
- A push failure must not roll back or hide the already-stored in-app announcement.
- Use CSS variables from `packages/ui/src/tokens.css`; add no raw color values.
- Run the repository through Docker Compose for integration tests and finish with `bash scripts/verify.sh`.

---

## File Map

### Shared contracts

- Create `packages/types/src/web-push.ts`: browser subscription input, public configuration, unread count response, and service-worker payload contracts.
- Modify `packages/types/src/index.ts`: export the new contracts.

### PostgreSQL and API

- Modify `prisma/schema.prisma`: add subscription and delivery models plus delivery state enum.
- Create `prisma/migrations/20260724000000_tenant_web_push/migration.sql`: matching database migration.
- Create `apps/api/src/web-push/web-push.repository.ts`: persistence port and delivery records.
- Create `apps/api/src/web-push/prisma-web-push.repository.ts`: Prisma subscription upsert, enqueue, lease claim, success, retry, and invalid-subscription operations.
- Create `apps/api/src/web-push/web-push.sender.ts`: VAPID config loader and injectable `web-push` adapter.
- Create `apps/api/src/web-push/web-push.coordinator.ts`: subscription commands and per-target delivery enqueueing.
- Create `apps/api/src/web-push/web-push.worker.ts`: periodic claim/send/retry worker.
- Create `apps/api/src/web-push/web-push.module.ts`: Nest providers and no-database/no-VAPID fallbacks.
- Create `apps/api/src/web-push/*.spec.ts`: repository, sender config, coordinator, and worker tests.
- Modify `apps/api/package.json`: add `web-push` and `@types/web-push`.
- Modify `apps/api/src/roomlog/services/roomlog-messaging.domain.ts`: expose localized push targets and unread count from existing deliveries.
- Modify `apps/api/src/roomlog/roomlog.service.ts`: enqueue push after both manual and AI announcement sends and expose tenant push commands.
- Modify `apps/api/src/roomlog/roomlog.controller.ts`: authenticated tenant push endpoints and unread-count endpoint.
- Modify `apps/api/src/roomlog/roomlog.module.ts`: import the Web Push module and inject the coordinator.
- Modify `apps/api/src/roomlog/roomlog.service.spec.ts`: manual/AI common-path and unread-count tests.

### PWA and tenant UI

- Create `apps/web/src/lib/web-push-client.ts`: feature detection, VAPID key conversion, subscribe/unsubscribe, and badge helpers.
- Create `apps/web/src/lib/web-push-client.spec.ts`: pure helper tests.
- Create `apps/web/src/app/tenant/home/05/PushNotificationSetting.tsx`: explicit permission and subscription UI.
- Create `apps/web/src/app/tenant/home/05/push-notification-state.ts`: deterministic UI-state mapping.
- Create `apps/web/src/app/tenant/home/05/push-notification-state.spec.ts`: UI-state tests.
- Create `apps/web/src/app/tenant/TenantBadgeSync.tsx`: mount/foreground/custom-event server count reconciliation.
- Create `apps/web/src/app/tenant/home/05/TenantLogoutButton.tsx`: disable current subscription, unsubscribe, clear badge, and log out.
- Modify `apps/web/src/app/tenant/home/05/page.tsx`: replace the hard-coded `앱 푸시 켜짐` and inactive logout controls.
- Modify `apps/web/src/app/tenant/layout.tsx`: mount badge synchronization for authenticated tenant routes.
- Modify `apps/web/src/lib/messaging-api.ts`: add push and unread-count API paths/helpers.
- Modify `apps/web/src/lib/messaging-api.spec.ts`: path contracts.
- Modify `apps/web/src/lib/home-api.ts`: use the actual unread announcement count.
- Modify `apps/web/src/app/tenant/messaging/02/AnnouncementDetailDialog.tsx`: dispatch a badge sync event after read/confirm.
- Modify `apps/web/public/sw.js`: handle `push`, `notificationclick`, and app badge updates.
- Modify `apps/web/src/app/pwa-register.spec.ts`: service-worker contract tests.
- Modify `apps/web/src/app/manifest.ts`: add stable manifest ID.
- Modify `apps/web/src/app/api/tenant/[...path]/route.ts`: forward JSON bodies for authenticated DELETE requests.

### Operations

- Modify `.env.example`: document the three VAPID settings.
- Modify `.github/workflows/deploy.yml`: preserve/inject Web Push settings from `PROD_ENV`.
- Modify `scripts/verify.sh` only if the existing generated Prisma/type build order does not cover the new migration and shared package.

---

### Task 1: Shared Web Push Contracts

**Files:**
- Create: `packages/types/src/web-push.ts`
- Modify: `packages/types/src/index.ts`
- Test: `packages/types/src/web-push.ts` through the package TypeScript build

**Interfaces:**
- Consumes: no feature-specific interfaces.
- Produces: `WebPushSubscriptionInput`, `WebPushSubscriptionDeleteInput`, `WebPushPublicConfig`, `UnreadAnnouncementCount`, `AnnouncementPushPayload`, and `AnnouncementPushTarget`.

- [ ] **Step 1: Add the shared contracts**

```ts
// packages/types/src/web-push.ts
import type { AnnouncementCategory } from "./messaging";

export interface WebPushSubscriptionInput {
  endpoint: string;
  expirationTime: number | null;
  keys: {
    p256dh: string;
    auth: string;
  };
  userAgent?: string;
}

export interface WebPushSubscriptionDeleteInput {
  endpoint: string;
}

export interface WebPushPublicConfig {
  enabled: boolean;
  publicKey: string | null;
}

export interface UnreadAnnouncementCount {
  count: number;
}

export interface AnnouncementPushPayload {
  type: "announcement";
  announcementId: string;
  title: string;
  body: string;
  url: string;
  category: AnnouncementCategory;
  unreadCount: number;
  sentAt: string;
}

export interface AnnouncementPushTarget {
  tenantId: string;
  payload: AnnouncementPushPayload;
}
```

Add this exact export to `packages/types/src/index.ts`:

```ts
export * from "./web-push";
```

- [ ] **Step 2: Build the shared package**

Run: `pnpm --filter @roomlog/types build`

Expected: exit code `0`; `packages/types/dist/web-push.d.ts` exists and exports all six interfaces.

- [ ] **Step 3: Commit**

```bash
git add packages/types/src/web-push.ts packages/types/src/index.ts
git commit -m "feat(types): add tenant web push contracts"
```

---

### Task 2: Subscription and Durable Delivery Persistence

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/20260724000000_tenant_web_push/migration.sql`
- Create: `apps/api/src/web-push/web-push.repository.ts`
- Create: `apps/api/src/web-push/prisma-web-push.repository.ts`
- Create: `apps/api/src/web-push/prisma-web-push.repository.spec.ts`

**Interfaces:**
- Consumes: `WebPushSubscriptionInput`, `AnnouncementPushTarget`.
- Produces: `WebPushRepository` with `upsertSubscription`, `disableSubscription`, `enqueue`, `claimPending`, `markDelivered`, `reschedule`, `markFailed`, `disableExpiredSubscription`, and `close`.

- [ ] **Step 1: Write the failing database contract test**

Create `apps/api/src/web-push/prisma-web-push.repository.spec.ts` with a `ROOMLOG_TEST_DATABASE_URL` guard matching existing Prisma integration specs. The core assertions must be:

```ts
it("upserts one endpoint to the authenticated tenant and enqueues once per active subscription", async () => {
  await repository.upsertSubscription("tenant-demo", {
    endpoint: "https://push.example/sub-1",
    expirationTime: null,
    keys: { p256dh: "p256dh-1", auth: "auth-1" },
    userAgent: "iPhone"
  });
  await repository.upsertSubscription("tenant-demo", {
    endpoint: "https://push.example/sub-1",
    expirationTime: null,
    keys: { p256dh: "p256dh-2", auth: "auth-2" },
    userAgent: "iPhone"
  });

  assert.equal(await repository.enqueue([target("tenant-demo", "mann-1")]), 1);
  assert.equal(await repository.enqueue([target("tenant-demo", "mann-1")]), 0);

  const claimed = await repository.claimPending(
    10,
    new Date("2026-07-24T00:00:00.000Z"),
    new Date("2026-07-24T00:01:00.000Z")
  );
  assert.equal(claimed.length, 1);
  assert.equal(claimed[0].subscription.keys.p256dh, "p256dh-2");
});

it("does not enqueue disabled subscriptions", async () => {
  await repository.upsertSubscription("tenant-demo", subscription("sub-2"));
  await repository.disableSubscription("tenant-demo", "https://push.example/sub-2");
  assert.equal(await repository.enqueue([target("tenant-demo", "mann-2")]), 0);
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm --filter api exec node --test -r ts-node/register src/web-push/prisma-web-push.repository.spec.ts`

Expected: FAIL because the repository and Prisma models do not exist.

- [ ] **Step 3: Add Prisma schema models**

Add the following enum and models, and add `webPushSubscriptions WebPushSubscription[]` to `UserAccount`:

```prisma
enum WebPushDeliveryState {
  PENDING
  DELIVERED
  FAILED
}

model WebPushSubscription {
  id             String   @id
  userId         String
  endpoint       String   @unique
  p256dh         String
  auth           String
  expirationTime BigInt?
  userAgent      String?
  enabled        Boolean  @default(true)
  lastSeenAt     DateTime @default(now())
  createdAt      DateTime @default(now())
  updatedAt      DateTime @updatedAt

  user       UserAccount      @relation(fields: [userId], references: [id], onDelete: Cascade)
  deliveries WebPushDelivery[]

  @@index([userId, enabled])
}

model WebPushDelivery {
  id             String               @id
  announcementId String
  subscriptionId String
  payload        Json
  state          WebPushDeliveryState @default(PENDING)
  attemptCount   Int                  @default(0)
  availableAt    DateTime             @default(now())
  lockedAt       DateTime?
  lockToken      String?
  leaseExpiresAt DateTime?
  deliveredAt    DateTime?
  lastError      String?
  createdAt      DateTime             @default(now())
  updatedAt      DateTime             @updatedAt

  subscription WebPushSubscription @relation(fields: [subscriptionId], references: [id], onDelete: Restrict)

  @@unique([announcementId, subscriptionId])
  @@index([state, availableAt])
  @@index([state, leaseExpiresAt])
}
```

The migration SQL must create the enum, tables, foreign keys, unique indexes, and claim indexes with names generated by Prisma conventions. Do not add a foreign key from `WebPushDelivery.announcementId` to `MessagingAnnouncement`: the existing store projector is asynchronous, while push enqueue occurs immediately after the in-memory announcement save.

```sql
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

CREATE UNIQUE INDEX "WebPushSubscription_endpoint_key"
ON "WebPushSubscription"("endpoint");
CREATE INDEX "WebPushSubscription_userId_enabled_idx"
ON "WebPushSubscription"("userId", "enabled");
CREATE UNIQUE INDEX "WebPushDelivery_announcementId_subscriptionId_key"
ON "WebPushDelivery"("announcementId", "subscriptionId");
CREATE INDEX "WebPushDelivery_state_availableAt_idx"
ON "WebPushDelivery"("state", "availableAt");
CREATE INDEX "WebPushDelivery_state_leaseExpiresAt_idx"
ON "WebPushDelivery"("state", "leaseExpiresAt");

ALTER TABLE "WebPushSubscription"
ADD CONSTRAINT "WebPushSubscription_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "UserAccount"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "WebPushDelivery"
ADD CONSTRAINT "WebPushDelivery_subscriptionId_fkey"
FOREIGN KEY ("subscriptionId") REFERENCES "WebPushSubscription"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;
```

- [ ] **Step 4: Define the repository port**

```ts
// apps/api/src/web-push/web-push.repository.ts
import type {
  AnnouncementPushPayload,
  AnnouncementPushTarget,
  WebPushSubscriptionInput
} from "@roomlog/types";

export const WEB_PUSH_REPOSITORY = Symbol("WEB_PUSH_REPOSITORY");

export interface ClaimedWebPushDelivery {
  id: string;
  lockToken: string;
  attemptCount: number;
  payload: AnnouncementPushPayload;
  subscription: {
    id: string;
    endpoint: string;
    expirationTime: number | null;
    keys: { p256dh: string; auth: string };
  };
}

export interface WebPushRepository {
  upsertSubscription(userId: string, input: WebPushSubscriptionInput): Promise<void>;
  disableSubscription(userId: string, endpoint: string): Promise<boolean>;
  enqueue(targets: readonly AnnouncementPushTarget[]): Promise<number>;
  claimPending(limit: number, now: Date, leaseUntil: Date): Promise<ClaimedWebPushDelivery[]>;
  markDelivered(deliveryId: string, lockToken: string, deliveredAt: Date): Promise<void>;
  reschedule(deliveryId: string, lockToken: string, availableAt: Date, error: string): Promise<void>;
  markFailed(deliveryId: string, lockToken: string, error: string): Promise<void>;
  disableExpiredSubscription(
    subscriptionId: string,
    deliveryId: string,
    lockToken: string,
    error: string
  ): Promise<void>;
  close?(): Promise<void>;
}
```

- [ ] **Step 5: Implement Prisma persistence**

Implement `PrismaWebPushRepository` with:

```ts
await this.prisma.webPushSubscription.upsert({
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
```

Use `$queryRaw` with `FOR UPDATE SKIP LOCKED` inside a transaction to claim rows, assign a random `lockToken`, increment `attemptCount`, and set `leaseExpiresAt`. `enqueue()` must load active subscriptions for the target tenant IDs and `createMany({ skipDuplicates: true })` one row per `(announcementId, subscriptionId)`.

The claim transaction must use this query shape so expired leases become claimable:

```ts
const rows = await tx.$queryRaw<Array<{ id: string }>>`
  SELECT "id"
  FROM "WebPushDelivery"
  WHERE "state" = CAST('PENDING' AS "WebPushDeliveryState")
    AND "availableAt" <= ${now}
    AND ("leaseExpiresAt" IS NULL OR "leaseExpiresAt" <= ${now})
  ORDER BY "availableAt" ASC, "createdAt" ASC
  LIMIT ${limit}
  FOR UPDATE SKIP LOCKED
`;

for (const row of rows) {
  const lockToken = randomUUID();
  await tx.webPushDelivery.update({
    where: { id: row.id },
    data: {
      lockedAt: now,
      lockToken,
      leaseExpiresAt: leaseUntil,
      attemptCount: { increment: 1 }
    }
  });
}
```

- [ ] **Step 6: Apply the migration and run the repository test**

Run:

```bash
pnpm docker:up
pnpm --filter api exec prisma migrate deploy --schema ../../prisma/schema.prisma
pnpm --filter api exec node --test -r ts-node/register src/web-push/prisma-web-push.repository.spec.ts
```

Expected: migration succeeds and both tests PASS.

- [ ] **Step 7: Commit**

```bash
git add prisma/schema.prisma prisma/migrations/20260724000000_tenant_web_push apps/api/src/web-push/web-push.repository.ts apps/api/src/web-push/prisma-web-push.repository.ts apps/api/src/web-push/prisma-web-push.repository.spec.ts
git commit -m "feat(api): persist web push subscriptions and deliveries"
```

---

### Task 3: VAPID Sender and Retry Worker

**Files:**
- Modify: `apps/api/package.json`
- Modify: `pnpm-lock.yaml`
- Create: `apps/api/src/web-push/web-push.sender.ts`
- Create: `apps/api/src/web-push/web-push.worker.ts`
- Create: `apps/api/src/web-push/web-push.sender.spec.ts`
- Create: `apps/api/src/web-push/web-push.worker.spec.ts`

**Interfaces:**
- Consumes: `WebPushRepository`, `ClaimedWebPushDelivery`.
- Produces: `WebPushSender`, `NodeWebPushSender`, `loadWebPushConfig`, and `WebPushWorker`.

- [ ] **Step 1: Install the server dependency**

Run: `pnpm --filter api add web-push@3.6.7 && pnpm --filter api add -D @types/web-push`

Expected: `apps/api/package.json` and `pnpm-lock.yaml` contain the packages; no web package dependency is added.

- [ ] **Step 2: Write failing config and worker tests**

The sender config test must assert:

```ts
assert.equal(loadWebPushConfig({}), null);
assert.deepEqual(
  loadWebPushConfig({
    WEB_PUSH_VAPID_SUBJECT: "https://woo-zu.com",
    WEB_PUSH_VAPID_PUBLIC_KEY: "public",
    WEB_PUSH_VAPID_PRIVATE_KEY: "private"
  }),
  { subject: "https://woo-zu.com", publicKey: "public", privateKey: "private" }
);
```

The worker test must inject a fake sender and repository and cover:

```ts
it("marks accepted sends delivered", async () => {
  await worker.dispatchPending();
  assert.deepEqual(repository.delivered, ["delivery-1"]);
});

it("disables subscriptions on 404 or 410 without retry", async () => {
  sender.error = Object.assign(new Error("gone"), { statusCode: 410 });
  await worker.dispatchPending();
  assert.deepEqual(repository.expired, ["subscription-1"]);
  assert.equal(repository.rescheduled.length, 0);
});

it("retries 429 and 5xx with bounded backoff", async () => {
  sender.error = Object.assign(new Error("busy"), { statusCode: 503 });
  await worker.dispatchPending();
  assert.equal(repository.rescheduled[0].availableAt.toISOString(), "2026-07-24T00:00:02.000Z");
});
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `pnpm --filter api exec node --test -r ts-node/register src/web-push/web-push.sender.spec.ts src/web-push/web-push.worker.spec.ts`

Expected: FAIL because sender and worker files do not exist.

- [ ] **Step 4: Implement config and sender adapter**

```ts
export interface WebPushConfig {
  subject: string;
  publicKey: string;
  privateKey: string;
}

export interface WebPushSender {
  send(
    subscription: {
      endpoint: string;
      expirationTime: number | null;
      keys: { p256dh: string; auth: string };
    },
    payload: AnnouncementPushPayload
  ): Promise<void>;
}

export function loadWebPushConfig(env: NodeJS.ProcessEnv): WebPushConfig | null {
  const subject = env.WEB_PUSH_VAPID_SUBJECT?.trim();
  const publicKey = env.WEB_PUSH_VAPID_PUBLIC_KEY?.trim();
  const privateKey = env.WEB_PUSH_VAPID_PRIVATE_KEY?.trim();
  return subject && publicKey && privateKey ? { subject, publicKey, privateKey } : null;
}

export class NodeWebPushSender implements WebPushSender {
  constructor(private readonly config: WebPushConfig) {
    webpush.setVapidDetails(config.subject, config.publicKey, config.privateKey);
  }

  async send(
    subscription: {
      endpoint: string;
      expirationTime: number | null;
      keys: { p256dh: string; auth: string };
    },
    payload: AnnouncementPushPayload
  ) {
    await webpush.sendNotification(subscription, JSON.stringify(payload), {
      TTL: payload.category === "urgent" ? 86400 : 21600,
      urgency: payload.category === "urgent" ? "high" : "normal",
      topic: payload.announcementId.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32)
    });
  }
}
```

- [ ] **Step 5: Implement the lease worker**

`WebPushWorker` must implement `OnModuleInit` and `OnModuleDestroy`, poll every 5 seconds, claim at most 25 rows with a 60-second lease, and prevent overlapping drains. Use:

```ts
const retryDelay = (attempt: number) =>
  Math.min(5 * 60_000, 1_000 * 2 ** Math.max(0, Math.min(18, attempt - 1)));

const statusCode = (error: unknown) =>
  typeof (error as { statusCode?: unknown })?.statusCode === "number"
    ? (error as { statusCode: number }).statusCode
    : undefined;
```

For `404`/`410`, call `disableExpiredSubscription`. For `429`, network errors, and `>=500`, reschedule until attempt 8, then `markFailed`. Other errors fail immediately. Bound stored errors to 2,000 characters and never include endpoint, `p256dh`, or `auth`.

- [ ] **Step 6: Run tests**

Run: `pnpm --filter api exec node --test -r ts-node/register src/web-push/web-push.sender.spec.ts src/web-push/web-push.worker.spec.ts`

Expected: all sender and worker tests PASS.

- [ ] **Step 7: Commit**

```bash
git add apps/api/package.json pnpm-lock.yaml apps/api/src/web-push/web-push.sender.ts apps/api/src/web-push/web-push.worker.ts apps/api/src/web-push/web-push.sender.spec.ts apps/api/src/web-push/web-push.worker.spec.ts
git commit -m "feat(api): send durable VAPID web push deliveries"
```

---

### Task 4: Web Push Coordinator and Nest Module

**Files:**
- Create: `apps/api/src/web-push/web-push.coordinator.ts`
- Create: `apps/api/src/web-push/web-push.coordinator.spec.ts`
- Create: `apps/api/src/web-push/web-push.module.ts`
- Modify: `apps/api/src/roomlog/roomlog.module.ts`

**Interfaces:**
- Consumes: `WebPushRepository`, `WebPushSender`, `AnnouncementPushTarget`.
- Produces: `WEB_PUSH_COORDINATOR`, `WebPushCoordinator`, and configured providers usable by `RoomlogService`.

- [ ] **Step 1: Write the failing coordinator test**

```ts
it("validates and upserts a subscription for the authenticated user", async () => {
  await coordinator.subscribe("tenant-demo", {
    endpoint: "https://push.example/sub",
    expirationTime: null,
    keys: { p256dh: "p256dh", auth: "auth" }
  });
  assert.equal(repository.upserts[0].userId, "tenant-demo");
});

it("rejects non-https endpoints and missing keys", async () => {
  await assert.rejects(
    () => coordinator.subscribe("tenant-demo", {
      endpoint: "http://push.example/sub",
      expirationTime: null,
      keys: { p256dh: "", auth: "" }
    }),
    BadRequestException
  );
});
```

- [ ] **Step 2: Run it to verify failure**

Run: `pnpm --filter api exec node --test -r ts-node/register src/web-push/web-push.coordinator.spec.ts`

Expected: FAIL because the coordinator does not exist.

- [ ] **Step 3: Implement coordinator**

```ts
export const WEB_PUSH_COORDINATOR = Symbol("WEB_PUSH_COORDINATOR");

export class WebPushCoordinator {
  constructor(
    private readonly repository: WebPushRepository,
    private readonly config: WebPushConfig | null
  ) {}

  configView(): WebPushPublicConfig {
    return { enabled: Boolean(this.config), publicKey: this.config?.publicKey ?? null };
  }

  async subscribe(userId: string, input: WebPushSubscriptionInput) {
    if (!this.config) throw new ServiceUnavailableException("앱 푸시가 설정되지 않았습니다.");
    const endpoint = new URL(input.endpoint);
    if (endpoint.protocol !== "https:" || !input.keys.p256dh || !input.keys.auth) {
      throw new BadRequestException("푸시 구독 정보가 올바르지 않습니다.");
    }
    await this.repository.upsertSubscription(userId, input);
    return { subscribed: true as const };
  }

  async unsubscribe(userId: string, input: WebPushSubscriptionDeleteInput) {
    return { unsubscribed: await this.repository.disableSubscription(userId, input.endpoint) };
  }

  enqueue(targets: readonly AnnouncementPushTarget[]) {
    return this.config ? this.repository.enqueue(targets) : Promise.resolve(0);
  }
}
```

- [ ] **Step 4: Implement the module**

The module must:

- build `PrismaWebPushRepository` only when `DATABASE_URL` exists, otherwise provide an unavailable repository that returns config but rejects subscription writes;
- load VAPID config once;
- provide `NodeWebPushSender` and `WebPushWorker` only when config and database exist;
- log one warning at startup when VAPID config is incomplete;
- export `WEB_PUSH_COORDINATOR`;
- close the Prisma repository on module shutdown.

Use provider factories with module-local tokens:

```ts
const WEB_PUSH_CONFIG = Symbol("WEB_PUSH_CONFIG");
const WEB_PUSH_SENDER = Symbol("WEB_PUSH_SENDER");

@Module({
  providers: [
    {
      provide: WEB_PUSH_CONFIG,
      useFactory: () => {
        const config = loadWebPushConfig(process.env);
        return process.env.DATABASE_URL?.trim() ? config : null;
      }
    },
    {
      provide: WEB_PUSH_REPOSITORY,
      useFactory: () => {
        const databaseUrl = process.env.DATABASE_URL?.trim();
        return databaseUrl
          ? new PrismaWebPushRepository(databaseUrl)
          : new UnavailableWebPushRepository();
      }
    },
    {
      provide: WEB_PUSH_SENDER,
      inject: [WEB_PUSH_CONFIG],
      useFactory: (config: WebPushConfig | null) =>
        config ? new NodeWebPushSender(config) : null
    },
    {
      provide: WEB_PUSH_COORDINATOR,
      inject: [WEB_PUSH_REPOSITORY, WEB_PUSH_CONFIG],
      useFactory: (
        repository: WebPushRepository,
        config: WebPushConfig | null
      ) => new WebPushCoordinator(repository, config)
    },
    {
      provide: WebPushWorker,
      inject: [WEB_PUSH_REPOSITORY, WEB_PUSH_SENDER],
      useFactory: (
        repository: WebPushRepository,
        sender: WebPushSender | null
      ) => new WebPushWorker(repository, sender)
    },
    WebPushResourceLifecycle
  ],
  exports: [WEB_PUSH_COORDINATOR]
})
export class WebPushModule {}
```

`WebPushWorker.onModuleInit()` must return without scheduling when `sender` is `null`. `UnavailableWebPushRepository.upsertSubscription()` must throw `ServiceUnavailableException`; its `enqueue()` returns `0`, `claimPending()` returns `[]`, and the remaining mutation methods are no-ops because no delivery can be claimed.

The lifecycle provider must close the Prisma repository:

```ts
@Injectable()
class WebPushResourceLifecycle implements OnModuleDestroy {
  constructor(
    @Inject(WEB_PUSH_REPOSITORY)
    private readonly repository: WebPushRepository
  ) {}

  async onModuleDestroy() {
    await this.repository.close?.();
  }
}
```

Import `WebPushModule` from `apps/api/src/roomlog/roomlog.module.ts`.

- [ ] **Step 5: Run tests and build**

Run:

```bash
pnpm --filter api exec node --test -r ts-node/register src/web-push/web-push.coordinator.spec.ts
pnpm --filter api build
```

Expected: coordinator tests PASS and Nest build exits `0`.

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/web-push/web-push.coordinator.ts apps/api/src/web-push/web-push.coordinator.spec.ts apps/api/src/web-push/web-push.module.ts apps/api/src/roomlog/roomlog.module.ts
git commit -m "feat(api): wire web push coordinator"
```

---

### Task 5: Connect Manual and AI Announcement Sends

**Files:**
- Modify: `apps/api/src/roomlog/services/roomlog-messaging.domain.ts`
- Modify: `apps/api/src/roomlog/roomlog.service.ts`
- Modify: `apps/api/src/roomlog/roomlog.service.spec.ts`

**Interfaces:**
- Consumes: `AnnouncementPushTarget`, `WebPushCoordinator`.
- Produces: `RoomlogMessagingDomain.announcementPushTargets(announcementId)`, `unreadAnnouncementCount(tenantId)`, and async common enqueue behavior.

- [ ] **Step 1: Write failing domain/service tests**

Add tests that use the injected fake coordinator as the observable boundary:

```ts
it("builds localized push targets with the tenant unread total", async () => {
  const coordinator = new FakeWebPushCoordinator();
  const service = createService({ webPush: coordinator });
  const sent = await service.sendManagerAnnouncementDraft(
    "landlord-demo",
    "draft_life_cleaning"
  );
  const targets = coordinator.enqueued[0];
  assert.equal(targets[0].payload.type, "announcement");
  assert.equal(targets[0].payload.url, `/tenant/messaging/02/${sent.announcementId}`);
  assert.equal(targets[0].payload.unreadCount >= 1, true);
});

it("enqueues the same push target path for manual and AI announcements", async () => {
  const coordinator = new FakeWebPushCoordinator();
  const service = createService({ webPush: coordinator });
  await service.sendManagerAnnouncementDraft("landlord-demo", "draft_life_cleaning");
  await service.runManagerAgentCommand("landlord-demo", {
    command: "messaging.send_announcement",
    target: "A동 302호",
    title: "점검 안내",
    body: "오늘 점검합니다."
  });
  assert.equal(coordinator.enqueued.length, 2);
});
```

- [ ] **Step 2: Run the focused tests and confirm failure**

Run: `pnpm --filter api exec node --test -r ts-node/register --test-name-pattern="push target|same push target" src/roomlog/roomlog.service.spec.ts`

Expected: FAIL because target/count methods and coordinator integration do not exist.

- [ ] **Step 3: Add messaging-domain target calculation**

Add:

```ts
unreadAnnouncementCount(tenantId: string): number {
  return this.store.messagingAnnouncementDeliveries.filter(
    (delivery) => delivery.tenantId === tenantId && delivery.state === "unread"
  ).length;
}

announcementPushTargets(announcementId: string): AnnouncementPushTarget[] {
  return this.store.messagingAnnouncementDeliveries
    .filter((delivery) => delivery.announcementId === announcementId)
    .map((delivery) => {
      const presented = this.presentTenantAnnouncement(delivery);
      return {
        tenantId: delivery.tenantId,
        payload: {
          type: "announcement",
          announcementId,
          title: presented.title,
          body: presented.body,
          url: `/tenant/messaging/02/${encodeURIComponent(announcementId)}`,
          category: presented.category,
          unreadCount: this.unreadAnnouncementCount(delivery.tenantId),
          sentAt: presented.sentAt
        }
      };
    });
}
```

- [ ] **Step 4: Inject and call the coordinator**

Add `@Optional() @Inject(WEB_PUSH_COORDINATOR) private readonly webPush?: WebPushCoordinator` as the third `RoomlogService` constructor parameter. Change the public manual send wrapper to:

```ts
async sendManagerAnnouncementDraft(managerId: string, draftId: string) {
  const result = this.messaging.sendManagerAnnouncementDraft(managerId, draftId);
  await this.enqueueAnnouncementPush(result.announcementId);
  return result;
}

private async enqueueAnnouncementPush(announcementId: string) {
  try {
    await this.webPush?.enqueue(this.messaging.announcementPushTargets(announcementId));
  } catch (error) {
    this.logger.error("공지 Web Push 작업 생성에 실패했습니다.", error);
  }
}
```

Add a Nest `Logger` to `RoomlogService`. In the AI branch, keep the domain send and then call `await this.enqueueAnnouncementPush(result.announcementId)` before returning the successful agent result. Do not throw a push enqueue error back as an announcement failure.

- [ ] **Step 5: Update existing synchronous send assertions**

`RoomlogService.sendManagerAnnouncementDraft()` now returns a Promise. In the six existing `roomlog.service.spec.ts` call sites:

- add `await` before successful calls;
- replace `assert.throws(() => service.sendManagerAnnouncementDraft(...))` with `await assert.rejects(() => service.sendManagerAnnouncementDraft(...))`;
- replace `assert.doesNotThrow(...)` with `await assert.doesNotReject(...)`.

- [ ] **Step 6: Run focused and full Roomlog tests**

Run:

```bash
pnpm --filter api exec node --test -r ts-node/register --test-name-pattern="push target|same push target" src/roomlog/roomlog.service.spec.ts
pnpm --filter api test
```

Expected: focused tests PASS and the full API suite reports no regression.

- [ ] **Step 7: Commit**

```bash
git add apps/api/src/roomlog/services/roomlog-messaging.domain.ts apps/api/src/roomlog/roomlog.service.ts apps/api/src/roomlog/roomlog.service.spec.ts
git commit -m "feat(messaging): enqueue pushes for announcement sends"
```

---

### Task 6: Tenant Push and Unread Count API

**Files:**
- Modify: `apps/api/src/roomlog/roomlog.service.ts`
- Modify: `apps/api/src/roomlog/roomlog.controller.ts`
- Modify: `apps/api/src/roomlog/roomlog.service.spec.ts`
- Modify: `apps/web/src/app/api/tenant/[...path]/route.ts`
- Modify: `apps/web/src/lib/messaging-api.ts`
- Modify: `apps/web/src/lib/messaging-api.spec.ts`

**Interfaces:**
- Consumes: `WebPushCoordinator`, messaging unread count.
- Produces: authenticated endpoints and web helpers for public config, subscribe, unsubscribe, and unread count.

- [ ] **Step 1: Write failing controller/path tests**

Add API service/controller tests that call endpoints with tenant and landlord auth and assert tenant-only access. Extend `messaging-api.spec.ts` with:

```ts
assert.equal(tenantMessagingPaths.pushConfig(), "/tenant/push/vapid-public-key");
assert.equal(tenantMessagingPaths.pushSubscriptions(), "/tenant/push/subscriptions");
assert.equal(
  tenantMessagingPaths.unreadAnnouncementCount(),
  "/tenant/messaging/unread-announcement-count"
);
```

- [ ] **Step 2: Run focused tests to verify failure**

Run:

```bash
pnpm --filter api exec node --test -r ts-node/register --test-name-pattern="push subscription|unread announcement count" src/roomlog/roomlog.service.spec.ts
pnpm --filter web run test:unit
```

Expected: new assertions FAIL because paths and methods are missing.

- [ ] **Step 3: Add service and controller methods**

Add these `RoomlogService` methods:

```ts
getTenantWebPushConfig() {
  return this.webPush?.configView() ?? { enabled: false, publicKey: null };
}

subscribeTenantWebPush(tenantId: string, input: WebPushSubscriptionInput) {
  if (!this.webPush) throw new ServiceUnavailableException("앱 푸시가 설정되지 않았습니다.");
  return this.webPush.subscribe(tenantId, input);
}

unsubscribeTenantWebPush(tenantId: string, input: WebPushSubscriptionDeleteInput) {
  return this.webPush?.unsubscribe(tenantId, input) ?? Promise.resolve({ unsubscribed: false });
}

getTenantUnreadAnnouncementCount(tenantId: string): UnreadAnnouncementCount {
  return { count: this.messaging.unreadAnnouncementCount(tenantId) };
}
```

Add controller routes under the existing tenant messaging routes:

```ts
@Get("tenant/push/vapid-public-key")
getTenantWebPushConfig(@Headers("authorization") authorization?: string) {
  this.requireRole(authorization, ["TENANT"]);
  return this.roomlogService.getTenantWebPushConfig();
}

@Post("tenant/push/subscriptions")
subscribeTenantWebPush(
  @Headers("authorization") authorization: string | undefined,
  @Body() body: WebPushSubscriptionInput
) {
  const user = this.requireRole(authorization, ["TENANT"]);
  return this.roomlogService.subscribeTenantWebPush(user.id, body);
}

@Delete("tenant/push/subscriptions")
unsubscribeTenantWebPush(
  @Headers("authorization") authorization: string | undefined,
  @Body() body: WebPushSubscriptionDeleteInput
) {
  const user = this.requireRole(authorization, ["TENANT"]);
  return this.roomlogService.unsubscribeTenantWebPush(user.id, body);
}

@Get("tenant/messaging/unread-announcement-count")
getTenantUnreadAnnouncementCount(@Headers("authorization") authorization?: string) {
  const user = this.requireRole(authorization, ["TENANT"]);
  return this.roomlogService.getTenantUnreadAnnouncementCount(user.id);
}
```

- [ ] **Step 4: Forward DELETE bodies and add web API helpers**

Update the tenant BFF method body condition to include DELETE:

```ts
if (method === "POST" || method === "PUT" || method === "PATCH" || method === "DELETE") {
  const body = await request.text();
  if (body) {
    headers["Content-Type"] = "application/json";
    init.body = body;
  }
}
```

Add `tenantMessagingPaths` entries and the server-side unread-count helper:

```ts
export function getUnreadAnnouncementCount(): Promise<UnreadAnnouncementCount> {
  return serverFetch(tenantMessagingPaths.unreadAnnouncementCount());
}
```

Browser config and subscription requests must use same-origin `/api/tenant/push/*` fetch calls from `web-push-client.ts`, not `serverFetch`, because they originate in client components.

- [ ] **Step 5: Run tests**

Run:

```bash
pnpm --filter api test
pnpm --filter web run test:unit
```

Expected: all API and web unit tests PASS.

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/roomlog/roomlog.service.ts apps/api/src/roomlog/roomlog.controller.ts apps/api/src/roomlog/roomlog.service.spec.ts apps/web/src/app/api/tenant/'[...path]'/route.ts apps/web/src/lib/messaging-api.ts apps/web/src/lib/messaging-api.spec.ts
git commit -m "feat(push): expose tenant subscription and unread APIs"
```

---

### Task 7: Service Worker Banner, Deep Link, and Badge

**Files:**
- Modify: `apps/web/public/sw.js`
- Modify: `apps/web/src/app/pwa-register.spec.ts`
- Modify: `apps/web/src/app/manifest.ts`

**Interfaces:**
- Consumes: `AnnouncementPushPayload`.
- Produces: background notification display, deep linking, and background badge synchronization.

- [ ] **Step 1: Write failing service-worker contract tests**

Extend `pwa-register.spec.ts`:

```ts
test("shows announcement pushes, updates the badge, and deep-links on click", () => {
  assert.match(serviceWorkerSource, /addEventListener\\("push"/);
  assert.match(serviceWorkerSource, /showNotification/);
  assert.match(serviceWorkerSource, /setAppBadge/);
  assert.match(serviceWorkerSource, /clearAppBadge/);
  assert.match(serviceWorkerSource, /addEventListener\\("notificationclick"/);
  assert.match(serviceWorkerSource, /clients\\.openWindow/);
  assert.match(serviceWorkerSource, /\\/tenant\\/messaging\\/02/);
});
```

Add a manifest source assertion for `id: "/"`.

- [ ] **Step 2: Run the focused test to confirm failure**

Run: `pnpm --filter web exec node --test -r ts-node/register src/app/pwa-register.spec.ts`

Expected: FAIL because push and badge handlers do not exist.

- [ ] **Step 3: Add safe payload parsing and push handling**

Add to `sw.js`:

```js
const ANNOUNCEMENT_LIST_URL = "/tenant/messaging/02";

function notificationPayload(event) {
  try {
    const value = event.data?.json();
    if (value?.type === "announcement" && typeof value.announcementId === "string") {
      return value;
    }
  } catch {}
  return {
    type: "announcement",
    announcementId: "unknown",
    title: "새 공지",
    body: "룸로그에서 새 공지를 확인해 주세요.",
    url: ANNOUNCEMENT_LIST_URL,
    unreadCount: 0
  };
}

async function syncAppBadge(count) {
  if (!("setAppBadge" in self.navigator)) return;
  if (Number.isFinite(count) && count > 0) {
    await self.navigator.setAppBadge(count);
  } else if ("clearAppBadge" in self.navigator) {
    await self.navigator.clearAppBadge();
  }
}

self.addEventListener("push", (event) => {
  const payload = notificationPayload(event);
  event.waitUntil(Promise.all([
    self.registration.showNotification(payload.title || "새 공지", {
      body: payload.body || "룸로그에서 새 공지를 확인해 주세요.",
      icon: "/icon-192.png",
      tag: `announcement:${payload.announcementId}`,
      data: { url: payload.url || ANNOUNCEMENT_LIST_URL }
    }),
    syncAppBadge(Number(payload.unreadCount))
  ]));
});
```

- [ ] **Step 4: Add click handling**

```js
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || ANNOUNCEMENT_LIST_URL, self.location.origin);
  if (target.origin !== self.location.origin) target.pathname = ANNOUNCEMENT_LIST_URL;

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (clients) => {
      const client = clients[0];
      if (client) {
        await client.navigate(target.href);
        return client.focus();
      }
      return self.clients.openWindow(target.href);
    })
  );
});
```

Bump `CACHE_NAME` from `jibwoojibju-homes-v4` to `jibwoojibju-homes-v5`. Add `id: "/"` next to `start_url` in the manifest.

- [ ] **Step 5: Run service-worker and web tests**

Run:

```bash
pnpm --filter web exec node --test -r ts-node/register src/app/pwa-register.spec.ts
pnpm --filter web test
```

Expected: contract test and complete web suite PASS.

- [ ] **Step 6: Commit**

```bash
git add apps/web/public/sw.js apps/web/src/app/pwa-register.spec.ts apps/web/src/app/manifest.ts
git commit -m "feat(pwa): show announcement push banners and badges"
```

---

### Task 8: Tenant Permission UI, Foreground Sync, and Logout Cleanup

**Files:**
- Create: `apps/web/src/lib/web-push-client.ts`
- Create: `apps/web/src/lib/web-push-client.spec.ts`
- Create: `apps/web/src/app/tenant/home/05/push-notification-state.ts`
- Create: `apps/web/src/app/tenant/home/05/push-notification-state.spec.ts`
- Create: `apps/web/src/app/tenant/home/05/PushNotificationSetting.tsx`
- Create: `apps/web/src/app/tenant/TenantBadgeSync.tsx`
- Create: `apps/web/src/app/tenant/home/05/TenantLogoutButton.tsx`
- Modify: `apps/web/src/app/tenant/home/05/page.tsx`
- Modify: `apps/web/src/app/tenant/layout.tsx`
- Modify: `apps/web/src/app/tenant/messaging/02/AnnouncementDetailDialog.tsx`
- Modify: `apps/web/src/lib/home-api.ts`

**Interfaces:**
- Consumes: same-origin tenant push APIs and `UnreadAnnouncementCount`.
- Produces: explicit opt-in UI, badge reconciliation, and logout cleanup.

- [ ] **Step 1: Write failing pure helper/state tests**

Test URL-safe VAPID conversion:

```ts
assert.deepEqual(
  [...urlBase64ToUint8Array("AQIDBA")],
  [1, 2, 3, 4]
);
```

Test UI states:

```ts
assert.deepEqual(
  notificationSettingState({ supported: false, permission: "default", subscribed: false }),
  { kind: "unsupported", label: "이 기기에서는 앱 푸시를 지원하지 않습니다.", action: null }
);
assert.deepEqual(
  notificationSettingState({ supported: true, permission: "denied", subscribed: false }),
  { kind: "denied", label: "iPhone 설정에서 집우집주 알림을 허용해 주세요.", action: null }
);
assert.equal(
  notificationSettingState({ supported: true, permission: "granted", subscribed: true }).kind,
  "enabled"
);
```

- [ ] **Step 2: Run tests to verify failure**

Run: `pnpm --filter web run test:unit`

Expected: FAIL because helper and state modules are missing.

- [ ] **Step 3: Implement browser helpers**

`web-push-client.ts` must export:

```ts
export const UNREAD_ANNOUNCEMENT_CHANGED = "roomlog:unread-announcement-changed";

export function supportsWebPush() {
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

export async function currentPushSubscription() {
  if (!supportsWebPush()) return null;
  return (await navigator.serviceWorker.ready).pushManager.getSubscription();
}

export async function setApplicationBadge(count: number) {
  if (!("setAppBadge" in navigator)) return;
  if (count > 0) await navigator.setAppBadge(count);
  else if ("clearAppBadge" in navigator) await navigator.clearAppBadge();
}
```

`subscribeToWebPush(publicKey)` must call `Notification.requestPermission()` inside the click path, subscribe with `userVisibleOnly: true`, and POST `subscription.toJSON()` plus `navigator.userAgent` to `/api/tenant/push/subscriptions`.

`unsubscribeFromWebPush()` must DELETE the endpoint through `/api/tenant/push/subscriptions`, then call the browser subscription's `unsubscribe()`.

- [ ] **Step 4: Implement the setting component**

`PushNotificationSetting` must initialize support, permission, and current subscription in `useEffect`. Its click handler must fetch `/api/tenant/push/vapid-public-key`, reject disabled/null config with a visible message, and then subscribe.

Render within the existing Card using only UI tokens:

```tsx
<div>
  <strong>앱 푸시</strong>
  <p role="status">{state.label}</p>
  {state.action === "enable" && (
    <Button type="button" onClick={() => void enable()} disabled={busy}>
      {busy ? "설정 중..." : "알림 받기"}
    </Button>
  )}
</div>
```

Do not call `Notification.requestPermission()` from mount or effect.

- [ ] **Step 5: Implement global badge synchronization**

`TenantBadgeSync` must fetch `/api/tenant/messaging/unread-announcement-count` on mount, on `window.focus`, when `document.visibilityState` becomes `visible`, and on `UNREAD_ANNOUNCEMENT_CHANGED`. It must call `setApplicationBadge(count)` and silently ignore 401/unsupported cases.

Mount `<TenantBadgeSync />` in `apps/web/src/app/tenant/layout.tsx`.

After a successful read/confirm response in `AnnouncementDetailDialog`, dispatch:

```ts
window.dispatchEvent(new Event(UNREAD_ANNOUNCEMENT_CHANGED));
```

- [ ] **Step 6: Replace hard-coded settings and logout**

Replace `<SettingRow label="앱 푸시" value="켜짐" />` with `<PushNotificationSetting />`.

`TenantLogoutButton` must:

1. call `unsubscribeFromWebPush()`;
2. call `setApplicationBadge(0)`;
3. POST `/api/auth/logout`;
4. navigate to `/tenant/login`;
5. still log out if unsubscribe fails.

Replace the inactive logout Button with this component.

- [ ] **Step 7: Connect the tenant home count**

Update `getHomeSummary()` to request the actual count alongside user and tickets:

```ts
const [user, tickets, unreadAnnouncements] = await Promise.all([
  sessionUser ? Promise.resolve(sessionUser) : getUser(),
  listTickets(),
  getUnreadAnnouncementCount().catch(() => ({ count: 0 }))
]);
```

Return `unreadAnnouncements: unreadAnnouncements.count`. Keep `unreadThreads: 0` until the separate messaging count is implemented.

- [ ] **Step 8: Run web tests**

Run:

```bash
pnpm --filter web run test:unit
pnpm --filter web build
```

Expected: all unit tests PASS and Next production build exits `0`.

- [ ] **Step 9: Commit**

```bash
git add apps/web/src/lib/web-push-client.ts apps/web/src/lib/web-push-client.spec.ts apps/web/src/app/tenant/home/05/push-notification-state.ts apps/web/src/app/tenant/home/05/push-notification-state.spec.ts apps/web/src/app/tenant/home/05/PushNotificationSetting.tsx apps/web/src/app/tenant/TenantBadgeSync.tsx apps/web/src/app/tenant/home/05/TenantLogoutButton.tsx apps/web/src/app/tenant/home/05/page.tsx apps/web/src/app/tenant/layout.tsx apps/web/src/app/tenant/messaging/02/AnnouncementDetailDialog.tsx apps/web/src/lib/home-api.ts
git commit -m "feat(tenant): add push opt-in and badge synchronization"
```

---

### Task 9: Environment, Deployment, and End-to-End Verification

**Files:**
- Modify: `.env.example`
- Modify: `.github/workflows/deploy.yml`
- Modify: `scripts/verify.sh` only if verification exposes an ordering gap
- Test: complete repository and physical iPhone 17e

**Interfaces:**
- Consumes: completed web and API push slice.
- Produces: deployable configuration and verified production behavior.

- [ ] **Step 1: Document environment variables**

Add:

```dotenv
# Standard Web Push VAPID (server only except the public key returned by the authenticated API)
WEB_PUSH_VAPID_SUBJECT=https://woo-zu.com
WEB_PUSH_VAPID_PUBLIC_KEY=
WEB_PUSH_VAPID_PRIVATE_KEY=
```

Add all three names to the deploy workflow's `PROD_ENV` preserved-key expression so they reach the API container. Do not print their values.

- [ ] **Step 2: Generate the production key pair once**

Run locally in a protected shell:

```bash
pnpm --filter api exec web-push generate-vapid-keys
```

Expected: one public/private URL-safe Base64 key pair. Put the values only in the production secret environment used by the deploy workflow. Do not add generated values to any file or command transcript committed to Git.

- [ ] **Step 3: Run focused suites**

Run:

```bash
pnpm --filter @roomlog/types build
pnpm test:api
pnpm test:web
```

Expected: all three commands exit `0`; DB-dependent tests run when `roomlog-postgres` is available.

- [ ] **Step 4: Run repository verification**

Run: `bash scripts/verify.sh`

Expected: types, UI, web, API builds and API smoke tests all PASS.

- [ ] **Step 5: Rebuild the standard Docker services**

Run:

```bash
docker compose up -d --build api web
docker compose logs --tail=100 api web
```

Expected: both containers are healthy/running; API logs show Web Push enabled once and contain no VAPID private key or subscription endpoint.

- [ ] **Step 6: Verify through production HTTPS**

After deployment, run:

```bash
curl -fsS https://woo-zu.com/manifest.webmanifest
curl -fsS https://woo-zu.com/sw.js
```

Expected: manifest contains `"id":"/"` and the service worker contains `push`, `notificationclick`, and badge handlers.

- [ ] **Step 7: Perform iPhone 17e acceptance test**

On the installed Home Screen app:

1. Open `/tenant/home/05` and tap `알림 받기`.
2. Accept the iOS notification prompt.
3. Background the app and send a targeted manager-AI announcement.
4. Confirm Lock Screen, Notification Center, and top banner appearance.
5. Confirm the Home Screen badge equals the unread announcement count.
6. Tap the banner and confirm `/tenant/messaging/02/<announcementId>` opens.
7. Mark the announcement read and confirm the badge decreases, clearing at zero.
8. Close the app fully, send another notice, and repeat banner/badge checks.
9. Log out and confirm the device subscription is disabled and the badge is clear.

- [ ] **Step 8: Commit operational configuration**

```bash
git add .env.example .github/workflows/deploy.yml scripts/verify.sh
git commit -m "chore(push): configure VAPID deployment"
```

Do not stage `scripts/verify.sh` if it did not need modification.

---

## Final Review Gate

- [ ] Run `git status --short` and confirm only intended feature changes remain.
- [ ] Run `git log --oneline -10` and confirm each task has a focused commit.
- [ ] Confirm no VAPID private key or real subscription endpoint appears in `git diff`, tracked files, test snapshots, or logs.
- [ ] Confirm manual and AI announcements each create push deliveries exactly once.
- [ ] Confirm a missing/expired subscription never changes the in-app announcement state.
- [ ] Confirm the server unread count, in-app bell count, and iOS badge use the same unread-announcement definition.
- [ ] Use `superpowers:verification-before-completion` before reporting implementation complete.
