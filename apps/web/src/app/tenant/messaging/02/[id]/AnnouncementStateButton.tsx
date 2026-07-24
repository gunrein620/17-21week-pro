"use client";

import { Button } from "@roomlog/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { UNREAD_ANNOUNCEMENT_CHANGED } from "@/lib/web-push-client";

export function AnnouncementStateButton({
  announcementId,
  confirmRequired,
  initialComplete
}: {
  announcementId: string;
  confirmRequired: boolean;
  initialComplete: boolean;
}) {
  const router = useRouter();
  const [complete, setComplete] = useState(initialComplete);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function update() {
    if (busy || complete) return;
    setBusy(true);
    setError("");
    const intent = confirmRequired ? "confirm" : "read";
    try {
      const response = await fetch(
        `/api/tenant/messaging/announcements/${encodeURIComponent(announcementId)}/${intent}`,
        { method: "POST" }
      );
      if (!response.ok) throw new Error("공지 상태를 변경하지 못했습니다.");
      setComplete(true);
      window.dispatchEvent(new Event(UNREAD_ANNOUNCEMENT_CHANGED));
      router.refresh();
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "공지 상태를 변경하지 못했습니다."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: "grid", gap: "var(--space-xs)" }}>
      <Button
        type="button"
        fullWidth
        disabled={busy || complete}
        onClick={() => void update()}
      >
        {busy
          ? "처리 중..."
          : complete
            ? confirmRequired
              ? "확인 완료"
              : "읽음 완료"
            : confirmRequired
              ? "확인"
              : "읽음"}
      </Button>
      {error ? (
        <span
          role="alert"
          style={{ color: "var(--error)", fontSize: "var(--fs-caption)" }}
        >
          {error}
        </span>
      ) : null}
    </div>
  );
}
