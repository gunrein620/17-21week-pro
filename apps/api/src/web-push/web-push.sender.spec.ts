import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import webpush = require("web-push");
import { loadWebPushConfig, NodeWebPushSender } from "./web-push.sender";

describe("loadWebPushConfig", () => {
  it("disables web push unless all VAPID settings exist", () => {
    assert.equal(loadWebPushConfig({}), null);
    assert.equal(
      loadWebPushConfig({
        WEB_PUSH_VAPID_SUBJECT: "https://woo-zu.com",
        WEB_PUSH_VAPID_PUBLIC_KEY: "public"
      }),
      null
    );
  });

  it("returns trimmed VAPID settings", () => {
    assert.deepEqual(
      loadWebPushConfig({
        WEB_PUSH_VAPID_SUBJECT: " https://woo-zu.com ",
        WEB_PUSH_VAPID_PUBLIC_KEY: " public ",
        WEB_PUSH_VAPID_PRIVATE_KEY: " private "
      }),
      {
        subject: "https://woo-zu.com",
        publicKey: "public",
        privateKey: "private"
      }
    );
  });
});

describe("NodeWebPushSender", () => {
  it("initializes with the CommonJS web-push runtime", () => {
    const vapidKeys = webpush.generateVAPIDKeys();

    assert.doesNotThrow(
      () =>
        new NodeWebPushSender({
          subject: "mailto:test@example.com",
          publicKey: vapidKeys.publicKey,
          privateKey: vapidKeys.privateKey
        })
    );
  });
});
