import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "UGIS-M3 - Civic issue reporting",
    short_name: "UGIS-M3",
    description:
      "Report potholes, garbage, and broken infrastructure in Bangalore, and track them to resolution.",
    start_url: "/",
    // Jumping straight to reporting is the common case from a home-screen icon.
    display: "standalone",
    orientation: "portrait",
    background_color: "#fafaf9",
    theme_color: "#e0452c",
    categories: ["utilities", "government"],
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
      {
        src: "/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    shortcuts: [
      {
        name: "Report an issue",
        short_name: "Report",
        url: "/report",
      },
      {
        name: "Track a report",
        short_name: "Track",
        url: "/track",
      },
    ],
  };
}
