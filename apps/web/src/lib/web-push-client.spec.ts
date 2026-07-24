import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { urlBase64ToUint8Array } from "./web-push-client";

describe("web push browser helpers", () => {
  it("converts a URL-safe VAPID public key to bytes", () => {
    assert.deepEqual([...urlBase64ToUint8Array("AQIDBA")], [1, 2, 3, 4]);
  });
});
