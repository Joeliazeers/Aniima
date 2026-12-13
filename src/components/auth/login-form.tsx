"use client";

import { TextField } from "@/components/ui/text-field";
import { PasswordField } from "./password-field";
import { FormError, SubmitButton } from "./submit-button";
import { useAuthSubmit } from "./use-auth-submit";

export function LoginForm({
  usernameMaxLength,
}: {
  usernameMaxLength: number;
}) {
  const { onSubmit, pending, errors } = useAuthSubmit("/sign-in/username");
  // method="post": a submit before hydration must not put the password in the URL (history, logs).
  return (
    <form method="post" onSubmit={onSubmit} className="grid gap-5">
      <TextField
        label="Username"
        name="username"
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        required
        maxLength={usernameMaxLength}
        error={errors.fields.username}
      />
      <PasswordField
        label="Password"
        name="password"
        autoComplete="current-password"
        required
        hint="Forgot it? Ask the admin to reset it."
        error={errors.fields.password}
      />
      <FormError message={errors.form} />
      <SubmitButton pending={pending}>Log in</SubmitButton>
    </form>
  );
}
