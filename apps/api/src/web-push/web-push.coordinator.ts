import {
  BadRequestException,
  ServiceUnavailableException
} from "@nestjs/common";
import type {
  AnnouncementPushTarget,
  WebPushPublicConfig,
  WebPushSubscriptionDeleteInput,
  WebPushSubscriptionInput
} from "@roomlog/types";
import type { WebPushRepository } from "./web-push.repository";
import type { WebPushConfig } from "./web-push.sender";

export const WEB_PUSH_COORDINATOR = Symbol("WEB_PUSH_COORDINATOR");

export class WebPushCoordinator {
  constructor(
    private readonly repository: WebPushRepository,
    private readonly config: WebPushConfig | null
  ) {}

  configView(): WebPushPublicConfig {
    return {
      enabled: Boolean(this.config),
      publicKey: this.config?.publicKey ?? null
    };
  }

  async subscribe(
    userId: string,
    input: WebPushSubscriptionInput
  ): Promise<{ subscribed: true }> {
    if (!this.config) {
      throw new ServiceUnavailableException("앱 푸시가 설정되지 않았습니다.");
    }

    let endpoint: URL;
    try {
      endpoint = new URL(input.endpoint);
    } catch {
      throw new BadRequestException("푸시 구독 정보가 올바르지 않습니다.");
    }
    if (
      endpoint.protocol !== "https:" ||
      !input.keys?.p256dh?.trim() ||
      !input.keys?.auth?.trim()
    ) {
      throw new BadRequestException("푸시 구독 정보가 올바르지 않습니다.");
    }

    await this.repository.upsertSubscription(userId, input);
    return { subscribed: true };
  }

  async unsubscribe(
    userId: string,
    input: WebPushSubscriptionDeleteInput
  ): Promise<{ unsubscribed: boolean }> {
    if (!input || typeof input.endpoint !== "string" || !input.endpoint.trim()) {
      throw new BadRequestException("해제할 푸시 구독 정보가 필요합니다.");
    }
    return {
      unsubscribed: await this.repository.disableSubscription(
        userId,
        input.endpoint
      )
    };
  }

  enqueue(targets: readonly AnnouncementPushTarget[]): Promise<number> {
    return this.config ? this.repository.enqueue(targets) : Promise.resolve(0);
  }
}
