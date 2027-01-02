import { describe, it } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { decryptPin, encryptPin, generatePin } = require("./pin.ts");

describe("PIN security helpers", () => {
  it("generates a 4-digit numeric PIN", () => {
    for (let i = 0; i < 25; i++) {
      const pin = generatePin();
      assert.match(pin, /^\d{4}$/);
    }
  });

  it("encrypts with v1 prefix and decrypts a 4-digit PIN with AES-256-GCM", () => {
    delete process.env.PIN_ENCRYPTION_KEYS;
    delete process.env.PIN_KEY_VERSION;
    process.env.PIN_ENCRYPTION_KEY = crypto.randomBytes(32).toString("base64");

    const ciphertext = encryptPin("0429");
    const parts = ciphertext.split(":");
    assert.equal(parts.length, 4);
    assert.equal(parts[0], "v1");
    assert.equal(decryptPin(ciphertext), "0429");
  });

  it("decrypts legacy unversioned dot-delimited ciphertexts", () => {
    delete process.env.PIN_ENCRYPTION_KEYS;
    const keyB64 = crypto.randomBytes(32).toString("base64");
    process.env.PIN_ENCRYPTION_KEY = keyB64;

    const key = Buffer.from(keyB64, "base64");
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
    const enc = Buffer.concat([cipher.update("7319", "utf8"), cipher.final()]);
    const tag = cipher.getAuthTag();
    const legacyPayload = [
      iv.toString("base64url"),
      tag.toString("base64url"),
      enc.toString("base64url"),
    ].join(".");

    assert.equal(decryptPin(legacyPayload), "7319");
  });

  it("supports zero-downtime key rotation across v1 and v2", () => {
    const k1 = crypto.randomBytes(32).toString("base64");
    const k2 = crypto.randomBytes(32).toString("base64");
    process.env.PIN_ENCRYPTION_KEYS = `v1:${k1},v2:${k2}`;
    delete process.env.PIN_ENCRYPTION_KEY;

    process.env.PIN_KEY_VERSION = "v1";
    const c1 = encryptPin("1122");
    assert.ok(c1.startsWith("v1:"));

    process.env.PIN_KEY_VERSION = "v2";
    const c2 = encryptPin("3344");
    assert.ok(c2.startsWith("v2:"));

    assert.equal(decryptPin(c1), "1122");
    assert.equal(decryptPin(c2), "3344");

    delete process.env.PIN_ENCRYPTION_KEYS;
    delete process.env.PIN_KEY_VERSION;
  });

  it("rejects non-4-digit PINs and tampered ciphertexts", () => {
    delete process.env.PIN_ENCRYPTION_KEYS;
    delete process.env.PIN_KEY_VERSION;
    process.env.PIN_ENCRYPTION_KEY = crypto.randomBytes(32).toString("base64");
    assert.throws(() => encryptPin("123"), /4 digits/);
    assert.throws(() => encryptPin("abcd"), /4 digits/);

    const ciphertext = encryptPin("9876");
    const [version, iv, tag, data] = ciphertext.split(":");
    const tampered = [
      version,
      iv,
      tag,
      `${data.startsWith("A") ? "B" : "A"}${data.slice(1)}`,
    ].join(":");
    assert.throws(() => decryptPin(tampered));
  });
});
