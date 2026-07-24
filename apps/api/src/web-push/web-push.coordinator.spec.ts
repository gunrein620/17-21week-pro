import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import {
  BadRequestException,
  ConflictException,
  ServiceUnavailableException
} from "@nestjs/common";
import type {
  AnnouncementPushTarget,
  WebPushSubscriptionInput
} from "@roomlog/types";
import type {
  ClaimedWebPushDelivery,
  WebPushRepository
} from "./web-push.repository";
import { WebPushSubscriptionOwnershipError } from "./web-push.repository";
import type { WebPushConfig } from "./web-push.sender";
import { WebPushCoordinator } from "./web-push.coordinator";

const config: WebPushConfig = {
  subject: "https://woo-zu.com",
  publicKey: "public-key",
  privateKey: "private-key"
};

class FakeRepository implements WebPushRepository {
  upserts: Array<{ userId: string; input: WebPushSubscriptionInput }> = [];
  disabled: Array<{ userId: string; endpoint: string }> = [];
  enqueued: AnnouncementPushTarget[][] = [];

  async upsertSubscription(userId: string, input: WebPushSubscriptionInput) {
    this.upserts.push({ userId, input });
  }
  async disableSubscription(userId: string, endpoint: string) {
    this.disabled.push({ userId, endpoint });
    return true;
  }
  async enqueue(targets: readonly AnnouncementPushTarget[]) {
    this.enqueued.push([...targets]);
    return targets.length;
  }
  async claimPending(): Promise<ClaimedWebPushDelivery[]> { return []; }
  async markDelivered() {}
  async reschedule() {}
  async markFailed() {}
  async disableExpiredSubscription() {}
}

function input(endpoint = "https://push.example/sub"): WebPushSubscriptionInput {
  return {
    endpoint,
    expirationTime: null,
    keys: { p256dh: "p256dh", auth: "auth" },
    userAgent: "iPhone"
  };
}

describe("WebPushCoordinator", () => {
  it("validates and upserts a subscription for the authenticated user", async () => {
    const repository = new FakeRepository();
    const coordinator = new WebPushCoordinator(repository, config);

    assert.deepEqual(await coordinator.subscribe("tenant-demo", input()), {
      subscribed: true
    });
    assert.equal(repository.upserts[0].userId, "tenant-demo");
  });

  it("rejects non-https endpoints and missing keys", async () => {
    const coordinator = new WebPushCoordinator(new FakeRepository(), config);

    await assert.rejects(
      () => coordinator.subscribe("tenant-demo", {
        ...input("http://push.example/sub"),
        keys: { p256dh: "", auth: "" }
      }),
      BadRequestException
    );
  });

  it("does not expose or accept subscriptions without complete VAPID config", async () => {
    const coordinator = new WebPushCoordinator(new FakeRepository(), null);

    assert.deepEqual(coordinator.configView(), {
      enabled: false,
      publicKey: null
    });
    await assert.rejects(
      () => coordinator.subscribe("tenant-demo", input()),
      ServiceUnavailableException
    );
  });

  it("scopes unsubscribe to the authenticated user", async () => {
    const repository = new FakeRepository();
    const coordinator = new WebPushCoordinator(repository, config);

    assert.deepEqual(
      await coordinator.unsubscribe("tenant-demo", { endpoint: input().endpoint }),
      { unsubscribed: true }
    );
    assert.deepEqual(repository.disabled, [{
      userId: "tenant-demo",
      endpoint: input().endpoint
    }]);
  });

  it("requires a new browser endpoint when another account owns the subscription", async () => {
    const repository = new FakeRepository();
    repository.upsertSubscription = async () => {
      throw new WebPushSubscriptionOwnershipError();
    };
    const coordinator = new WebPushCoordinator(repository, config);

    await assert.rejects(
      () => coordinator.subscribe("tenant-demo", input()),
      ConflictException
    );
  });
});
