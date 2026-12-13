import type { ReactNode } from "react";
import { InfoTip } from "./info-tip";

/** DESIGN.md Settings `settings-group`: a titled `surface-1` panel of rows. `id` is the page anchor. */
export function SettingsGroup({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={`${id}-title`} id={id} className="scroll-mt-20">
      <h2 id={`${id}-title`} className="mb-2 text-lg font-semibold">
        {title}
      </h2>
      <div className="bg-surface-1 rounded-lg px-4">{children}</div>
    </section>
  );
}

/**
 * DESIGN.md Settings `setting-row`: the label and its (i) on the left, the control on the right; on phones the
 * control wraps under the label. `controlId` makes the label a <label> for a native control; otherwise its
 * `labelId` names the control (a switch, a group of buttons). `note` is a full-width line under the row.
 */
export function SettingRow({
  label,
  info,
  controlId,
  labelId,
  note,
  children,
}: {
  label: string;
  info: ReactNode;
  controlId?: string;
  labelId?: string;
  note?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="border-hairline flex min-h-16 flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t py-2.5 first:border-t-0">
      <div className="relative flex items-center gap-0.5">
        {controlId ? (
          <label htmlFor={controlId} className="text-sm font-medium">
            {label}
          </label>
        ) : (
          <span id={labelId} className="text-sm font-medium">
            {label}
          </span>
        )}
        <InfoTip label={label}>{info}</InfoTip>
      </div>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
      {note !== undefined && <div className="basis-full text-sm">{note}</div>}
    </div>
  );
}
