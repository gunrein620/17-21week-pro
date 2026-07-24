import type { AnnouncementPushPayload } from "@roomlog/types";
import webpush = require("web-push");

export interface WebPushConfig {
  subject: string;
  publicKey: string;
  privateKey: string;
}

export interface WebPushSubscriptionView {
  endpoint: string;
  expirationTime: number | null;
  keys: { p256dh: string; auth: string };
}

export interface WebPushSender {
  send(
    subscription: WebPushSubscriptionView,
    payload: AnnouncementPushPayload
  ): Promise<void>;
}

export function loadWebPushConfig(env: NodeJS.ProcessEnv): WebPushConfig | null {
  const subject = env.WEB_PUSH_VAPID_SUBJECT?.trim();
  const publicKey = env.WEB_PUSH_VAPID_PUBLIC_KEY?.trim();
  const privateKey = env.WEB_PUSH_VAPID_PRIVATE_KEY?.trim();
  return subject && publicKey && privateKey
    ? { subject, publicKey, privateKey }
    : null;
}

export class NodeWebPushSender implements WebPushSender {
  constructor(private readonly config: WebPushConfig) {
    webpush.setVapidDetails(config.subject, config.publicKey, config.privateKey);
  }

  async send(
    subscription: WebPushSubscriptionView,
    payload: AnnouncementPushPayload
  ): Promise<void> {
    await webpush.sendNotification(subscription, JSON.stringify(payload), {
      TTL: payload.category === "urgent" ? 86_400 : 21_600,
      urgency: payload.category === "urgent" ? "high" : "normal",
      topic: payload.announcementId.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32),
      timeout: 30_000
    });
  }
}
