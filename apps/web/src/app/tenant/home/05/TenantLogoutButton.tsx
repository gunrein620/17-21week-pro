"use client";

import { Button } from "@roomlog/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  setApplicationBadge,
  unsubscribeFromWebPush
} from "@/lib/web-push-client";

export function TenantLogoutButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function logout() {
    if (busy) return;
    setBusy(true);
    setError("");

    await unsubscribeFromWebPush().catch(() => false);
    await setApplicationBadge(0).catch(() => undefined);

    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) throw new Error("logout_failed");
      router.replace("/tenant/login");
      router.refresh();
    } catch {
      setError("로그아웃하지 못했습니다. 다시 시도해 주세요.");
      setBusy(false);
    }
  }

  return (
    <div style={{ display: "grid", gap: "var(--space-xs)" }}>
      <Button
        type="button"
        variant="ghost"
        fullWidth
        disabled={busy}
        onClick={() => void logout()}
      >
        {busy ? "로그아웃 중..." : "로그아웃"}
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
