import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import type {
  ClaimedWebPushDelivery,
  WebPushRepository
} from "./web-push.repository";
import type { WebPushSender } from "./web-push.sender";
import { WebPushWorker } from "./web-push.worker";

const NOW = new Date("2026-07-24T00:00:00.000Z");

function delivery(attemptCount = 1, suffix = "1"): ClaimedWebPushDelivery {
  return {
    id: `delivery-${suffix}`,
    lockToken: `lock-${suffix}`,
    attemptCount,
    payload: {
      type: "announcement",
      announcementId: "mann-1",
      title: "점검 안내",
      body: "오늘 점검합니다.",
      url: "/tenant/messaging/02/mann-1",
      category: "life",
      unreadCount: 1,
      sentAt: NOW.toISOString()
    },
    subscription: {
      id: `subscription-${suffix}`,
      endpoint: "https://push.example/subscription-secret",
      expirationTime: null,
      keys: { p256dh: "p256dh-secret", auth: "auth-secret" }
    }
  };
}

class FakeRepository implements WebPushRepository {
  claimed: ClaimedWebPushDelivery[] = [delivery()];
  delivered: string[] = [];
  expired: string[] = [];
  failed: Array<{ id: string; error: string }> = [];
  rescheduled: Array<{ id: string; availableAt: Date; error: string }> = [];

  async upsertSubscription() {}
  async disableSubscription() { return false; }
  async enqueue() { return 0; }
  async claimPending() { return this.claimed; }
  async markDelivered(id: string) { this.delivered.push(id); }
  async reschedule(id: string, _lock: string, availableAt: Date, error: string) {
    this.rescheduled.push({ id, availableAt, error });
  }
  async markFailed(id: string, _lock: string, error: string) {
    this.failed.push({ id, error });
  }
  async disableExpiredSubscription(subscriptionId: string) {
    this.expired.push(subscriptionId);
  }
}

class FakeSender implements WebPushSender {
  error?: Error & { statusCode?: number };
  sent: string[] = [];

  async send(subscription: ClaimedWebPushDelivery["subscription"]) {
    if (this.error) throw this.error;
    this.sent.push(subscription.id);
  }
}

function workerFixture(attemptCount = 1) {
  const repository = new FakeRepository();
  repository.claimed = [delivery(attemptCount)];
  const sender = new FakeSender();
  const worker = new WebPushWorker(repository, sender, () => NOW);
  return { repository, sender, worker };
}

describe("WebPushWorker", () => {
  it("marks accepted sends delivered", async () => {
    const { repository, worker } = workerFixture();
    assert.equal(await worker.dispatchPending(), 1);
    assert.deepEqual(repository.delivered, ["delivery-1"]);
  });

  it("disables subscriptions on 404 or 410 without retry", async () => {
    const { repository, sender, worker } = workerFixture();
    sender.error = Object.assign(new Error("gone"), { statusCode: 410 });

    await worker.dispatchPending();

    assert.deepEqual(repository.expired, ["subscription-1"]);
    assert.equal(repository.rescheduled.length, 0);
  });

  it("retries 429 and 5xx with bounded exponential backoff", async () => {
    const { repository, sender, worker } = workerFixture(2);
    sender.error = Object.assign(new Error("busy"), { statusCode: 503 });

    await worker.dispatchPending();

    assert.equal(
      repository.rescheduled[0].availableAt.toISOString(),
      "2026-07-24T00:00:02.000Z"
    );
  });

  it("fails permanently after eight transient attempts", async () => {
    const { repository, sender, worker } = workerFixture(8);
    sender.error = Object.assign(new Error("busy"), { statusCode: 503 });

    await worker.dispatchPending();

    assert.equal(repository.failed.length, 1);
    assert.equal(repository.rescheduled.length, 0);
  });

  it("never stores subscription secrets in bounded errors", async () => {
    const { repository, sender, worker } = workerFixture();
    sender.error = new Error(
      "endpoint=https://push.example/subscription-secret p256dh-secret auth-secret"
    );

    await worker.dispatchPending();

    assert.doesNotMatch(
      repository.rescheduled[0].error,
      /subscription-secret|p256dh-secret|auth-secret/
    );
  });

  it("starts every claimed send concurrently within the shared lease", async () => {
    const repository = new FakeRepository();
    repository.claimed = [delivery(1, "1"), delivery(1, "2")];
    const started: string[] = [];
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const sender: WebPushSender = {
      async send(subscription) {
        started.push(subscription.id);
        await gate;
      }
    };
    const worker = new WebPushWorker(repository, sender, () => NOW);

    const draining = worker.dispatchPending();
    await Promise.resolve();
    assert.deepEqual(started, ["subscription-1", "subscription-2"]);
    release();
    assert.equal(await draining, 2);
  });
});
