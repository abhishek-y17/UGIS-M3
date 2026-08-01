import type { Metadata } from "next";

import { MapExplorer } from "@/components/MapExplorer";

export const metadata: Metadata = {
  title: "Map",
  description:
    "Live map of reported civic issues across Bangalore, with hotspot clustering.",
};

export default function MapPage() {
  return <MapExplorer />;
}
