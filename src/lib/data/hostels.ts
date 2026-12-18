import { unstable_cache } from "next/cache";
import { createServiceRoleClient } from "@/lib/supabase/server";
import type { Hostel } from "@/types/database";

export const getActiveHostelsCached = unstable_cache(
  async (): Promise<Hostel[]> => {
    const supabase = createServiceRoleClient();
    const { data, error } = await supabase
      .from("hostels")
      .select("*")
      .eq("is_active", true)
      .order("name", { ascending: true })
      .returns<Hostel[]>();

    if (error) {
      console.error("[getActiveHostelsCached] query error", {
        message: error.message,
      });
      return [];
    }

    return data ?? [];
  },
  ["active-hostels"],
  { revalidate: 300, tags: ["hostels"] }
);
