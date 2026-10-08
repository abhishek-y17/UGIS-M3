import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Cleanup queue",
  description:
    "Review submitted cleanup proof and resolve civic reports after verification.",
  robots: { index: false },
};

export default function CleanupQueueLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return children;
}
