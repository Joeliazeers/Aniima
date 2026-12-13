"use client";

import {
  useActionState,
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
} from "react";
import { userAction, type UserActionState } from "@/app/(app)/admin/actions";
import { Menu, MenuItem, MenuSeparator } from "@/components/ui/menu";
import { MoreIcon } from "@/components/ui/icons";

// Users → a row's More menu (DESIGN.md "Admin"). Disable and Reset password confirm in a modal dialog;
// the temporary password is shown there once, then exists nowhere the admin can see again.

type Op = "disable" | "enable" | "reset_password" | "reset_cooldown";

const BUTTON =
  "inline-flex h-11 items-center justify-center rounded-md px-3.5 text-sm font-medium";
const SECONDARY = `${BUTTON} bg-surface-1 border-border-control hover:bg-surface-2 border`;
const DONE: Partial<Record<Op, string>> = {
  enable: "Enabled.",
  reset_cooldown: "Recommendation cooldown reset.",
  disable: "Disabled and signed out.",
  reset_password: "Password reset.",
};
const ERROR = {
  not_found: "This account no longer exists.",
  self: "Not on your own account.",
  no_password_login: "This account has no password login to reset.",
} as const;

export function UserActions({
  id,
  username,
  disabled,
  self,
}: {
  id: string;
  username: string;
  disabled: boolean;
  self: boolean;
}) {
  const [state, action, pending] = useActionState<UserActionState, FormData>(
    userAction,
    undefined,
  );
  const [, startTransition] = useTransition();
  const [confirm, setConfirm] = useState<"disable" | "reset_password" | null>(
    null,
  );
  const [last, setLast] = useState<Op | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  // The table and the phone list both render a row's actions: ids must stay unique per instance.
  const titleId = useId();
  const result = state?.result;
  // Closing the dialog dismisses this response's password; it is never shown again.
  const [dismissed, setDismissed] = useState<UserActionState>(undefined);
  const password =
    result?.ok && state !== dismissed ? result.password : undefined;
  const open = confirm !== null || password !== undefined;

  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal();
    if (!open) dialog.current?.close();
  }, [open, password]);

  const run = (op: Op) => {
    const form = new FormData();
    form.set("userId", id);
    form.set("op", op);
    setLast(op);
    setConfirm(null);
    startTransition(() => {
      action(form);
    });
  };

  return (
    <div className="flex items-center justify-end gap-2">
      <p role="status" className="text-ink-subtle text-xs">
        {result && !result.ok
          ? ERROR[result.error]
          : result?.ok && last && !password
            ? DONE[last]
            : ""}
      </p>
      <Menu
        align="end"
        label={`More actions for @${username}`}
        triggerClassName="text-ink-subtle hover:text-ink hover:bg-surface-2 grid size-11 place-items-center rounded-md"
        trigger={<MoreIcon className="size-4" />}
      >
        <MenuItem
          onSelect={() => {
            run("reset_cooldown");
          }}
        >
          Reset recommendation cooldown
        </MenuItem>
        {!self && (
          <>
            <MenuItem
              onSelect={() => {
                setConfirm("reset_password");
              }}
            >
              Reset password…
            </MenuItem>
            <MenuSeparator />
            {disabled ? (
              <MenuItem
                onSelect={() => {
                  run("enable");
                }}
              >
                Enable account
              </MenuItem>
            ) : (
              <MenuItem
                tone="danger"
                onSelect={() => {
                  setConfirm("disable");
                }}
              >
                Disable account…
              </MenuItem>
            )}
          </>
        )}
      </Menu>
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        onClose={() => {
          setConfirm(null);
          setDismissed(state);
        }}
        className="bg-surface-3 text-ink border-hairline-strong m-auto whitespace-normal w-[min(28rem,calc(100%-2rem))] rounded-lg border p-6 text-left backdrop:bg-semantic-overlay"
      >
        {password ? (
          <div className="grid gap-4">
            <h2 id={titleId} className="text-lg font-semibold tracking-tight">
              Temporary password for @{username}
            </h2>
            <input
              readOnly
              value={password}
              aria-label="Temporary password"
              onFocus={(e) => {
                e.currentTarget.select();
              }}
              className="bg-surface-1 border-border-control h-11 w-full rounded-md border px-3 font-mono text-base"
            />
            <p className="text-ink-muted text-sm">
              Shown once: pass it on privately. Their old sessions have ended.
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                className={SECONDARY}
                onClick={() => {
                  void navigator.clipboard.writeText(password);
                }}
              >
                Copy
              </button>
              <button
                type="button"
                className={`${BUTTON} bg-primary text-on-primary hover:bg-primary-hover`}
                onClick={() => dialog.current?.close()}
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <div className="grid gap-4">
            <h2 id={titleId} className="text-lg font-semibold tracking-tight">
              {confirm === "disable"
                ? `Disable @${username}?`
                : `Reset @${username}'s password?`}
            </h2>
            <p className="text-ink-muted text-sm">
              {confirm === "disable"
                ? "They're signed out at once and can't sign in until you enable the account. Their list stays."
                : "Their sessions end and their current password stops working. You'll see a temporary one to pass on."}
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                className={SECONDARY}
                onClick={() => dialog.current?.close()}
              >
                Cancel
              </button>
              <button
                type="button"
                aria-busy={pending || undefined}
                className={`${BUTTON} bg-danger-fill text-on-primary`}
                onClick={() => {
                  if (confirm) run(confirm);
                }}
              >
                {confirm === "disable" ? "Disable account" : "Reset password"}
              </button>
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}
