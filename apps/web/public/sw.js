const CACHE_NAME = "jibwoojibju-homes-v5";
const ANNOUNCEMENT_LIST_URL = "/tenant/messaging/02";
const APP_SHELL = [
  "/",
  "/icon.svg",
  "/icon-192.png",
  "/icon-512.png",
  "/apple-touch-icon.png",
  "/login-main.png",
  "/listing-studio.jpg",
  "/listing-bedroom.jpg",
  "/listing-loft.jpg",
  "/listing-building.jpg"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

function notificationPayload(event) {
  try {
    const value = event.data?.json();
    if (value?.type === "announcement" && typeof value.announcementId === "string") {
      return value;
    }
  } catch {
    // 손상된 payload도 사용자에게 안전한 기본 공지로 표시한다.
  }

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

async function currentUnreadCount(fallback) {
  try {
    const response = await fetch(
      "/api/tenant/messaging/unread-announcement-count",
      { cache: "no-store", credentials: "include" }
    );
    if (response.ok) {
      const result = await response.json();
      const count = Number(result?.count);
      if (Number.isFinite(count) && count >= 0) return count;
    }
  } catch {
    // 오프라인에서는 발송 시점 payload를 사용하고 다음 앱 활성화 때 다시 맞춘다.
  }
  return fallback;
}

self.addEventListener("push", (event) => {
  const payload = notificationPayload(event);

  event.waitUntil(
    Promise.all([
      self.registration.showNotification(payload.title || "새 공지", {
        body: payload.body || "룸로그에서 새 공지를 확인해 주세요.",
        icon: "/icon-192.png",
        badge: "/icon-192.png",
        tag: `announcement:${payload.announcementId}`,
        data: { url: payload.url || ANNOUNCEMENT_LIST_URL }
      }),
      currentUnreadCount(Number(payload.unreadCount)).then(syncAppBadge)
    ])
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(
    event.notification.data?.url || ANNOUNCEMENT_LIST_URL,
    self.location.origin
  );
  if (target.origin !== self.location.origin) {
    target.href = new URL(ANNOUNCEMENT_LIST_URL, self.location.origin).href;
  }

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then(async (windowClients) => {
        const client = windowClients[0];
        if (client) {
          await client.navigate(target.href);
          return client.focus();
        }
        return self.clients.openWindow(target.href);
      })
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (
    request.method !== "GET" ||
    url.origin !== self.location.origin ||
    request.mode === "navigate" ||
    url.pathname.startsWith("/_next/") ||
    // API는 동적 데이터(매물 목록·인증 등) — 항상 네트워크로. 여기서 캐시-우선으로 잡으면
    // fetch의 cache:"no-store"까지 무력화되어 "새로고침해야만 최신이 보이는" 문제가 생긴다.
    url.pathname.startsWith("/api/") ||
    // 3D 편집기는 매물 등록으로부터 전달받는 요청 ID와 서버 허용 도메인 설정을 매번 새로 읽어야 한다.
    // 이 경로를 캐시 우선으로 처리하면 이전 integration-config가 남아 저장 연결이 막힐 수 있다.
    url.pathname === "/floor-plan-3d/mitunet" ||
    url.pathname.startsWith("/floor-plan-3d/mitunet-api/") ||
    // 가구 카탈로그에는 제품명·이미지 URL이 포함되므로, 배포 뒤에도 이전 JSON을 재사용하면 안 된다.
    url.pathname.startsWith("/floor-plan-3d/furniture-assets/")
  ) {
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) {
        return cached;
      }

      return fetch(request)
        .then((response) => {
          const copy = response.clone();

          if (response.ok) {
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }

          return response;
        })
        .catch(() => caches.match("/"));
    })
  );
});
