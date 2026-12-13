"use client";

import { useState, useTransition } from "react";
import { updateRegionAction } from "@/app/(app)/settings/actions";
import { useListFeedback } from "@/components/list/list-feedback";
import { SettingRow, SettingsGroup } from "./setting-row";

/**
 * Settings > Region: picks where "Watch on" looks; applies at once, flips back with a Retry toast on failure.
 * `choices` are named on the server: Node's and the browser's ICU name some regions differently (hydration mismatch).
 */
export function RegionForm({
  initial,
  choices,
}: {
  initial: string | null;
  choices: { code: string; name: string }[];
}) {
  const { failed } = useListFeedback();
  const [region, setRegion] = useState(initial ?? "");
  const [pending, startTransition] = useTransition();

  const save = (next: string, previous: string) => {
    setRegion(next);
    startTransition(async () => {
      try {
        const result = await updateRegionAction(next);
        if (!result.ok) setRegion(previous);
      } catch {
        setRegion(previous);
        failed("Couldn't save. Check your connection.", () => {
          save(next, previous);
        });
      }
    });
  };

  return (
    <SettingsGroup id="region" title="Region">
      <SettingRow
        label="Where you watch from"
        controlId="region-select"
        info="Picks which streaming sites a title shows under Watch on. Automatic guesses from your browser's language, so pick your country to be sure."
      >
        <select
          id="region-select"
          value={region}
          disabled={pending}
          onChange={(e) => {
            save(e.target.value, region);
          }}
          className="bg-surface-2 border-border-control h-11 max-w-full rounded-md border px-3 text-base"
        >
          <option value="">Automatic</option>
          {choices.map(({ code, name }) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </select>
      </SettingRow>
    </SettingsGroup>
  );
}
