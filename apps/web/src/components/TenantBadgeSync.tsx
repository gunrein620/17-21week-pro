"use client";

import type { UnreadAnnouncementCount } from "@roomlog/types";
import { useEffect } from "react";
import {
  setApplicationBadge,
  UNREAD_ANNOUNCEMENT_CHANGED
} from "@/lib/web-push-client";

export function TenantBadgeSync() {
  useEffect(() => {
    async function sync() {
      try {
        const response = await fetch(
          "/api/tenant/messaging/unread-announcement-count",
          { cache: "no-store" }
        );
        if (!response.ok) return;
        const result = (await response.json()) as UnreadAnnouncementCount;
        await setApplicationBadge(result.count);
      } catch {
        // 배지는 보조 기능이므로 네트워크·브라우저 미지원 오류를 화면에 노출하지 않는다.
      }
    }

    function syncWhenVisible() {
      if (document.visibilityState === "visible") void sync();
    }

    void sync();
    window.addEventListener("focus", sync);
    window.addEventListener(UNREAD_ANNOUNCEMENT_CHANGED, sync);
    document.addEventListener("visibilitychange", syncWhenVisible);
    return () => {
      window.removeEventListener("focus", sync);
      window.removeEventListener(UNREAD_ANNOUNCEMENT_CHANGED, sync);
      document.removeEventListener("visibilitychange", syncWhenVisible);
    };
  }, []);

  return null;
}
