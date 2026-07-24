import { strict as assert } from "node:assert";
import { afterEach, describe, it } from "node:test";
import {
  unsubscribeFromWebPush,
  urlBase64ToUint8Array
} from "./web-push-client";

const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
const originalFetch = Object.getOwnPropertyDescriptor(globalThis, "fetch");
const originalNotification = Object.getOwnPropertyDescriptor(globalThis, "Notification");

afterEach(() => {
  if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
  else delete (globalThis as { window?: unknown }).window;
  if (originalNavigator) Object.defineProperty(globalThis, "navigator", originalNavigator);
  else delete (globalThis as { navigator?: unknown }).navigator;
  if (originalFetch) Object.defineProperty(globalThis, "fetch", originalFetch);
  if (originalNotification) {
    Object.defineProperty(globalThis, "Notification", originalNotification);
  } else {
    delete (globalThis as { Notification?: unknown }).Notification;
  }
});

describe("web push browser helpers", () => {
  it("converts a URL-safe VAPID public key to bytes", () => {
    assert.deepEqual([...urlBase64ToUint8Array("AQIDBA")], [1, 2, 3, 4]);
  });

  it("removes the browser subscription even when the server disable fails", async () => {
    let locallyUnsubscribed = false;
    const subscription = {
      endpoint: "https://push.example/logout",
      unsubscribe: async () => {
        locallyUnsubscribed = true;
        return true;
      }
    };
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: { PushManager: class {}, Notification: class {} }
    });
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: {
        serviceWorker: {
          ready: Promise.resolve({
            pushManager: { getSubscription: async () => subscription }
          })
        }
      }
    });
    Object.defineProperty(globalThis, "fetch", {
      configurable: true,
      value: async () => new Response("{}", { status: 503 })
    });

    await assert.rejects(() => unsubscribeFromWebPush());
    assert.equal(locallyUnsubscribed, true);
  });

  it("recreates an endpoint when the server reports another account owns it", async () => {
    let oldUnsubscribed = false;
    let subscribeCount = 0;
    const oldSubscription = {
      endpoint: "https://push.example/old-account",
      expirationTime: null,
      toJSON: () => ({ keys: { p256dh: "old", auth: "old" } }),
      unsubscribe: async () => {
        oldUnsubscribed = true;
        return true;
      }
    };
    const newSubscription = {
      endpoint: "https://push.example/new-account",
      expirationTime: null,
      toJSON: () => ({ keys: { p256dh: "new", auth: "new" } }),
      unsubscribe: async () => true
    };
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: { PushManager: class {}, Notification: class {} }
    });
    Object.defineProperty(globalThis, "Notification", {
      configurable: true,
      value: { requestPermission: async () => "granted" }
    });
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: {
        userAgent: "iPhone",
        serviceWorker: {
          ready: Promise.resolve({
            pushManager: {
              getSubscription: async () => oldSubscription,
              subscribe: async () => {
                subscribeCount += 1;
                return newSubscription;
              }
            }
          })
        }
      }
    });
    const statuses = [409, 201];
    Object.defineProperty(globalThis, "fetch", {
      configurable: true,
      value: async () => new Response("{}", { status: statuses.shift() })
    });

    const { subscribeToWebPush } = await import("./web-push-client");
    const result = await subscribeToWebPush("AQIDBA");

    assert.equal(oldUnsubscribed, true);
    assert.equal(subscribeCount, 1);
    assert.equal(result.endpoint, newSubscription.endpoint);
  });
});
