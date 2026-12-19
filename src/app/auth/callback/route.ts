import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getRoleHomePath } from "@/lib/auth/require-role";
import { isValidRequestedRole } from "@/lib/security/kyc";
import type { Profile } from "@/types/database";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const nextParam = searchParams.get("next");
  const typeParam = searchParams.get("type");
  const roleParam = searchParams.get("role") ?? "";

  const isEmailConfirmation =
    typeParam === "signup" ||
    typeParam === "email" ||
    typeParam === "email_change";

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error) {
      // If user tapped an email confirmation link, show the confirmation screen
      // and sign out so they proceed deliberately via the login page.
      if (isEmailConfirmation) {
        await supabase.auth.signOut();
        return NextResponse.redirect(`${origin}/auth/confirmed`);
      }

      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (user) {
        const { data: profile } = await supabase
          .from("profiles")
          .select("role")
          .eq("id", user.id)
          .single<Pick<Profile, "role">>();

        const userRole = profile?.role ?? "pending_staff";

        if (userRole === "pending_staff") {
          const roleQuery = isValidRequestedRole(roleParam)
            ? `?role=${encodeURIComponent(roleParam)}`
            : "";
          return NextResponse.redirect(`${origin}/pending${roleQuery}`);
        }

        const safeNext =
          nextParam && nextParam.startsWith("/") && !nextParam.startsWith("//")
            ? nextParam
            : getRoleHomePath(userRole);

        return NextResponse.redirect(`${origin}${safeNext}`);
      }
    }
  }

  return NextResponse.redirect(`${origin}/login?error=auth_callback_failed`);
}
