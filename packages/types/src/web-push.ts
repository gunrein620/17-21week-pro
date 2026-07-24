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
