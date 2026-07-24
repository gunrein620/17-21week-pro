import { strict as assert } from "node:assert";
import { afterEach, describe, it } from "node:test";
import {
  unsubscribeFromWebPush,
  urlBase64ToUint8Array
} from "./web-push-client";

const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
const originalFetch = Object.getOwnPropertyDescriptor(globalThis, "fetch");

afterEach(() => {
  if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
  else delete (globalThis as { window?: unknown }).window;
  if (originalNavigator) Object.defineProperty(globalThis, "navigator", originalNavigator);
  else delete (globalThis as { navigator?: unknown }).navigator;
  if (originalFetch) Object.defineProperty(globalThis, "fetch", originalFetch);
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
});
