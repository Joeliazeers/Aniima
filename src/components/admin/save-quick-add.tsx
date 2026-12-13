"use client";

import { useActionState } from "react";
import { saveQuickAdd, type SaveFormState } from "@/app/(app)/admin/actions";
import { FormError, SubmitButton } from "@/components/auth/submit-button";

const MESSAGES = {
  gone: "This fetch is no longer the latest one. Fetch the title again.",
  exists: "The catalog got this title in the meantime.",
  conflict: "Its IDs now point to two different titles: nothing was saved.",
  rejected:
    "The database refused the record. Its error is on the dashboard's latest import run.",
} as const;

/** Quick add, step 3: save exactly the previewed record. */
export function SaveQuickAdd({ jobId }: { jobId: number }) {
  const [state, action, pending] = useActionState<SaveFormState, FormData>(
    saveQuickAdd,
    undefined,
  );
  const result = state?.result;
  return (
    <form action={action} className="grid gap-3 sm:w-56">
      <input type="hidden" name="jobId" value={jobId} />
      {result && !result.ok && <FormError message={MESSAGES[result.error]} />}
      <SubmitButton pending={pending}>Add to catalog</SubmitButton>
    </form>
  );
}
