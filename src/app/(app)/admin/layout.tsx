import type { Metadata } from "next";
import type { ReactNode } from "react";

// Metadata only: the shell (title, sub-nav) lives in each page, after its requireAdmin(), so a
// non-admin's 404 never shows admin chrome.
export const metadata: Metadata = { robots: { index: false } };

export default function AdminLayout({ children }: { children: ReactNode }) {
  return children;
}
