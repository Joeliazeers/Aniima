"use server";

import { updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { config } from "@/config";
import { requireUser } from "@/server/auth/guards";
import { FORMATS } from "@/server/catalog/browse-query";
import { listHref } from "@/server/list/list-query";
import { LIST_STATUSES } from "@/server/list/rules";
import { addCustomEntry } from "@/server/list/service";
import { profileTag } from "@/server/profile/service";

export interface CustomEntryState {
  errors: Partial<Record<"title" | "total" | "format", string>>;
}

const formSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, "Give the title a name")
      .max(config.list.customTitleMaxLength, "That title is too long"),
    kind: z.enum(["anime", "manga"]),
    format: z.string(),
    total: z
      .string()
      .trim()
      .transform((v) => (v === "" ? null : Number(v)))
      .pipe(
        z
          .int32("Use a whole number")
          .positive("Use a whole number above 0")
          .nullable(),
      ),
    status: z.enum(LIST_STATUSES),
  })
  .transform(({ format, ...rest }) => ({
    ...rest,
    // Only a format of the chosen kind is kept; "" (or another kind's) means none.
    format: FORMATS[rest.kind].find((f) => f === format) ?? null,
  }));

/** "Can't find it? Add custom" (04 §4.3): Zod → requireUser() → one service call → /list. */
export async function createCustomEntry(
  _previous: CustomEntryState,
  form: FormData,
): Promise<CustomEntryState> {
  const parsed = formSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) {
    const fields = z.flattenError(parsed.error).fieldErrors;
    return { errors: { title: fields.title?.[0], total: fields.total?.[0] } };
  }
  const user = await requireUser();
  const result = await addCustomEntry(user.id, parsed.data);
  if (!result.ok)
    return {
      errors: {
        total:
          result.error === "needs_total"
            ? "A completed title needs its last episode or chapter"
            : "That didn't fit the list rules; check the numbers",
      },
    };
  updateTag(profileTag(user.id));
  redirect(
    listHref({
      kind: parsed.data.kind,
      status: parsed.data.status,
      reverse: false,
      sort: "updated",
      q: "",
    }),
  );
}
