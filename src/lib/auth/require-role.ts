import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Profile, UserRole } from "@/types/database";

export function getRoleHomePath(role: UserRole): string {
  switch (role) {
    case "student":
      return "/dashboard";
    case "delivery_runner":
      return "/dispatch";
    case "caretaker":
      return "/hub";
    case "super_admin":
      return "/staff";
    case "pending_staff":
    default:
      return "/pending";
  }
}

export async function getCurrentUserWithProfile(): Promise<{
  userId: string;
  email: string;
  profile: Profile;
} | null> {
  const cookieStore = await cookies();
  const hasAuthCookie = cookieStore
    .getAll()
    .some((c) => c.name.startsWith("sb-"));

  if (!hasAuthCookie) {
    return null;
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return null;
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single<Profile>();

  if (profileError || !profile) {
    return null;
  }

  return {
    userId: user.id,
    email: user.email ?? profile.email,
    profile,
  };
}

export async function requireRole(allowedRoles: UserRole[]): Promise<{
  userId: string;
  email: string;
  profile: Profile;
}> {
  const session = await getCurrentUserWithProfile();
  if (!session) {
    redirect("/login");
  }

  if (!allowedRoles.includes(session.profile.role)) {
    redirect(getRoleHomePath(session.profile.role));
  }

  return session;
}
