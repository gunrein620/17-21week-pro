import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const root = process.cwd();
const tenantPageSource = readFileSync(
  join(root, "src/app/my/flows/TenantMyPage.tsx"),
  "utf8",
);
const settingSource = readFileSync(
  join(root, "src/components/TenantPushNotificationSetting.tsx"),
  "utf8",
);
const badgeSource = readFileSync(
  join(root, "src/components/TenantBadgeSync.tsx"),
  "utf8",
);

test("the real tenant my page exposes push opt-in and synchronizes the app badge", () => {
  assert.match(tenantPageSource, /TenantPushNotificationSetting/);
  assert.match(tenantPageSource, /<TenantBadgeSync\s*\/>/);
  assert.match(tenantPageSource, /<TenantPushNotificationSetting\s*\/>/);
  assert.match(tenantPageSource, /tenant-push-notification-card/);

  const paymentCardIndex = tenantPageSource.indexOf('id="monthly-payment"');
  const pushCardIndex = tenantPageSource.indexOf(
    'className="tenant-push-notification-card"',
  );
  const assistantButtonIndex = tenantPageSource.indexOf(
    'className="tenant-ai-assist-button"',
  );
  assert.ok(paymentCardIndex < pushCardIndex);
  assert.ok(pushCardIndex < assistantButtonIndex);
});

test("enabling push immediately requests an unread badge refresh", () => {
  assert.match(settingSource, /subscribeToWebPush/);
  assert.match(settingSource, /UNREAD_ANNOUNCEMENT_CHANGED/);
  assert.match(
    settingSource,
    /dispatchEvent\(new Event\(UNREAD_ANNOUNCEMENT_CHANGED\)\)/,
  );
  assert.match(badgeSource, /setApplicationBadge/);
  assert.match(badgeSource, /UNREAD_ANNOUNCEMENT_CHANGED/);
});
