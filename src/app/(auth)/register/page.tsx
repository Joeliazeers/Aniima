import type { Metadata } from "next";
import Link from "next/link";
import { config } from "@/config";
import { RegisterForm } from "@/components/auth/register-form";
import { USERNAME_INPUT_PATTERN } from "@/server/auth/credentials";

export const metadata: Metadata = { title: "Create account · aniima" };

export default function RegisterPage() {
  const { auth } = config;
  return (
    <>
      <h1 className="mb-8 text-2xl font-semibold tracking-tight">
        Create account
      </h1>
      <RegisterForm
        rules={{
          usernameMinLength: auth.usernameMinLength,
          usernameMaxLength: auth.usernameMaxLength,
          usernamePattern: USERNAME_INPUT_PATTERN,
          passwordMinLength: auth.passwordMinLength,
          displayNameMaxLength: auth.displayNameMaxLength,
        }}
      />
      <p className="text-ink-subtle mt-8 text-sm">
        Have an account?{" "}
        <Link
          href="/login"
          className="text-link underline underline-offset-4 hover:no-underline"
        >
          Log in
        </Link>
      </p>
    </>
  );
}
