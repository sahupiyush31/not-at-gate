import type { Metadata } from "next";
import { LegalPageShell } from "@/components/legal/LegalPageShell";

export const metadata: Metadata = {
  title: "Cookie Policy — Not At Gate",
  description:
    "Details on strictly necessary cookies and browser storage used by Not At Gate.",
};

export default function CookiePolicyPage() {
  return (
    <LegalPageShell
      title="Cookie Policy"
      subtitle="Transparent breakdown of cookies and browser storage used by Not At Gate."
      lastUpdated="December 3, 2026"
    >
      <section>
        <h2 className="text-base font-semibold text-white">
          1. How We Use Cookies
        </h2>
        <p className="mt-2">
          Not At Gate uses only strictly necessary cookies and local browser
          storage required to keep you signed in securely and remember your
          privacy preferences. We do <strong>not</strong> use advertising
          cookies, cross-site trackers, or third-party analytics cookies.
        </p>
      </section>

      <section>
        <h2 className="text-base font-semibold text-white">
          2. Cookies &amp; Storage Inventory
        </h2>
        <div className="mt-3 overflow-x-auto rounded-xl border border-[#d2bcae]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#ebd9cb] bg-[#f7f2ea] text-[#3b2114]">
              <tr>
                <th className="px-4 py-3 font-semibold">Name</th>
                <th className="px-4 py-3 font-semibold">Category</th>
                <th className="px-4 py-3 font-semibold">Purpose</th>
                <th className="px-4 py-3 font-semibold">Retention</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ebd9cb] text-[#5c3a28]">
              <tr>
                <td className="px-4 py-3 font-mono font-semibold text-[#7a3e22]">
                  sb-*-auth-token
                </td>
                <td className="px-4 py-3">Strictly Necessary</td>
                <td className="px-4 py-3">
                  Maintains your authenticated Supabase session and role-based
                  route access.
                </td>
                <td className="px-4 py-3">Session / Refresh</td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-mono font-semibold text-[#7a3e22]">
                  cd_consent &amp; campus_drop_consent_v1
                </td>
                <td className="px-4 py-3">Strictly Necessary</td>
                <td className="px-4 py-3">
                  Stores your cookie and DPDP consent preference so you are not
                  repeatedly prompted.
                </td>
                <td className="px-4 py-3">180 days</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2 className="text-base font-semibold text-white">
          3. Analytics &amp; Tracking
        </h2>
        <p className="mt-2">
          Not At Gate does not embed Google Analytics, Meta Pixel, or any
          third-party behavioural analytics script. If optional analytics are
          ever introduced in the future, they will remain disabled by default
          unless you explicitly opt in through the{" "}
          <strong>Cookie Settings</strong> control in the footer.
        </p>
      </section>

      <section>
        <h2 className="text-base font-semibold text-white">
          4. Managing Your Preferences
        </h2>
        <p className="mt-2">
          You can review or update your consent preferences at any time by
          clicking <strong>Cookie Settings</strong> in the footer below, or by
          clearing cookies in your browser settings. Note that disabling
          strictly necessary authentication cookies will sign you out and
          prevent access to parcel dashboards.
        </p>
      </section>
    </LegalPageShell>
  );
}
