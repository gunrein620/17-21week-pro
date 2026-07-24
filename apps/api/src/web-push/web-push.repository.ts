import type {
  AnnouncementPushPayload,
  AnnouncementPushTarget,
  WebPushSubscriptionInput
} from "@roomlog/types";

export const WEB_PUSH_REPOSITORY = Symbol("WEB_PUSH_REPOSITORY");

export class WebPushSubscriptionOwnershipError extends Error {
  constructor() {
    super("Web Push endpoint belongs to another user.");
    this.name = "WebPushSubscriptionOwnershipError";
  }
}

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
  reschedule(
    deliveryId: string,
    lockToken: string,
    availableAt: Date,
    error: string
  ): Promise<void>;
  markFailed(deliveryId: string, lockToken: string, error: string): Promise<void>;
  disableExpiredSubscription(
    subscriptionId: string,
    deliveryId: string,
    lockToken: string,
    error: string
  ): Promise<void>;
  close?(): Promise<void>;
}
