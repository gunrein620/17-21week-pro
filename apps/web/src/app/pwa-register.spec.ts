import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const specDir = dirname(fileURLToPath(import.meta.url));
const serviceWorkerSource = readFileSync(join(specDir, "../../public/sw.js"), "utf8");
const manifestSource = readFileSync(join(specDir, "manifest.ts"), "utf8");

test("does not cache the live MitUNet editor or its integration API", () => {
  assert.match(serviceWorkerSource, /url\.pathname === "\/floor-plan-3d\/mitunet"/);
  assert.match(serviceWorkerSource, /url\.pathname\.startsWith\("\/floor-plan-3d\/mitunet-api\/"\)/);
});

test("shows announcement pushes, updates the badge, and deep-links on click", () => {
  assert.match(serviceWorkerSource, /addEventListener\("push"/);
  assert.match(serviceWorkerSource, /showNotification/);
  assert.match(serviceWorkerSource, /setAppBadge/);
  assert.match(serviceWorkerSource, /clearAppBadge/);
  assert.match(serviceWorkerSource, /addEventListener\("notificationclick"/);
  assert.match(serviceWorkerSource, /clients\.openWindow/);
  assert.match(serviceWorkerSource, /\/tenant\/messaging\/02/);
  assert.match(
    serviceWorkerSource,
    /\/api\/tenant\/messaging\/unread-announcement-count/
  );
  assert.match(serviceWorkerSource, /credentials:\s*"include"/);
});

test("uses a stable installed-app manifest identity", () => {
  assert.match(manifestSource, /id:\s*"\/"/);
});
