import crypto from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const DEFAULT_KEY_VERSION = "v1";

function parseKeyBuffer(raw: string, label: string): Buffer {
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) {
    throw new Error(`${label} must decode to exactly 32 bytes (AES-256-GCM).`);
  }
  return key;
}

/**
 * Resolves the active key version and its 32-byte Buffer for encryption,
 * supporting zero-downtime key rotation via PIN_KEY_VERSION and PIN_ENCRYPTION_KEYS
 * (comma-separated "v1:<b64>,v2:<b64>") with fallback to legacy PIN_ENCRYPTION_KEY.
 */
function getActiveKey(): { version: string; key: Buffer } {
  const version = (process.env.PIN_KEY_VERSION?.trim() || DEFAULT_KEY_VERSION).replace(
    /[^a-zA-Z0-9_-]/g,
    ""
  );
  if (!version) {
    throw new Error("PIN_KEY_VERSION is invalid.");
  }
  return { version, key: getKeyForVersion(version) };
}

function getKeyForVersion(version: string): Buffer {
  const keyringRaw = process.env.PIN_ENCRYPTION_KEYS?.trim();
  if (keyringRaw) {
    const entries = keyringRaw.split(",");
    for (const entry of entries) {
      const sepIdx = entry.indexOf(":");
      if (sepIdx <= 0) continue;
      const v = entry.slice(0, sepIdx).trim();
      const b64 = entry.slice(sepIdx + 1).trim();
      if (v === version && b64) {
        return parseKeyBuffer(b64, `PIN_ENCRYPTION_KEYS[${v}]`);
      }
    }
  }

  // Fallback to legacy single key env var for v1 or default operation.
  const raw = process.env.PIN_ENCRYPTION_KEY?.trim();
  if (raw) {
    return parseKeyBuffer(raw, "PIN_ENCRYPTION_KEY");
  }

  throw new Error(
    `Encryption key for version "${version}" is not configured (set PIN_ENCRYPTION_KEYS or PIN_ENCRYPTION_KEY).`
  );
}

/**
 * Generates a cryptographically secure 4-digit PIN (0000-9999).
 */
export function generatePin(): string {
  return crypto.randomInt(0, 10000).toString().padStart(4, "0");
}

/**
 * Encrypts a 4-digit PIN using AES-256-GCM with a key version prefix:
 * `<version>:<iv_b64url>:<tag_b64url>:<ciphertext_b64url>` (e.g. `v1:...`).
 */
export function encryptPin(pin: string): string {
  if (!/^\d{4}$/.test(pin)) {
    throw new Error("PIN must be exactly 4 digits.");
  }

  const { version, key } = getActiveKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  const encrypted = Buffer.concat([
    cipher.update(pin, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return [
    version,
    iv.toString("base64url"),
    authTag.toString("base64url"),
    encrypted.toString("base64url"),
  ].join(":");
}

/**
 * Decrypts a stored AES-256-GCM PIN payload.
 * Supports both:
 * - Versioned format: `<version>:<iv>:<tag>:<ciphertext>`
 * - Legacy unversioned format: `<iv>.<tag>.<ciphertext>` (assumed `v1`)
 */
export function decryptPin(payload: string): string {
  let version = DEFAULT_KEY_VERSION;
  let ivB64: string;
  let tagB64: string;
  let dataB64: string;

  if (payload.includes(":")) {
    const parts = payload.split(":");
    if (parts.length !== 4) {
      throw new Error("Invalid versioned encrypted PIN format.");
    }
    [version, ivB64, tagB64, dataB64] = parts;
    if (!/^v\d+$/.test(version) && !/^[a-zA-Z0-9_-]+$/.test(version)) {
      throw new Error("Invalid PIN key version identifier.");
    }
  } else {
    const parts = payload.split(".");
    if (parts.length !== 3) {
      throw new Error("Invalid encrypted PIN format.");
    }
    [ivB64, tagB64, dataB64] = parts;
  }

  const key = getKeyForVersion(version);
  const iv = Buffer.from(ivB64, "base64url");
  const authTag = Buffer.from(tagB64, "base64url");
  const encrypted = Buffer.from(dataB64, "base64url");

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([
    decipher.update(encrypted),
    decipher.final(),
  ]).toString("utf8");

  if (!/^\d{4}$/.test(decrypted)) {
    throw new Error("Decrypted PIN failed validation.");
  }

  return decrypted;
}
