import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Your profile",
  description:
    "Review your UGIS-M3 reports, cleanup commitments, and points in one place.",
  robots: { index: false },
};

export default function ProfileLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return children;
}
