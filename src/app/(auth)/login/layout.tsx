import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Sign In — Not At Gate",
  description:
    "Sign in to Not At Gate as a Student, Delivery Runner, Warehouse Caretaker, or Super Admin using Google or Outlook.",
};

export default function LoginLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
