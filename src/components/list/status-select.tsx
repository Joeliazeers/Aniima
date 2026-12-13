"use client";

import {
  ChevronDownIcon,
  CheckIcon,
  PencilIcon,
  PlusIcon,
} from "@/components/ui/icons";
import { Menu, MenuItem, MenuSeparator } from "@/components/ui/menu";
import {
  LIST_STATUSES,
  type ListStatus,
  type MediaTotals,
} from "@/server/list/rules";
import { STATUS_ICON, STATUS_TEXT, statusLabel } from "./status";

interface Props {
  kind: MediaTotals["kind"];
  /** null = not on the list yet: adding is one click to any status (plan 04 §4.3). */
  status: ListStatus | null;
  onStatus: (status: ListStatus) => void;
  onEdit: () => void;
  onRemove: () => void;
}

/** The status items of a list menu, shared by StatusSelect and a card's More menu (DESIGN.md status-select). */
export function StatusItems({
  kind,
  status,
  onStatus,
  onEdit,
  onRemove,
}: Props) {
  return (
    <>
      {LIST_STATUSES.map((s) => {
        const Icon = STATUS_ICON[s];
        return (
          <MenuItem
            key={s}
            checked={s === status}
            onSelect={() => {
              if (s !== status) onStatus(s);
            }}
            icon={<Icon className={`size-4 ${STATUS_TEXT[s]}`} />}
          >
            <span className="flex items-center justify-between gap-2">
              {statusLabel(s, kind)}
              {s === status && <CheckIcon className="size-4" />}
            </span>
          </MenuItem>
        );
      })}
      <MenuSeparator />
      <MenuItem onSelect={onEdit} icon={<PencilIcon className="size-4" />}>
        {status === null ? "More options…" : "Edit entry…"}
      </MenuItem>
      {status !== null && (
        <MenuItem onSelect={onRemove} tone="danger">
          Remove from list
        </MenuItem>
      )}
    </>
  );
}

/** StatusSelect (plan 06): a 44px button showing the status, opening the status menu. */
export function StatusSelect(props: Props & { title: string }) {
  const { kind, status, title } = props;
  const Icon = status === null ? PlusIcon : STATUS_ICON[status];
  const label = status === null ? "Add to list" : statusLabel(status, kind);
  return (
    <Menu
      label={`${label}: change list status of ${title}`}
      triggerClassName="bg-surface-1 border-border-control hover:bg-surface-2 inline-flex h-11 items-center gap-2 rounded-md border px-3 text-sm font-medium"
      trigger={
        <>
          <Icon
            className={`size-4 ${status === null ? "" : STATUS_TEXT[status]}`}
          />
          {label}
          <ChevronDownIcon className="text-ink-subtle size-4" />
        </>
      }
    >
      <StatusItems {...props} />
    </Menu>
  );
}
