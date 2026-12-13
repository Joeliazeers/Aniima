import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { type ReactNode, Suspense } from "react";
import { config } from "@/config";
import { DesktopChrome } from "@/components/desktop/desktop-chrome";
import { SHELL_SCRIPT } from "@/components/desktop/shell-script";
import { SiteHeader } from "@/components/site-header";
import { TabBar } from "@/components/tab-bar";
import { ThemeProvider } from "@/components/theme-provider";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: "aniima",
  description: "Track the anime and manga you watch and read.",
};

// env(safe-area-inset-*) is 0 unless the page covers the whole screen (the tab bar pads itself).
export const viewport: Viewport = { viewportFit: "cover" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // next-themes sets data-theme before hydration; the server can't know it (docs/plan/04 §4.6).
    <html lang="en" className={inter.variable} suppressHydrationWarning>
      <head>
        {/* Before first paint: marks the desktop shell's window (docs/plan/10). A no-op in browsers. */}
        <script dangerouslySetInnerHTML={{ __html: SHELL_SCRIPT }} />
      </head>
      <body>
        <ThemeProvider>
          <SiteHeader />
          {children}
          {/* The session is per request: the tab bar streams in after the static shell. */}
          <Suspense>
            <TabBar />
          </Suspense>
          <Suspense>
            <DesktopChrome debounceMs={config.search.debounceMs} />
          </Suspense>
        </ThemeProvider>
      </body>
    </html>
  );
}
