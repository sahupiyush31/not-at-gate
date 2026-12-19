import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  detectAllowedFileType,
  isAtLeast18,
  isDocumentExpired,
  isValidRequestedRole,
} = require("./kyc.ts");

describe("KYC verification helpers", () => {
  it("accepts only JPEG and PDF magic bytes", () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
    const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46]);
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);

    assert.deepEqual(detectAllowedFileType(jpeg), {
      mime: "image/jpeg",
      ext: "jpg",
    });
    assert.deepEqual(detectAllowedFileType(pdf), {
      mime: "application/pdf",
      ext: "pdf",
    });
    assert.equal(detectAllowedFileType(png), null);
    assert.equal(detectAllowedFileType(new Uint8Array([0xff])), null);
  });

  it("enforces 18+ age check accurately", () => {
    const ref = new Date("2026-12-19T00:00:00Z");
    assert.equal(isAtLeast18("2008-12-19", ref), true);
    assert.equal(isAtLeast18("2008-12-20", ref), false);
    assert.equal(isAtLeast18("2000-01-01", ref), true);
    assert.equal(isAtLeast18("invalid", ref), false);
  });

  it("enforces 7-day document expiration", () => {
    const ref = new Date("2026-12-19T12:00:00Z");
    assert.equal(isDocumentExpired(null, ref), true);
    assert.equal(isDocumentExpired("2026-12-13T12:00:00Z", ref), false);
    assert.equal(isDocumentExpired("2026-12-12T12:00:00Z", ref), false);
    assert.equal(isDocumentExpired("2026-12-12T11:59:59Z", ref), true);
  });

  it("validates requested roles", () => {
    assert.equal(isValidRequestedRole("student"), true);
    assert.equal(isValidRequestedRole("delivery_runner"), true);
    assert.equal(isValidRequestedRole("caretaker"), true);
    assert.equal(isValidRequestedRole("super_admin"), false);
  });
});
