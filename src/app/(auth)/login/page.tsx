import type { Metadata } from "next";
import Link from "next/link";
import { config } from "@/config";
import { LoginForm } from "@/components/auth/login-form";

export const metadata: Metadata = { title: "Log in · aniima" };

export default function LoginPage() {
  return (
    <>
      <h1 className="mb-8 text-2xl font-semibold tracking-tight">Log in</h1>
      <LoginForm usernameMaxLength={config.auth.usernameMaxLength} />
      <p className="text-ink-subtle mt-8 text-sm">
        No account?{" "}
        <Link
          href="/register"
          className="text-link underline underline-offset-4 hover:no-underline"
        >
          Create one
        </Link>
      </p>
    </>
  );
}
