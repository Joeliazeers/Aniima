"use client";

import { type ComponentProps, useState } from "react";
import { EyeIcon, EyeOffIcon } from "@/components/ui/icons";
import { TextField } from "@/components/ui/text-field";

type PasswordFieldProps = Omit<ComponentProps<typeof TextField>, "type">;

/** A TextField whose value the user can reveal, so a long password can be checked before submitting. */
export function PasswordField(props: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOffIcon : EyeIcon;
  return (
    <TextField
      {...props}
      type={visible ? "text" : "password"}
      trailing={
        <button
          type="button"
          aria-label="Show password"
          aria-pressed={visible}
          onClick={() => {
            setVisible((v) => !v);
          }}
          className="text-ink-subtle hover:text-ink absolute inset-y-0 right-0 inline-flex w-11 items-center justify-center rounded-md"
        >
          <Icon className="size-4" />
        </button>
      }
    />
  );
}
