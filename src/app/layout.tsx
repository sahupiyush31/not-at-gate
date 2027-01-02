import type { Metadata } from "next";
import { MotionConfig } from "framer-motion";
import "@/styles/globals.css";
import { ToastProvider } from "@/components/ui/ToastProvider";
import { ConsentBanner } from "@/components/legal/ConsentBanner";
import { SakuraCanvas } from "@/components/ui/SakuraCanvas";
import { GateyVoiceWidget } from "@/components/voice/GateyVoiceWidget";
import { ServiceWorkerRegistrar } from "@/components/pwa/ServiceWorkerRegistrar";

export const metadata: Metadata = {
  title: "Not At Gate — Real-time Parcel Handoff",
  description:
    "A free, real-time parcel handoff system for hostels, PGs, and residential communities.",
  icons: {
    icon: "/logo.png",
    apple: "/logo.png",
  },
  appleWebApp: {
    capable: true,
    title: "Not At Gate",
    statusBarStyle: "default",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        suppressHydrationWarning
        className="min-h-screen overflow-x-hidden bg-[#fdfbf3] text-[#3b2114] font-sans antialiased"
      >
        {/* Fixed Logo Backdrop */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 bg-[#fdfbf3]"
          style={{
            backgroundImage: "url('/logo.png')",
            backgroundPosition: "center center",
            backgroundRepeat: "no-repeat",
            backgroundSize: "min(72vw, 560px)",
            opacity: 0.16,
          }}
        />
        <MotionConfig reducedMotion="user">
          <SakuraCanvas />
          <ToastProvider>
            <div className="relative z-20">{children}</div>
            <ConsentBanner />
            <GateyVoiceWidget />
            <ServiceWorkerRegistrar />
          </ToastProvider>
        </MotionConfig>
      </body>
    </html>
  );
}
