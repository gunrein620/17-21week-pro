"use client";

import { Button } from "@roomlog/ui";
import { useEffect, useState } from "react";
import {
  currentPushSubscription,
  fetchWebPushConfig,
  subscribeToWebPush,
  supportsWebPush
} from "@/lib/web-push-client";
import {
  notificationSettingState,
  type NotificationSettingInput
} from "./push-notification-state";

const initial: NotificationSettingInput = {
  supported: true,
  permission: "default",
  subscribed: false
};

export function PushNotificationSetting() {
  const [status, setStatus] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const supported = supportsWebPush();
    if (!supported) {
      setStatus({ supported: false, permission: "default", subscribed: false });
      return;
    }
    void currentPushSubscription().then((subscription) => {
      setStatus({
        supported: true,
        permission: Notification.permission,
        subscribed: Boolean(subscription)
      });
    });
  }, []);

  const state = notificationSettingState(status);

  async function enable() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const config = await fetchWebPushConfig();
      if (!config.enabled || !config.publicKey) {
        throw new Error("현재 앱 푸시가 준비되지 않았습니다.");
      }
      await subscribeToWebPush(config.publicKey);
      setStatus({
        supported: true,
        permission: Notification.permission,
        subscribed: true
      });
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "앱 푸시를 설정하지 못했습니다."
      );
      if (supportsWebPush()) {
        setStatus((current) => ({
          ...current,
          permission: Notification.permission
        }));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: "grid", gap: "var(--space-sm)" }}>
      <strong style={{ fontSize: "var(--fs-body)" }}>앱 푸시</strong>
      <p
        role="status"
        style={{
          margin: 0,
          color: "var(--on-surface-variant)",
          fontSize: "var(--fs-caption)",
          lineHeight: "var(--lh-body)"
        }}
      >
        {error || state.label}
      </p>
      {state.action === "enable" ? (
        <Button type="button" onClick={() => void enable()} disabled={busy}>
          {busy ? "설정 중..." : "알림 받기"}
        </Button>
      ) : null}
    </div>
  );
}
