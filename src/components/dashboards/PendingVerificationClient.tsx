"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Clock, ExternalLink, FileUp } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { useToast } from "@/components/ui/ToastProvider";
import {
  DOC_LABELS,
  MAX_KYC_FILE_BYTES,
  OPTIONAL_DOCS_BY_ROLE,
  REQUIRED_DOCS_BY_ROLE,
  ROLE_DISPLAY_NAMES,
} from "@/lib/security/kyc";
import type {
  Profile,
  RequestedRole,
  VerificationDocType,
  VerificationDocument,
} from "@/types/database";

interface PendingVerificationClientProps {
  email: string;
  profile: Profile;
  initialRole: RequestedRole;
  initialDocs: VerificationDocument[];
  isExpired: boolean;
}

export function PendingVerificationClient({
  email,
  profile,
  initialRole,
  initialDocs,
  isExpired,
}: PendingVerificationClientProps) {
  const router = useRouter();
  const { toast } = useToast();

  const [selectedRole, setSelectedRole] = useState<RequestedRole>(initialRole);
  const [dateOfBirth, setDateOfBirth] = useState(profile.date_of_birth ?? "");
  const [isAdultConfirmed, setIsAdultConfirmed] = useState(
    Boolean(profile.is_adult_confirmed)
  );
  const [files, setFiles] = useState<
    Partial<Record<VerificationDocType, File>>
  >({});
  const [submitting, setSubmitting] = useState(false);

  const isStaffRole =
    selectedRole === "delivery_runner" || selectedRole === "caretaker";
  const requiredDocs = REQUIRED_DOCS_BY_ROLE[selectedRole];
  const optionalDocs = OPTIONAL_DOCS_BY_ROLE[selectedRole];
  const allDocs: VerificationDocType[] = [...requiredDocs, ...optionalDocs];
  const existingDocMap = new Map(initialDocs.map((d) => [d.doc_type, d]));

  const hasCurrentSubmission =
    initialDocs.length > 0 &&
    !isExpired &&
    profile.verification_status === "pending";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (isStaffRole) {
      if (!isAdultConfirmed) {
        toast({
          variant: "error",
          title: "18+ confirmation required",
          description:
            "Delivery runners and warehouse caretakers must be 18 or older.",
        });
        return;
      }
      if (!dateOfBirth) {
        toast({
          variant: "error",
          title: "Date of birth required",
          description: "Enter your date of birth to confirm 18+ eligibility.",
        });
        return;
      }
    }

    for (const docType of requiredDocs) {
      const f = files[docType];
      if (!f) {
        toast({
          variant: "error",
          title: "Missing required document",
          description: `Please upload your ${DOC_LABELS[docType]} (JPEG or PDF).`,
        });
        return;
      }
      if (f.size > MAX_KYC_FILE_BYTES) {
        toast({
          variant: "error",
          title: "File too large",
          description: `${DOC_LABELS[docType]} must be 5 MB or smaller.`,
        });
        return;
      }
    }

    for (const docType of optionalDocs) {
      const f = files[docType];
      if (f && f.size > MAX_KYC_FILE_BYTES) {
        toast({
          variant: "error",
          title: "File too large",
          description: `${DOC_LABELS[docType]} must be 5 MB or smaller.`,
        });
        return;
      }
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("requestedRole", selectedRole);
      if (isStaffRole) {
        formData.append("dateOfBirth", dateOfBirth);
        formData.append("isAdultConfirmed", String(isAdultConfirmed));
      }
      for (const docType of allDocs) {
        const f = files[docType];
        if (f) formData.append(docType, f);
      }

      const res = await fetch("/api/verification/submit", {
        method: "POST",
        body: formData,
      });

      const data = (await res.json()) as {
        ok?: boolean;
        message?: string;
        error?: string;
      };

      if (!res.ok || !data.ok) {
        toast({
          variant: "error",
          title: "Upload failed",
          description: data.error ?? "Unable to submit verification documents.",
        });
        return;
      }

      toast({
        variant: "success",
        title: "Approval Pending",
        description:
          data.message ??
          "Latest documents uploaded. Previous documents removed.",
      });
      setFiles({});
      router.refresh();
    } catch (err) {
      toast({
        variant: "error",
        title: "Upload error",
        description:
          err instanceof Error ? err.message : "Unable to upload documents.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AppShell email={email} role={profile.role}>
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="liquid-glass rounded-3xl p-6 sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-[#7a3e22]">
                Account Access Restricted
              </p>
              <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-[#3b2114]">
                Approval Pending
              </h1>
              <p className="mt-1 text-xs text-[#6b4430]">
                Signed in as{" "}
                <span className="font-semibold text-[#3b2114]">{email}</span>
              </p>
            </div>

            <button
              type="button"
              onClick={() => router.refresh()}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#d2bcae] bg-[#f7f2ea] px-3 py-1 text-[11px] font-semibold text-[#7a3e22] transition hover:bg-[#ebd9cb]/60"
            >
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Approval Pending (Refresh)</span>
            </button>
          </div>

          <p className="mt-4 rounded-2xl border border-[#ebd9cb] bg-[#f7f2ea]/85 px-4 py-3 text-xs leading-relaxed text-[#5c3a28]">
            {isExpired && profile.documents_submitted_at
              ? "Your 7-day verification window has expired. Upload your latest documents below to request re-approval from the Super Admin."
              : hasCurrentSubmission
                ? "Your documents are uploaded and under review. You cannot access the portal until the Super Admin approves your account."
                : "Upload your required verification documents below. You cannot access the portal until the Super Admin approves your account. Documents must be re-uploaded every 7 days."}
          </p>

          {initialDocs.length > 0 && !isExpired ? (
            <div className="mt-5 rounded-2xl border border-[#7a3e22]/25 bg-[#f7f2ea] p-4">
              <p className="flex items-center gap-2 text-xs font-semibold text-[#3b2114]">
                <CheckCircle2
                  className="h-4 w-4 text-[#7a3e22]"
                  aria-hidden="true"
                />
                <span>
                  Latest documents on file (submitted{" "}
                  {profile.documents_submitted_at
                    ? new Date(
                        profile.documents_submitted_at
                      ).toLocaleDateString("en-IN")
                    : "recently"}
                  )
                </span>
              </p>
              <ul className="mt-2.5 space-y-1.5 text-xs text-[#5c3a28]">
                {initialDocs.map((doc) => (
                  <li
                    key={doc.id}
                    className="flex items-center justify-between gap-2"
                  >
                    <span>
                      <strong>{DOC_LABELS[doc.doc_type]}:</strong>{" "}
                      {doc.file_name}
                    </span>
                    <a
                      href={`/api/verification/document?path=${encodeURIComponent(doc.storage_path)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex shrink-0 items-center gap-1 font-semibold text-[#7a3e22] hover:underline"
                    >
                      <span>View</span>
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <form
            onSubmit={handleSubmit}
            className="mt-6 space-y-5 border-t border-[#ebd9cb]/80 pt-5"
          >
            <div>
              <label
                htmlFor="requested-role"
                className="block text-xs font-semibold text-[#3b2114]"
              >
                Applying As
              </label>
              <select
                id="requested-role"
                value={selectedRole}
                onChange={(e) => {
                  setSelectedRole(e.target.value as RequestedRole);
                  setFiles({});
                }}
                className="liquid-glass-input mt-1.5 w-full rounded-xl px-3.5 py-2.5 text-sm font-medium text-[#3b2114] focus:border-[#7a3e22] focus:outline-none"
              >
                <option value="student">Student</option>
                <option value="delivery_runner">Delivery Runner (18+)</option>
                <option value="caretaker">Warehouse Caretaker (18+)</option>
              </select>
            </div>

            {isStaffRole ? (
              <div className="space-y-3 rounded-2xl border border-[#ebd9cb] bg-[#f7f2ea]/80 p-4">
                <div>
                  <label
                    htmlFor="dob"
                    className="block text-xs font-semibold text-[#3b2114]"
                  >
                    Date of Birth (Must be 18+)
                  </label>
                  <input
                    id="dob"
                    type="date"
                    required
                    value={dateOfBirth}
                    onChange={(e) => setDateOfBirth(e.target.value)}
                    className="liquid-glass-input mt-1.5 w-full rounded-xl px-3.5 py-2 text-sm text-[#3b2114] focus:border-[#7a3e22] focus:outline-none"
                  />
                </div>

                <label className="flex cursor-pointer items-start gap-2.5 text-xs text-[#3b2114]">
                  <input
                    type="checkbox"
                    required
                    checked={isAdultConfirmed}
                    onChange={(e) => setIsAdultConfirmed(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-[#d2bcae] accent-[#7a3e22]"
                  />
                  <span>
                    I confirm that I am at least 18 years old and eligible to
                    work as a {ROLE_DISPLAY_NAMES[selectedRole]}.
                  </span>
                </label>
              </div>
            ) : null}

            <div className="space-y-3.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#834b30]">
                Verification Documents (JPEG or PDF, max 5 MB each)
              </p>

              {allDocs.map((docType) => {
                const isRequired = requiredDocs.includes(docType);
                const picked = files[docType];
                const existing = !isExpired ? existingDocMap.get(docType) : null;

                return (
                  <div
                    key={docType}
                    className="rounded-2xl border border-[#ebd9cb] bg-[#f7f2ea]/60 p-4"
                  >
                    <label
                      htmlFor={`file-${docType}`}
                      className="flex cursor-pointer items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#3b2114]">
                          {DOC_LABELS[docType]}{" "}
                          <span className="text-xs font-medium text-[#834b30]">
                            ({isRequired ? "Mandatory" : "Optional"})
                          </span>
                        </p>
                        <p className="mt-0.5 truncate text-xs text-[#6b4430]">
                          {picked
                            ? `Selected: ${picked.name} (${(picked.size / 1024).toFixed(0)} KB)`
                            : existing
                              ? `On file: ${existing.file_name} (choose file to replace)`
                              : "Accepts .jpg, .jpeg, or .pdf"}
                        </p>
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#d2bcae] bg-[#fdfbf3] px-3 py-1.5 text-xs font-semibold text-[#7a3e22]">
                        <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{picked ? "Change" : "Upload"}</span>
                      </span>
                    </label>
                    <input
                      id={`file-${docType}`}
                      type="file"
                      accept=".jpg,.jpeg,.pdf,image/jpeg,application/pdf"
                      className="sr-only"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          setFiles((prev) => ({ ...prev, [docType]: file }));
                        }
                      }}
                    />
                  </div>
                );
              })}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="flex min-h-[46px] w-full items-center justify-center rounded-full bg-[#7a3e22] px-5 py-3 text-sm font-semibold text-[#fdfbf3] transition hover:bg-[#63311a] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7a3e22]"
            >
              {submitting
                ? "Uploading securely..."
                : "Upload & Request Approval"}
            </button>

            <p className="text-center text-[11px] text-[#6b4430]">
              Uploading new documents automatically deletes your previous files
              from storage. Documents expire every 7 days.
            </p>
          </form>
        </div>
      </div>
    </AppShell>
  );
}
