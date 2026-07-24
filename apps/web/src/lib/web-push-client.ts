import type { WebPushPublicConfig } from "@roomlog/types";

export const UNREAD_ANNOUNCEMENT_CHANGED =
  "roomlog:unread-announcement-changed";

function requireOk(response: Response, fallback: string) {
  if (response.ok) return response;
  throw new Error(fallback);
}

export function urlBase64ToUint8Array(value: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, "+").replace(/_/g, "/");
  const decoded = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(decoded.length));
  for (let index = 0; index < decoded.length; index += 1) {
    bytes[index] = decoded.charCodeAt(index);
  }
  return bytes;
}

export function supportsWebPush(): boolean {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

export async function currentPushSubscription(): Promise<PushSubscription | null> {
  if (!supportsWebPush()) return null;
  return (await navigator.serviceWorker.ready).pushManager.getSubscription();
}

export async function fetchWebPushConfig(): Promise<WebPushPublicConfig> {
  const response = requireOk(
    await fetch("/api/tenant/push/vapid-public-key", { cache: "no-store" }),
    "앱 푸시 설정을 불러오지 못했습니다."
  );
  return (await response.json()) as WebPushPublicConfig;
}

async function savePushSubscription(
  subscription: PushSubscription
): Promise<Response> {
  const serialized = subscription.toJSON();
  return fetch("/api/tenant/push/subscriptions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      endpoint: subscription.endpoint,
      expirationTime: subscription.expirationTime,
      keys: serialized.keys,
      userAgent: navigator.userAgent
    })
  });
}

export async function subscribeToWebPush(
  publicKey: string
): Promise<PushSubscription> {
  if (!supportsWebPush()) {
    throw new Error("이 기기에서는 앱 푸시를 지원하지 않습니다.");
  }

  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    throw new Error("알림 권한이 허용되지 않았습니다.");
  }

  const registration = await navigator.serviceWorker.ready;
  const existing = await registration.pushManager.getSubscription();
  let subscription =
    existing ??
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey)
    }));
  let response = await savePushSubscription(subscription);
  if (response.status === 409 && existing) {
    await existing.unsubscribe();
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey)
    });
    response = await savePushSubscription(subscription);
  }
  requireOk(response, "앱 푸시 구독을 저장하지 못했습니다.");

  return subscription;
}

export async function unsubscribeFromWebPush(): Promise<boolean> {
  const subscription = await currentPushSubscription();
  if (!subscription) return false;

  let serverFailure: unknown;
  let locallyUnsubscribed = false;
  try {
    requireOk(
      await fetch("/api/tenant/push/subscriptions", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint: subscription.endpoint })
      }),
      "앱 푸시 구독을 해제하지 못했습니다."
    );
  } catch (error) {
    serverFailure = error;
  } finally {
    locallyUnsubscribed = await subscription.unsubscribe();
  }

  if (serverFailure) throw serverFailure;
  return locallyUnsubscribed;
}

export async function setApplicationBadge(count: number): Promise<void> {
  if (typeof navigator === "undefined" || !("setAppBadge" in navigator)) return;

  if (count > 0) {
    await navigator.setAppBadge(count);
  } else if ("clearAppBadge" in navigator) {
    await navigator.clearAppBadge();
  }
}
