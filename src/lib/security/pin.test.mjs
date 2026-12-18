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

  it("encrypts and decrypts a 4-digit PIN with AES-256-GCM", () => {
    process.env.PIN_ENCRYPTION_KEY = crypto.randomBytes(32).toString("base64");
    const ciphertext = encryptPin("0429");
    assert.equal(ciphertext.split(".").length, 3);
    assert.equal(decryptPin(ciphertext), "0429");
  });

  it("rejects non-4-digit PINs and tampered ciphertexts", () => {
    process.env.PIN_ENCRYPTION_KEY = crypto.randomBytes(32).toString("base64");
    assert.throws(() => encryptPin("123"), /4 digits/);
    assert.throws(() => encryptPin("abcd"), /4 digits/);

    const ciphertext = encryptPin("9876");
    const [iv, tag, data] = ciphertext.split(".");
    const tampered = [
      iv,
      tag,
      `${data.startsWith("A") ? "B" : "A"}${data.slice(1)}`,
    ].join(".");
    assert.throws(() => decryptPin(tampered));
  });
});
