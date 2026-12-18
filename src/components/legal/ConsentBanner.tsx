"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { X } from "lucide-react";

const CONSENT_STORAGE_KEY = "campus_drop_consent_v1";
const CONSENT_COOKIE_NAME = "cd_consent";

export interface ConsentPreferences {
  necessary: true;
  analytics: boolean;
  updatedAt: string;
  version: string;
}

function readStoredConsent(): ConsentPreferences | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(CONSENT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ConsentPreferences>;
    if (typeof parsed.analytics !== "boolean") return null;
    return {
      necessary: true,
      analytics: parsed.analytics,
      updatedAt: parsed.updatedAt ?? new Date().toISOString(),
      version: parsed.version ?? "1.0",
    };
  } catch {
    return null;
  }
}

function persistConsent(prefs: ConsentPreferences) {
  try {
    window.localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(prefs));
    const encoded = encodeURIComponent(
      JSON.stringify({
        necessary: true,
        analytics: prefs.analytics,
        v: prefs.version,
      })
    );
    document.cookie = `${CONSENT_COOKIE_NAME}=${encoded}; path=/; max-age=${60 * 60 * 24 * 180}; SameSite=Lax`;
  } catch {
    // Ignore storage errors in restricted browser contexts.
  }
}

export function openConsentPreferences() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("campus-drop:open-consent"));
  }
}

export function ConsentBanner() {
  const [mounted, setMounted] = useState(false);
  const [showBanner, setShowBanner] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [analyticsEnabled, setAnalyticsEnabled] = useState(false);

  useEffect(() => {
    setMounted(true);
    const existing = readStoredConsent();
    if (!existing) {
      setShowBanner(true);
    } else {
      setAnalyticsEnabled(existing.analytics);
    }

    function handleOpen() {
      const latest = readStoredConsent();
      setAnalyticsEnabled(latest?.analytics ?? false);
      setShowModal(true);
    }

    window.addEventListener("campus-drop:open-consent", handleOpen);
    return () =>
      window.removeEventListener("campus-drop:open-consent", handleOpen);
  }, []);

  if (!mounted) return null;

  function saveChoice(analytics: boolean) {
    const prefs: ConsentPreferences = {
      necessary: true,
      analytics,
      updatedAt: new Date().toISOString(),
      version: "1.0",
    };
    persistConsent(prefs);
    setAnalyticsEnabled(analytics);
    setShowBanner(false);
    setShowModal(false);
  }

  return (
    <>
      {showBanner && !showModal ? (
        <aside
          aria-label="Cookie and Privacy Consent"
          className="liquid-glass fixed bottom-4 left-4 right-4 z-50 mx-auto max-w-3xl rounded-2xl p-4 sm:p-5"
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-xs leading-relaxed text-[#5c3a28]">
              <p className="font-semibold text-[#3b2114]">
                Necessary Cookies &amp; Privacy
              </p>
              <p className="mt-1 text-[#6b4430]">
                Not At Gate uses strictly necessary session cookies for sign-in
                and parcel delivery—no ad trackers or third-party analytics. Read
                our{" "}
                <Link
                  href="/privacy"
                  className="font-medium text-[#7a3e22] underline underline-offset-2 hover:text-[#5c2d17]"
                >
                  Privacy Policy
                </Link>{" "}
                and{" "}
                <Link
                  href="/cookies"
                  className="font-medium text-[#7a3e22] underline underline-offset-2 hover:text-[#5c2d17]"
                >
                  Cookie Policy
                </Link>
                .
              </p>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowModal(true)}
                className="min-h-[40px] rounded-lg border border-[#d2bcae] bg-[#fdfbf3] px-3 py-2 text-xs font-medium text-[#7a3e22] transition hover:border-[#7a3e22] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7a3e22]"
              >
                Preferences
              </button>
              <button
                type="button"
                onClick={() => saveChoice(false)}
                className="min-h-[40px] rounded-lg bg-[#7a3e22] px-4 py-2 text-xs font-semibold text-[#fdfbf3] transition hover:bg-[#63311a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7a3e22]"
              >
                Accept Necessary
              </button>
            </div>
          </div>
        </aside>
      ) : null}

      {showModal ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="consent-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#3b2114]/45 p-4 backdrop-blur-[2px]"
        >
          <div className="liquid-glass w-full max-w-lg rounded-3xl p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="consent-modal-title"
                  className="text-base font-bold text-[#3b2114]"
                >
                  Privacy &amp; Cookie Preferences
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-[#6b4430]">
                  Manage how Not At Gate stores data on your browser under
                  India&apos;s DPDP Act, 2023.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                aria-label="Close privacy preferences"
                className="rounded-md p-1.5 text-[#834b30] hover:bg-[#f7f2ea] hover:text-[#3b2114] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7a3e22]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 divide-y divide-[#ebd9cb] border-y border-[#ebd9cb]">
              <div className="flex items-center justify-between gap-3 py-4">
                <div>
                  <p className="text-sm font-semibold text-[#3b2114]">
                    Strictly Necessary Cookies
                  </p>
                  <p className="mt-0.5 text-xs text-[#6b4430]">
                    Required for sign-in sessions, role security, and
                    remembering your consent choice.
                  </p>
                </div>
                <span className="shrink-0 text-[11px] font-semibold uppercase tracking-wider text-[#7a3e22]">
                  Always Active
                </span>
              </div>

              <label className="flex cursor-pointer items-center justify-between gap-3 py-4">
                <div>
                  <p className="text-sm font-semibold text-[#3b2114]">
                    Optional Analytics
                  </p>
                  <p className="mt-0.5 text-xs text-[#6b4430]">
                    Currently unused—Not At Gate does not run third-party
                    analytics or ad trackers.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={analyticsEnabled}
                  onChange={(e) => setAnalyticsEnabled(e.target.checked)}
                  className="h-4 w-4 rounded border-[#d2bcae] bg-[#fdfbf3] accent-[#7a3e22] focus:ring-[#7a3e22]"
                />
              </label>
            </div>

            <div className="mt-6 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => saveChoice(false)}
                className="min-h-[40px] rounded-lg border border-[#d2bcae] px-4 py-2 text-xs font-medium text-[#7a3e22] transition hover:bg-[#f7f2ea] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7a3e22]"
              >
                Necessary Only
              </button>
              <button
                type="button"
                onClick={() => saveChoice(analyticsEnabled)}
                className="min-h-[40px] rounded-lg bg-[#7a3e22] px-4 py-2 text-xs font-semibold text-[#fdfbf3] transition hover:bg-[#63311a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7a3e22]"
              >
                Save Preferences
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
