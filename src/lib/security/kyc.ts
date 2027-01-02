import type { RequestedRole, VerificationDocType } from "@/types/database";

export const MAX_KYC_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
export const KYC_VALIDITY_DAYS = 180;
export const KYC_VALIDITY_MS = KYC_VALIDITY_DAYS * 24 * 60 * 60 * 1000;
export const INSTITUTIONAL_STUDENT_DOMAIN = "@stud.snpsu.edu.in";

/**
 * Returns true if the email belongs to the institutional student domain.
 */
export function isInstitutionalStudentEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return email.trim().toLowerCase().endsWith(INSTITUTIONAL_STUDENT_DOMAIN);
}

export const REQUIRED_DOCS_BY_ROLE: Record<
  RequestedRole,
  VerificationDocType[]
> = {
  student: ["id_card"],
  delivery_runner: ["pan", "aadhaar"],
  caretaker: ["pan", "aadhaar"],
};

export const OPTIONAL_DOCS_BY_ROLE: Record<
  RequestedRole,
  VerificationDocType[]
> = {
  student: ["fee_receipt", "aadhaar"],
  delivery_runner: [],
  caretaker: [],
};

export const DOC_LABELS: Record<VerificationDocType, string> = {
  aadhaar: "Aadhaar Card",
  fee_receipt: "Current Course Fee Receipt",
  id_card: "Student ID Card",
  pan: "PAN Card",
};

export const ROLE_DISPLAY_NAMES: Record<RequestedRole, string> = {
  student: "Student",
  delivery_runner: "Delivery Runner",
  caretaker: "Warehouse Caretaker",
};

/**
 * Checks whether the file buffer begins with valid JPEG or PDF magic bytes.
 */
export function detectAllowedFileType(
  bytes: Uint8Array
): { mime: "image/jpeg" | "application/pdf"; ext: "jpg" | "pdf" } | null {
  if (bytes.length < 4) return null;

  // JPEG signature: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mime: "image/jpeg", ext: "jpg" };
  }

  // PDF signature: %PDF (25 50 44 46)
  if (
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46
  ) {
    return { mime: "application/pdf", ext: "pdf" };
  }

  return null;
}

/**
 * Returns true if the given ISO date string (YYYY-MM-DD) represents someone
 * aged 18 years or older as of today (UTC).
 */
export function isAtLeast18(dobIso: string, now: Date = new Date()): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dobIso)) return false;
  const [y, m, d] = dobIso.split("-").map(Number);
  const birth = new Date(Date.UTC(y, m - 1, d));
  if (
    birth.getUTCFullYear() !== y ||
    birth.getUTCMonth() !== m - 1 ||
    birth.getUTCDate() !== d
  ) {
    return false;
  }

  const ageYears = now.getUTCFullYear() - y;
  if (ageYears > 18) return true;
  if (ageYears < 18) return false;

  const monthDiff = now.getUTCMonth() - (m - 1);
  if (monthDiff > 0) return true;
  if (monthDiff < 0) return false;

  return now.getUTCDate() >= d;
}

/**
 * Returns true if documents were never submitted or are older than 180 days (1 semester).
 */
export function isDocumentExpired(
  submittedAt: string | null | undefined,
  now: Date = new Date()
): boolean {
  if (!submittedAt) return true;
  const ts = new Date(submittedAt).getTime();
  if (Number.isNaN(ts)) return true;
  return now.getTime() - ts > KYC_VALIDITY_MS;
}

export function isValidRequestedRole(value: string): value is RequestedRole {
  return (
    value === "student" ||
    value === "delivery_runner" ||
    value === "caretaker"
  );
}
