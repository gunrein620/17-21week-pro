"use client";

import type { WebPushPublicConfig } from "@roomlog/types";
import { Button } from "@roomlog/ui";
import { useEffect, useState } from "react";
import {
  currentPushSubscription,
  fetchWebPushConfig,
  subscribeToWebPush,
  supportsWebPush,
  UNREAD_ANNOUNCEMENT_CHANGED
} from "@/lib/web-push-client";
import {
  notificationSettingState,
  type NotificationSettingInput
} from "@/app/tenant/home/05/push-notification-state";

const initial: NotificationSettingInput = {
  supported: true,
  permission: "default",
  subscribed: false
};

export function TenantPushNotificationSetting() {
  const [status, setStatus] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [config, setConfig] = useState<WebPushPublicConfig | null>(null);
  const [configLoading, setConfigLoading] = useState(true);

  async function loadConfig() {
    setConfigLoading(true);
    try {
      const loaded = await fetchWebPushConfig();
      setConfig(loaded);
      setError("");
      return loaded;
    } catch (caught) {
      setConfig(null);
      setError(
        caught instanceof Error
          ? caught.message
          : "앱 푸시 설정을 불러오지 못했습니다."
      );
      return null;
    } finally {
      setConfigLoading(false);
    }
  }

  useEffect(() => {
    void loadConfig();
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
    if (!config) {
      await loadConfig();
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (!config.enabled || !config.publicKey) {
        throw new Error("현재 앱 푸시가 준비되지 않았습니다.");
      }
      await subscribeToWebPush(config.publicKey);
      setStatus({
        supported: true,
        permission: Notification.permission,
        subscribed: true
      });
      window.dispatchEvent(new Event(UNREAD_ANNOUNCEMENT_CHANGED));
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
        <Button
          type="button"
          onClick={() => void enable()}
          disabled={busy || configLoading}
        >
          {busy
            ? "설정 중..."
            : configLoading
              ? "준비 중..."
              : config
                ? "알림 받기"
                : "다시 시도"}
        </Button>
      ) : null}
    </div>
  );
}
