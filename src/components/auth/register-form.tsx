"use client";

import { TextField } from "@/components/ui/text-field";
import { PasswordField } from "./password-field";
import { FormError, SubmitButton } from "./submit-button";
import { useAuthSubmit } from "./use-auth-submit";

export interface RegisterRules {
  usernameMinLength: number;
  usernameMaxLength: number;
  /** HTML `pattern`; the server lowercases first, so it accepts capitals too. */
  usernamePattern: string;
  passwordMinLength: number;
  displayNameMaxLength: number;
}

export function RegisterForm({ rules }: { rules: RegisterRules }) {
  const { onSubmit, pending, errors } = useAuthSubmit("/sign-up/email");
  return (
    <form method="post" onSubmit={onSubmit} className="grid gap-5">
      <TextField
        label="Username"
        name="username"
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        required
        minLength={rules.usernameMinLength}
        maxLength={rules.usernameMaxLength}
        pattern={rules.usernamePattern}
        hint={`${String(rules.usernameMinLength)}–${String(rules.usernameMaxLength)} characters: letters, numbers and underscores.`}
        error={errors.fields.username}
      />
      <PasswordField
        label="Password"
        name="password"
        autoComplete="new-password"
        required
        minLength={rules.passwordMinLength}
        hint={`At least ${String(rules.passwordMinLength)} characters.`}
        error={errors.fields.password}
      />
      <TextField
        label="Display name (optional)"
        name="displayName"
        autoComplete="nickname"
        maxLength={rules.displayNameMaxLength}
        hint="Shown on your profile. Leave it empty to use your username."
        error={errors.fields.displayName}
      />
      <FormError message={errors.form} />
      <SubmitButton pending={pending}>Create account</SubmitButton>
    </form>
  );
}
