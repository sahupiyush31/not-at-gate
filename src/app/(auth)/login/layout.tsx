import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Sign In — Not At Gate",
  description:
    "Sign in to Not At Gate as a Student, Delivery Runner, or Warehouse Caretaker using Google, Outlook, or mobile number.",
};

export default function LoginLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
