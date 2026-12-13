"use client";

import { useActionState, useState } from "react";
import { bulkImport, type BulkFormState } from "@/app/(app)/admin/actions";
import { FormError } from "@/components/auth/submit-button";

const BUTTON =
  "bg-surface-1 border-border-control hover:bg-surface-2 inline-flex h-11 items-center rounded-md border px-3.5 text-sm font-medium aria-busy:cursor-progress";

/** Bulk import: paste or choose a file, Preview checks every row, Import writes all of them or none. */
export function BulkImportForm({ maxRows }: { maxRows: number }) {
  const [state, action, pending] = useActionState<BulkFormState, FormData>(
    bulkImport,
    undefined,
  );
  // Controlled: a form action resets uncontrolled fields, which would wipe the paste after every Preview.
  const [text, setText] = useState("");
  const result = state?.result;
  return (
    <div className="grid max-w-3xl gap-4">
      <form action={action} className="grid gap-3">
        <label className="grid gap-1.5 text-sm font-medium">
          Paste JSON or CSV
          <textarea
            name="data"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
            }}
            rows={10}
            spellCheck={false}
            className="bg-surface-1 border-border-control rounded-md border p-3 font-mono text-sm font-normal"
          />
        </label>
        <label className="grid gap-1.5 text-sm font-medium">
          or choose a file
          <input
            type="file"
            name="file"
            accept=".json,.csv,text/csv,application/json"
            className="text-sm font-normal"
          />
        </label>
        <div className="flex flex-wrap gap-3">
          <button
            name="intent"
            value="preview"
            aria-busy={pending || undefined}
            className={BUTTON}
          >
            Preview
          </button>
          <button
            name="intent"
            value="commit"
            aria-busy={pending || undefined}
            className={BUTTON}
          >
            Import all rows
          </button>
        </div>
        <p className="text-ink-subtle text-xs">
          Up to {maxRows} rows. Import checks everything again and adds nothing
          unless every row passes.
        </p>
      </form>
      {result && !result.ok && <FormError message={result.message} />}
      {result?.ok && (
        <section aria-label="Result" className="grid gap-2" role="status">
          {result.created !== undefined ? (
            <p className="text-sm font-medium">
              Added {result.created} titles to the catalog.
            </p>
          ) : (
            <p className="text-sm font-medium">
              {result.rows} rows read,{" "}
              {result.errors.length === 0
                ? "all valid. Import adds them."
                : `${String(result.errors.length)} problems. Fix them and preview again.`}
            </p>
          )}
          {result.errors.length > 0 && (
            <ul className="text-danger grid gap-1 text-sm">
              {result.errors.slice(0, 50).map((e, i) => (
                <li key={i}>
                  Row {e.row}: {e.message}
                </li>
              ))}
            </ul>
          )}
          {result.errors.length === 0 && result.created === undefined && (
            <p className="text-ink-muted text-sm">
              First titles: {result.titles.join(", ")}
            </p>
          )}
        </section>
      )}
    </div>
  );
}
