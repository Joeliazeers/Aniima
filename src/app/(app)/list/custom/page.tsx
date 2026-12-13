import type { Metadata } from "next";
import { Suspense } from "react";
import { CustomEntryForm } from "@/components/list/custom-entry-form";
import { config } from "@/config";
import { requireUser } from "@/server/auth/guards";

export const metadata: Metadata = {
  title: "Add a custom title · aniima",
};

/** "Can't find it? Add custom" (04 §4.3). Browse's empty search links here with the title prefilled. */
export default function CustomEntryPage({
  searchParams,
}: PageProps<"/list/custom">) {
  return (
    <main className="mx-auto max-w-md px-4 py-8">
      <h1 className="text-2xl font-semibold tracking-tight">
        Add a custom title
      </h1>
      <p className="text-ink-muted mt-2">
        For a title the catalog doesn&apos;t have yet.
      </p>
      <div className="mt-6">
        <Suspense>
          <Form searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}

async function Form({
  searchParams,
}: {
  searchParams: PageProps<"/list/custom">["searchParams"];
}) {
  await requireUser();
  const { title, kind } = await searchParams;
  const one = (v: string | string[] | undefined) =>
    (Array.isArray(v) ? v[0] : v) ?? "";
  return (
    <CustomEntryForm
      title={one(title).slice(0, config.list.customTitleMaxLength)}
      kind={one(kind) === "manga" ? "manga" : "anime"}
    />
  );
}
