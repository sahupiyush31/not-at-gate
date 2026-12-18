import crypto from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;

function getEncryptionKey(): Buffer {
  const raw = process.env.PIN_ENCRYPTION_KEY;
  if (!raw) {
    throw new Error("PIN_ENCRYPTION_KEY environment variable is not configured.");
  }

  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) {
    throw new Error(
      "PIN_ENCRYPTION_KEY must decode to exactly 32 bytes (AES-256-GCM)."
    );
  }
  return key;
}

/**
 * Generates a cryptographically secure 4-digit PIN (0000-9999).
 */
export function generatePin(): string {
  return crypto.randomInt(0, 10000).toString().padStart(4, "0");
}

/**
 * Encrypts a 4-digit PIN using AES-256-GCM for storage in parcel_secrets.pin_ciphertext.
 */
export function encryptPin(pin: string): string {
  if (!/^\d{4}$/.test(pin)) {
    throw new Error("PIN must be exactly 4 digits.");
  }

  const key = getEncryptionKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  const encrypted = Buffer.concat([
    cipher.update(pin, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return [
    iv.toString("base64url"),
    authTag.toString("base64url"),
    encrypted.toString("base64url"),
  ].join(".");
}

/**
 * Decrypts a stored AES-256-GCM PIN payload for the authenticated student owner.
 */
export function decryptPin(payload: string): string {
  const parts = payload.split(".");
  if (parts.length !== 3) {
    throw new Error("Invalid encrypted PIN format.");
  }

  const [ivB64, tagB64, dataB64] = parts;
  const key = getEncryptionKey();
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
