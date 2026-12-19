import { NextResponse } from "next/server";
import { createClient, createServiceRoleClient } from "@/lib/supabase/server";
import type { Profile } from "@/types/database";

const BUCKET_NAME = "verification-documents";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const path = searchParams.get("path") ?? "";

  if (!path || path.includes("..") || path.startsWith("/")) {
    return NextResponse.json({ error: "Invalid document path" }, { status: 400 });
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single<Pick<Profile, "role">>();

  if (!profile) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const ownerFolder = path.split("/")[0];
  const isAllowed =
    profile.role === "super_admin" || ownerFolder === user.id;

  if (!isAllowed) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const serviceClient = createServiceRoleClient();
  const { data, error } = await serviceClient.storage
    .from(BUCKET_NAME)
    .createSignedUrl(path, 60);

  if (error || !data?.signedUrl) {
    console.error("[verification/document] signed url error", {
      message: error?.message,
    });
    return NextResponse.json(
      { error: "Unable to generate secure document link" },
      { status: 404 }
    );
  }

  return NextResponse.redirect(data.signedUrl, {
    headers: {
      "Cache-Control": "no-store, no-cache, must-revalidate",
    },
  });
}
