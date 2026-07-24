import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { notificationSettingState } from "./push-notification-state";

describe("tenant push notification setting state", () => {
  it("explains unsupported and denied states without a dead action", () => {
    assert.deepEqual(
      notificationSettingState({
        supported: false,
        permission: "default",
        subscribed: false
      }),
      {
        kind: "unsupported",
        label: "이 기기에서는 앱 푸시를 지원하지 않습니다.",
        action: null
      }
    );
    assert.deepEqual(
      notificationSettingState({
        supported: true,
        permission: "denied",
        subscribed: false
      }),
      {
        kind: "denied",
        label: "iPhone 설정에서 집우집주 알림을 허용해 주세요.",
        action: null
      }
    );
  });

  it("shows the enabled state only for a granted active subscription", () => {
    assert.equal(
      notificationSettingState({
        supported: true,
        permission: "granted",
        subscribed: true
      }).kind,
      "enabled"
    );
  });
});
