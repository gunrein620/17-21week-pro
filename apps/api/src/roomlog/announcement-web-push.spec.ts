import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import type { AnnouncementPushTarget } from "@roomlog/types";
import type { WebPushCoordinator } from "../web-push/web-push.coordinator";
import { RoomlogService } from "./roomlog.service";

class FakeWebPushCoordinator {
  enqueued: AnnouncementPushTarget[][] = [];

  configView() {
    return { enabled: true, publicKey: "public" };
  }

  async enqueue(targets: readonly AnnouncementPushTarget[]) {
    this.enqueued.push([...targets]);
    return targets.length;
  }
}

function serviceFixture() {
  const webPush = new FakeWebPushCoordinator();
  const service = new RoomlogService(
    { seedDemoData: true },
    undefined,
    webPush as unknown as WebPushCoordinator
  );
  return { service, webPush };
}

describe("announcement Web Push bridge", () => {
  it("enqueues a localized target with the server unread total after manual send", async () => {
    const { service, webPush } = serviceFixture();
    const draft = service.createManagerAnnouncementDraft("landlord-demo", {
      category: "life",
      scope: "building",
      targetLabel: "정글빌라 전체",
      title: "점검 안내",
      body: "오늘 점검합니다.",
      translations: []
    });

    const result = await service.sendManagerAnnouncementDraft(
      "landlord-demo",
      draft.id
    );
    const target = webPush.enqueued[0][0];

    assert.equal(target.tenantId, "tenant-demo");
    assert.deepEqual(target.payload, {
      type: "announcement",
      announcementId: result.announcementId,
      title: "점검 안내",
      body: "오늘 점검합니다.",
      url: `/tenant/messaging/02/${result.announcementId}`,
      category: "life",
      unreadCount: 2,
      sentAt: result.sentAt
    });
  });

  it("uses the same enqueue path after an AI assistant announcement", async () => {
    const { service, webPush } = serviceFixture();

    const result = await service.runManagerAgentCommand("landlord-demo", {
      command: "messaging.send_announcement",
      target: "전체",
      title: "AI 점검 안내",
      body: "AI 비서가 작성한 점검 공지입니다."
    });

    assert.equal(result.status, "executed");
    assert.equal(webPush.enqueued.length, 1);
    assert.equal(webPush.enqueued[0][0].payload.title, "AI 점검 안내");
  });

  it("keeps the announcement successful when push enqueue fails", async () => {
    const webPush = new FakeWebPushCoordinator();
    webPush.enqueue = async () => {
      throw new Error("push queue unavailable");
    };
    const service = new RoomlogService(
      { seedDemoData: true },
      undefined,
      webPush as unknown as WebPushCoordinator
    );
    (service as unknown as { logger: { error(): void } }).logger = {
      error() {}
    };
    const draft = service.createManagerAnnouncementDraft("landlord-demo", {
      category: "life",
      scope: "building",
      targetLabel: "정글빌라 전체",
      title: "저장 우선 공지",
      body: "푸시 장애에도 앱 공지는 저장됩니다.",
      translations: []
    });

    const result = await service.sendManagerAnnouncementDraft(
      "landlord-demo",
      draft.id
    );

    assert.equal(
      service.getTenantMessagingAnnouncement("tenant-demo", result.announcementId).title,
      "저장 우선 공지"
    );
  });
});
