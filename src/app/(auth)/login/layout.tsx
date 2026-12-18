import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Sign In — Not At Gate",
  description:
    "Passwordless email sign-in for residents, hostel caretakers, and delivery runners.",
};

export default function LoginLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
