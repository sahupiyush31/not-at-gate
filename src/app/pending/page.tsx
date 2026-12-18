import type { Metadata } from "next";
import { requireRole } from "@/lib/auth/require-role";
import { AppShell } from "@/components/layout/AppShell";

export const metadata: Metadata = {
  title: "Waiting for Approval — Not At Gate",
  description:
    "Staff and delivery runner approval status for Not At Gate.",
};

export default async function PendingStaffPage() {
  const { email, profile } = await requireRole(["pending_staff"]);

  return (
    <AppShell email={email} role={profile.role}>
      <div className="liquid-glass mx-auto max-w-xl rounded-3xl p-6 sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-widest text-[#7a3e22]">
          Account Review
        </p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-[#3b2114]">
          Waiting for Approval
        </h1>
        <p className="mt-1 text-xs text-[#6b4430]">
          Signed in as <span className="font-medium text-[#3b2114]">{email}</span>
        </p>

        <div className="mt-6 space-y-4 border-t border-[#ebd9cb]/80 pt-6 text-sm leading-relaxed text-[#5c3a28]">
          <p>
            Your staff account is currently pending review. An administrator
            will approve your role and assign your hostel building before you
            can access deliveries.
          </p>

          <p className="border-l-2 border-[#7a3e22] pl-3 text-xs text-[#5c3a28]">
            Are you a resident or recipient? Sign out and sign back in with your
            registered email, or contact an administrator if your access is
            pending review.
          </p>
        </div>
      </div>
    </AppShell>
  );
}
