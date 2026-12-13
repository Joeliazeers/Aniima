import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

export const metadata: Metadata = { title: "Not found · aniima" };

/** Every notFound() and unknown URL. DESIGN.md empty-state: icon, heading, one sentence, exactly one action. */
export default function NotFound() {
  return (
    <main className="flex min-h-[60dvh] flex-col items-center justify-center px-6 py-12 text-center">
      <Image
        src="/mascot/pair.webp"
        alt=""
        width={480}
        height={450}
        className="h-auto w-48"
      />
      <h1 className="mt-4 text-2xl font-semibold tracking-tight">
        Page not found
      </h1>
      <p className="text-ink-muted mt-1">
        The link may be old, or the title is no longer in the catalog.
      </p>
      <Link
        href="/browse"
        className="bg-surface-1 border-border-control hover:bg-surface-2 mt-5 inline-flex min-h-11 items-center rounded-md border px-4 text-sm font-medium"
      >
        Browse anime and manga
      </Link>
    </main>
  );
}
