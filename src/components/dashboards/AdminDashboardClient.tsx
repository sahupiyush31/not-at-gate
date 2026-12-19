"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, FileText } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { AppShell } from "@/components/layout/AppShell";
import { useToast } from "@/components/ui/ToastProvider";
import { DOC_LABELS, ROLE_DISPLAY_NAMES } from "@/lib/security/kyc";
import type {
  AdminSystemHealth,
  Hostel,
  HostelStaffAssignment,
  Profile,
  UserRole,
  VerificationDocument,
} from "@/types/database";

interface AdminDashboardClientProps {
  email: string;
  role: UserRole;
  initialStaff: Profile[];
  initialHostels: Hostel[];
  initialAssignments: HostelStaffAssignment[];
  initialDocuments: VerificationDocument[];
  initialHealth: AdminSystemHealth;
}

export function AdminDashboardClient({
  email,
  role,
  initialStaff,
  initialHostels,
  initialAssignments,
  initialDocuments,
  initialHealth,
}: AdminDashboardClientProps) {
  const router = useRouter();
  const { toast } = useToast();

  const [staff, setStaff] = useState<Profile[]>(initialStaff);
  const [hostels, setHostels] = useState<Hostel[]>(initialHostels);
  const [assignments, setAssignments] =
    useState<HostelStaffAssignment[]>(initialAssignments);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [hostelName, setHostelName] = useState("");
  const [buildingCode, setBuildingCode] = useState("");
  const [address, setAddress] = useState("");
  const [creatingHostel, setCreatingHostel] = useState(false);

  const [selectedHostelByUser, setSelectedHostelByUser] = useState<
    Record<string, string>
  >({});

  const docsByUser = new Map<string, VerificationDocument[]>();
  for (const doc of initialDocuments) {
    const list = docsByUser.get(doc.user_id) ?? [];
    list.push(doc);
    docsByUser.set(doc.user_id, list);
  }

  async function handleSetRole(
    userId: string,
    targetEmail: string,
    newRole:
      | "student"
      | "pending_staff"
      | "delivery_runner"
      | "caretaker"
      | "super_admin"
  ) {
    setBusyId(userId);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("admin_set_staff_role", {
        p_user_id: userId,
        p_role: newRole,
      });

      if (error) {
        toast({
          variant: "error",
          title: "Role update failed",
          description: error.message,
        });
        return;
      }

      if (newRole === "pending_staff") {
        // Instantly remove revoked user from the dashboard list.
        setStaff((prev) => prev.filter((s) => s.id !== userId));
        setAssignments((prev) => prev.filter((a) => a.user_id !== userId));
      } else {
        setStaff((prev) =>
          prev.map((s) =>
            s.id === userId
              ? {
                  ...s,
                  role: newRole,
                  verification_status: "approved",
                }
              : s
          )
        );
        if (newRole === "student" || newRole === "super_admin") {
          setAssignments((prev) => prev.filter((a) => a.user_id !== userId));
        }
      }

      toast({
        variant: "success",
        title: newRole === "pending_staff" ? "User revoked" : "Account updated",
        description:
          newRole === "pending_staff"
            ? `${targetEmail} was revoked and removed.`
            : `${targetEmail} is now ${newRole.replaceAll("_", " ")}.`,
      });

      void fetch("/api/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          event: "staff_status_updated",
          recipientEmail: targetEmail,
          staffRoleLabel: newRole.replaceAll("_", " "),
        }),
      });
    } catch (err) {
      toast({
        variant: "error",
        title: "Role update error",
        description:
          err instanceof Error ? err.message : "Unable to update role",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleAssignHostel(staffMember: Profile) {
    if (
      staffMember.role !== "delivery_runner" &&
      staffMember.role !== "caretaker"
    ) {
      return;
    }

    const chosenHostelId =
      selectedHostelByUser[staffMember.id] ?? hostels[0]?.id;
    if (!chosenHostelId) return;

    setBusyId(staffMember.id);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("admin_assign_staff_to_hostel", {
        p_user_id: staffMember.id,
        p_hostel_id: chosenHostelId,
        p_assignment_role: staffMember.role,
      });

      if (error) {
        toast({
          variant: "error",
          title: "Assignment failed",
          description: error.message,
        });
        return;
      }

      setAssignments((prev) => [
        ...prev.filter(
          (a) =>
            !(
              a.user_id === staffMember.id &&
              a.hostel_id === chosenHostelId &&
              a.assignment_role === staffMember.role
            )
        ),
        {
          user_id: staffMember.id,
          hostel_id: chosenHostelId,
          assignment_role: staffMember.role as "delivery_runner" | "caretaker",
          assigned_by: null,
          created_at: new Date().toISOString(),
        },
      ]);

      toast({
        variant: "success",
        title: "Hostel assigned",
        description: `Linked ${staffMember.email} to hostel.`,
      });
    } catch (err) {
      toast({
        variant: "error",
        title: "Assignment error",
        description:
          err instanceof Error ? err.message : "Unable to assign hostel",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleCreateHostel(e: React.FormEvent) {
    e.preventDefault();
    setCreatingHostel(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("hostels")
        .insert({
          name: hostelName.trim(),
          building_code: buildingCode.trim().toUpperCase(),
          address: address.trim() || null,
          is_active: true,
        })
        .select("*")
        .single<Hostel>();

      if (error || !data) {
        toast({
          variant: "error",
          title: "Could not create hostel",
          description: error?.message ?? "Insert failed",
        });
        return;
      }

      setHostels((prev) =>
        [...prev, data].sort((a, b) => a.name.localeCompare(b.name))
      );
      setHostelName("");
      setBuildingCode("");
      setAddress("");
      toast({
        variant: "success",
        title: "Hostel hub added",
        description: `${data.name} (${data.building_code}) is active.`,
      });
      router.refresh();
    } catch (err) {
      toast({
        variant: "error",
        title: "Hostel error",
        description:
          err instanceof Error ? err.message : "Unable to create hostel",
      });
    } finally {
      setCreatingHostel(false);
    }
  }

  const hostelMap = new Map(hostels.map((h) => [h.id, h]));

  return (
    <AppShell email={email} role={role}>
      <div className="liquid-glass flex flex-col justify-between gap-4 rounded-3xl p-6 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-[#7a3e22]">
            Super Admin
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#3b2114] sm:text-3xl">
            Verification, Staff &amp; Hostels
          </h1>
          <p className="mt-1 text-sm text-[#6b4430]">
            Review uploaded KYC documents, approve accounts, assign staff to
            hostels, and monitor aggregate health.
          </p>
        </div>

        <p className="text-xs text-[#834b30]">
          Private signed URLs expire in 60 seconds
        </p>
      </div>

      {/* Aggregate Health KPIs */}
      <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="liquid-glass rounded-2xl p-4">
          <p className="text-xs text-[#834b30]">Active Hostels</p>
          <p className="mt-1 font-mono text-2xl font-bold text-[#3b2114]">
            {initialHealth.active_hostels}
          </p>
        </div>
        <div className="liquid-glass rounded-2xl p-4">
          <p className="text-xs text-[#834b30]">Approved Staff</p>
          <p className="mt-1 font-mono text-2xl font-bold text-[#7a3e22]">
            {initialHealth.approved_staff}
          </p>
        </div>
        <div className="liquid-glass rounded-2xl p-4">
          <p className="text-xs text-[#834b30]">Open Parcels</p>
          <p className="mt-1 font-mono text-2xl font-bold text-[#3b2114]">
            {initialHealth.open_parcels}
          </p>
        </div>
        <div className="liquid-glass rounded-2xl p-4">
          <p className="text-xs text-[#834b30]">Pending Approvals</p>
          <p className="mt-1 font-mono text-2xl font-bold text-[#b42318]">
            {staff.filter((s) => s.role === "pending_staff").length}
          </p>
        </div>
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-12">
        {/* Accounts & KYC Review */}
        <section className="liquid-glass rounded-3xl p-6 lg:col-span-8">
          <div className="border-b border-[#ebd9cb] pb-3">
            <h2 className="text-base font-bold text-[#3b2114]">
              User Approvals &amp; Documents ({staff.length})
            </h2>
          </div>

          <div className="divide-y divide-[#ebd9cb] border-b border-[#ebd9cb]">
            {staff.length === 0 ? (
              <p className="py-8 text-center text-sm text-[#6b4430]">
                No user accounts registered yet.
              </p>
            ) : (
              staff.map((member) => {
                const memberAssignments = assignments.filter(
                  (a) => a.user_id === member.id
                );
                const memberDocs = docsByUser.get(member.id) ?? [];
                const isHostelStaff =
                  member.role === "delivery_runner" ||
                  member.role === "caretaker";

                return (
                  <div key={member.id} className="py-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="break-all text-sm font-semibold text-[#3b2114]">
                          {member.email}
                        </p>
                        <p className="mt-0.5 text-xs text-[#6b4430]">
                          Current role:{" "}
                          <span className="font-semibold text-[#7a3e22]">
                            {member.role}
                          </span>
                          {member.requested_role ? (
                            <>
                              {" "}
                              &bull; Applied as:{" "}
                              <span className="font-semibold text-[#3b2114]">
                                {ROLE_DISPLAY_NAMES[member.requested_role]}
                              </span>
                            </>
                          ) : null}
                          {member.date_of_birth ? (
                            <>
                              {" "}
                              &bull; DOB:{" "}
                              <span className="font-medium text-[#3b2114]">
                                {member.date_of_birth}
                              </span>
                              {member.is_adult_confirmed ? " (18+ verified)" : ""}
                            </>
                          ) : null}
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {member.role === "pending_staff" ||
                        member.verification_status !== "approved" ? (
                          <button
                            type="button"
                            disabled={busyId === member.id}
                            onClick={() =>
                              handleSetRole(
                                member.id,
                                member.email,
                                member.requested_role ??
                                  (member.role === "pending_staff"
                                    ? "student"
                                    : (member.role as
                                        | "student"
                                        | "delivery_runner"
                                        | "caretaker"))
                              )
                            }
                            className="min-h-[34px] rounded-lg bg-[#7a3e22] px-3 py-1 text-xs font-semibold text-[#fdfbf3] transition hover:bg-[#63311a] disabled:opacity-40"
                          >
                            Approve
                          </button>
                        ) : null}

                        <button
                          type="button"
                          disabled={
                            busyId === member.id || member.role === "student"
                          }
                          onClick={() =>
                            handleSetRole(member.id, member.email, "student")
                          }
                          className="min-h-[34px] rounded-lg border border-[#d2bcae] px-2.5 py-1 text-xs font-medium text-[#7a3e22] transition hover:bg-[#f7f2ea] disabled:opacity-40"
                        >
                          Student
                        </button>

                        <button
                          type="button"
                          disabled={
                            busyId === member.id ||
                            member.role === "delivery_runner"
                          }
                          onClick={() =>
                            handleSetRole(
                              member.id,
                              member.email,
                              "delivery_runner"
                            )
                          }
                          className="min-h-[34px] rounded-lg border border-[#d2bcae] px-2.5 py-1 text-xs font-medium text-[#7a3e22] transition hover:bg-[#f7f2ea] disabled:opacity-40"
                        >
                          Runner
                        </button>

                        <button
                          type="button"
                          disabled={
                            busyId === member.id || member.role === "caretaker"
                          }
                          onClick={() =>
                            handleSetRole(member.id, member.email, "caretaker")
                          }
                          className="min-h-[34px] rounded-lg border border-[#d2bcae] px-2.5 py-1 text-xs font-medium text-[#7a3e22] transition hover:bg-[#f7f2ea] disabled:opacity-40"
                        >
                          Caretaker
                        </button>

                        <button
                          type="button"
                          disabled={
                            busyId === member.id ||
                            member.role === "super_admin"
                          }
                          onClick={() =>
                            handleSetRole(
                              member.id,
                              member.email,
                              "super_admin"
                            )
                          }
                          className="min-h-[34px] rounded-lg border border-[#7a3e22]/50 bg-[#f7f2ea] px-2.5 py-1 text-xs font-semibold text-[#7a3e22] transition hover:bg-[#ebd9cb]/70 disabled:opacity-40"
                        >
                          Super Admin
                        </button>

                        <button
                          type="button"
                          disabled={busyId === member.id}
                          onClick={() =>
                            handleSetRole(
                              member.id,
                              member.email,
                              "pending_staff"
                            )
                          }
                          className="min-h-[34px] rounded-lg border border-[#b42318]/40 px-2.5 py-1 text-xs font-medium text-[#b42318] transition hover:bg-[#fef3f2] disabled:opacity-40"
                        >
                          Revoke
                        </button>
                      </div>
                    </div>

                    {/* Uploaded KYC Documents */}
                    <div className="mt-3 rounded-xl border border-[#ebd9cb] bg-[#f7f2ea]/70 p-3">
                      <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#834b30]">
                        Uploaded Documents ({memberDocs.length})
                      </p>
                      {memberDocs.length === 0 ? (
                        <p className="text-xs text-[#6b4430]">
                          No documents uploaded yet.
                        </p>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {memberDocs.map((doc) => (
                            <a
                              key={doc.id}
                              href={`/api/verification/document?path=${encodeURIComponent(doc.storage_path)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[#d2bcae] bg-[#fdfbf3] px-2.5 py-1.5 text-xs font-medium text-[#7a3e22] transition hover:border-[#7a3e22]"
                            >
                              <FileText
                                className="h-3.5 w-3.5 shrink-0"
                                aria-hidden="true"
                              />
                              <span>{DOC_LABELS[doc.doc_type]}</span>
                              <ExternalLink
                                className="h-3 w-3 shrink-0"
                                aria-hidden="true"
                              />
                            </a>
                          ))}
                        </div>
                      )}
                    </div>

                    {isHostelStaff ? (
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap gap-2">
                          {memberAssignments.length === 0 ? (
                            <span className="text-xs text-[#834b30]">
                              No hostels assigned
                            </span>
                          ) : (
                            memberAssignments.map((a) => (
                              <span
                                key={`${a.hostel_id}-${a.assignment_role}`}
                                className="rounded-md border border-[#d2bcae] bg-[#f7f2ea] px-2.5 py-0.5 text-xs font-medium text-[#5c3a28]"
                              >
                                {hostelMap.get(a.hostel_id)?.name ??
                                  a.hostel_id}
                              </span>
                            ))
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            aria-label={`Assign hostel to ${member.email}`}
                            value={
                              selectedHostelByUser[member.id] ??
                              hostels[0]?.id ??
                              ""
                            }
                            onChange={(e) =>
                              setSelectedHostelByUser((prev) => ({
                                ...prev,
                                [member.id]: e.target.value,
                              }))
                            }
                            className="min-h-[36px] max-w-[200px] rounded-lg border border-[#d2bcae] bg-[#f7f2ea] px-2.5 py-1.5 text-xs text-[#3b2114] focus:border-[#7a3e22] focus:outline-none"
                          >
                            {hostels.map((h) => (
                              <option key={h.id} value={h.id}>
                                {h.name}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={
                              busyId === member.id || hostels.length === 0
                            }
                            onClick={() => handleAssignHostel(member)}
                            className="min-h-[36px] rounded-lg bg-[#7a3e22] px-3.5 py-1.5 text-xs font-semibold text-[#fdfbf3] transition hover:bg-[#63311a] disabled:opacity-40"
                          >
                            Assign
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Hostel Hub Management */}
        <section className="liquid-glass rounded-3xl p-6 lg:col-span-4">
          <div className="border-b border-[#ebd9cb] pb-3">
            <h2 className="text-base font-bold text-[#3b2114]">
              Hostel Hubs ({hostels.length})
            </h2>
          </div>

          <form onSubmit={handleCreateHostel} className="mt-4 space-y-3">
            <div>
              <label
                htmlFor="hostelName"
                className="block text-xs font-semibold text-[#3b2114]"
              >
                Hostel / PG Name
              </label>
              <input
                id="hostelName"
                type="text"
                required
                value={hostelName}
                onChange={(e) => setHostelName(e.target.value)}
                placeholder="Boys Hostel A"
                className="mt-1 w-full rounded-lg border border-[#d2bcae] bg-[#f7f2ea] px-3 py-2 text-sm text-[#3b2114] placeholder:text-[#834b30]/70 focus:border-[#7a3e22] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="buildingCode"
                className="block text-xs font-semibold text-[#3b2114]"
              >
                Building Code
              </label>
              <input
                id="buildingCode"
                type="text"
                required
                value={buildingCode}
                onChange={(e) => setBuildingCode(e.target.value)}
                placeholder="BHA"
                className="mt-1 w-full rounded-lg border border-[#d2bcae] bg-[#f7f2ea] px-3 py-2 font-mono text-sm uppercase text-[#3b2114] placeholder:font-sans placeholder:text-[#834b30]/70 focus:border-[#7a3e22] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="address"
                className="block text-xs font-semibold text-[#3b2114]"
              >
                Location (Optional)
              </label>
              <input
                id="address"
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Chikkabanavara Campus"
                className="mt-1 w-full rounded-lg border border-[#d2bcae] bg-[#f7f2ea] px-3 py-2 text-sm text-[#3b2114] placeholder:text-[#834b30]/70 focus:border-[#7a3e22] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={creatingHostel}
              className="flex min-h-[42px] w-full items-center justify-center rounded-lg bg-[#7a3e22] px-4 py-2.5 text-xs font-semibold text-[#fdfbf3] transition hover:bg-[#63311a] disabled:opacity-50"
            >
              {creatingHostel ? "Adding..." : "Add Hostel Hub"}
            </button>
          </form>

          <div className="mt-6 divide-y divide-[#ebd9cb] border-y border-[#ebd9cb]">
            {hostels.map((h) => (
              <div
                key={h.id}
                className="flex items-center justify-between gap-2 py-2.5 text-xs"
              >
                <span className="font-medium text-[#3b2114]">{h.name}</span>
                <span className="font-mono font-semibold text-[#7a3e22]">
                  {h.building_code}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
