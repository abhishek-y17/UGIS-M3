import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Log in",
  description:
    "Access your Spotix account to report issues, manage cleanups, and track progress.",
};

export default function LoginLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return children;
}
