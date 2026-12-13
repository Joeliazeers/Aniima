/** What a failed /api/auth call means for the form: one message per field, or one for the whole form. */
export interface AuthErrors {
  form?: string;
  fields: Partial<Record<string, string>>;
}

export const NO_ERRORS: AuthErrors = { fields: {} };

export const OFFLINE_ERROR: AuthErrors = {
  form: "Couldn't reach the server. Check your connection and try again.",
  fields: {},
};

const FIELD_CODES: Record<string, { field: string; message: string }> = {
  USERNAME_IS_ALREADY_TAKEN: {
    field: "username",
    message: "That username is taken. Try another.",
  },
};

interface ErrorBody {
  message?: unknown;
  code?: unknown;
  field?: unknown;
}

/** Maps Better Auth's error response (and our sign-up hook's `field`) onto the form. */
export function authErrorsFrom(
  status: number,
  body: ErrorBody | null,
  retryAfter: string | null,
): AuthErrors {
  if (status === 429) {
    return {
      form: `Too many attempts. Try again ${waitText(Number(retryAfter))}.`,
      fields: {},
    };
  }
  const message =
    typeof body?.message === "string" && body.message
      ? body.message
      : "Something went wrong. Try again.";
  const byCode = typeof body?.code === "string" ? FIELD_CODES[body.code] : null;
  if (byCode) return { fields: { [byCode.field]: byCode.message } };
  if (typeof body?.field === "string") {
    return { fields: { [body.field]: message } };
  }
  return { form: message, fields: {} };
}

const MINUTE = 60;

/** "in 42 seconds" / "in 60 minutes": the sign-up window is an hour, and 3579 seconds reads as noise. */
function waitText(seconds: number): string {
  if (!(seconds > 0)) return "in a moment";
  if (seconds < 2 * MINUTE) return `in ${String(seconds)} seconds`;
  return `in ${String(Math.ceil(seconds / MINUTE))} minutes`;
}
