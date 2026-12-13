"use client";

import { useRouter } from "next/navigation";
import { type SubmitEvent, useEffect, useRef, useState } from "react";
import {
  type AuthErrors,
  authErrorsFrom,
  NO_ERRORS,
  OFFLINE_ERROR,
} from "./auth-errors";

/** After sign-in: the signed-in landing (docs/plan/04 §4.5). */
const AFTER_AUTH = "/home";

/**
 * Posts the form to Better Auth's own endpoint, not a server action: its rate limiter only runs on
 * HTTP requests to /api/auth (docs/plan/04 §4.1).
 */
export function useAuthSubmit(endpoint: string) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<AuthErrors>(NO_ERRORS);
  const formRef = useRef<HTMLFormElement | null>(null);

  // A field error moves focus to the first field it names; a form error is announced by its role="alert".
  useEffect(() => {
    formRef.current
      ?.querySelector<HTMLInputElement>('[aria-invalid="true"]')
      ?.focus();
  }, [errors]);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    formRef.current = event.currentTarget;
    setPending(true);
    setErrors(NO_ERRORS);
    try {
      const res = await fetch(`/api/auth${endpoint}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(
          Object.fromEntries(new FormData(event.currentTarget)),
        ),
      });
      if (res.ok) {
        // Stays pending through the navigation, so the button can't be pressed twice.
        router.replace(AFTER_AUTH);
        router.refresh();
        return;
      }
      const body = (await res.json().catch(() => null)) as Parameters<
        typeof authErrorsFrom
      >[1];
      setErrors(
        authErrorsFrom(res.status, body, res.headers.get("x-retry-after")),
      );
    } catch {
      setErrors(OFFLINE_ERROR);
    }
    setPending(false);
  }

  const onSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    void submit(event);
  };
  return { onSubmit, pending, errors };
}
