export interface NotificationSettingInput {
  supported: boolean;
  permission: NotificationPermission;
  subscribed: boolean;
}

export type NotificationSettingState = {
  kind: "unsupported" | "denied" | "enabled" | "disabled";
  label: string;
  action: "enable" | null;
};

export function notificationSettingState(
  input: NotificationSettingInput
): NotificationSettingState {
  if (!input.supported) {
    return {
      kind: "unsupported",
      label: "이 기기에서는 앱 푸시를 지원하지 않습니다.",
      action: null
    };
  }
  if (input.permission === "denied") {
    return {
      kind: "denied",
      label: "iPhone 설정에서 집우집주 알림을 허용해 주세요.",
      action: null
    };
  }
  if (input.permission === "granted" && input.subscribed) {
    return {
      kind: "enabled",
      label: "새 공지를 휴대폰 배너와 앱 아이콘 숫자로 알려드려요.",
      action: null
    };
  }
  return {
    kind: "disabled",
    label: "새 공지를 놓치지 않도록 앱 푸시를 켜 주세요.",
    action: "enable"
  };
}
