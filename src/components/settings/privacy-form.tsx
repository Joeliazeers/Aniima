"use client";

import { useId, useState, useTransition } from "react";
import { updatePrivacyAction } from "@/app/(app)/settings/actions";
import { useListFeedback } from "@/components/list/list-feedback";
import { cx } from "@/components/ui/cx";
import { AlertIcon } from "@/components/ui/icons";
import { Switch } from "@/components/ui/switch";
import type { Privacy } from "@/server/profile/service";
import { SettingRow, SettingsGroup } from "./setting-row";

type Patch = Partial<Privacy>;

/** Settings > Profile (docs/plan/04 §4.4). Switches apply at once and flip back with a Retry toast on failure. */
export function PrivacyForm({ initial }: { initial: Privacy }) {
  const { failed } = useListFeedback();
  const [state, setState] = useState(initial);
  const [birth, setBirth] = useState(initial.birthdate ?? "");
  const [birthError, setBirthError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const id = useId();

  const save = (patch: Patch, previous: Privacy) => {
    setState((s) => ({ ...s, ...patch }));
    startTransition(async () => {
      try {
        const result = await updatePrivacyAction(patch);
        if (!result.ok) {
          setState(previous);
          setBirthError("That isn't a valid date of birth.");
        }
      } catch {
        setState(previous);
        failed("Couldn't save. Check your connection.", () => {
          save(patch, previous);
        });
      }
    });
  };

  return (
    <SettingsGroup id="profile" title="Profile">
      <SettingRow
        label="Public profile"
        labelId={`${id}-public`}
        info="On: anyone can open your profile and see your stats. Off: only you can; to everyone else it doesn't exist."
      >
        <Switch
          labelledBy={`${id}-public`}
          checked={state.profilePublic}
          disabled={pending}
          onCheckedChange={(profilePublic) => {
            save({ profilePublic }, state);
          }}
        />
      </SettingRow>
      <SettingRow
        label="Show my age"
        labelId={`${id}-age`}
        info="Shows your age on your profile, never your birthdate. It needs a birthdate below."
      >
        <Switch
          labelledBy={`${id}-age`}
          checked={state.showAge}
          disabled={pending}
          onCheckedChange={(showAge) => {
            save({ showAge }, state);
          }}
        />
      </SettingRow>
      <SettingRow
        label="Birthdate"
        controlId={`${id}-birth`}
        info="Only used to work out your age. Nobody sees the date."
        note={
          birthError && (
            <p
              id={`${id}-birth-error`}
              className="text-danger flex items-start gap-1.5 text-xs"
            >
              <AlertIcon className="mt-px size-3.5 shrink-0" />
              {birthError}
            </p>
          )
        }
      >
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setBirthError(undefined);
            save({ birthdate: birth || null }, state);
          }}
        >
          <input
            id={`${id}-birth`}
            name="birthdate"
            type="date"
            value={birth}
            aria-invalid={birthError ? true : undefined}
            aria-describedby={birthError ? `${id}-birth-error` : undefined}
            onChange={(e) => {
              setBirth(e.target.value);
            }}
            className={cx(
              "bg-surface-2 text-ink h-11 rounded-md border px-3 text-base",
              birthError
                ? "border-danger shadow-[inset_0_0_0_1px_var(--color-danger)]"
                : "border-border-control",
            )}
          />
          <button
            type="submit"
            disabled={pending || birth === (state.birthdate ?? "")}
            className="bg-surface-2 border-border-control hover:bg-surface-3 disabled:text-ink-tertiary inline-flex h-11 items-center rounded-md border px-3.5 text-sm font-medium"
          >
            Save
          </button>
        </form>
      </SettingRow>
    </SettingsGroup>
  );
}
