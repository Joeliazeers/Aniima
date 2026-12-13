import type { ReactNode } from "react";

/** One narrow column: the form is the whole page (no covers; docs/plan/06, auth forms). */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-[400px] px-4 pt-12 pb-16 md:pt-20">
      {children}
    </main>
  );
}
