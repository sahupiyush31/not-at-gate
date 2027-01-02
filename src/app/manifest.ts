import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Not At Gate — Campus Parcel Handoff",
    short_name: "Not At Gate",
    description:
      "Real-time campus parcel intake, evening scheduling, and secure 4-digit PIN handoff.",
    start_url: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#fdfbf3",
    theme_color: "#7a3e22",
    icons: [
      {
        src: "/logo.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/logo.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
