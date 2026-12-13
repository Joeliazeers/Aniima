import { cx } from "@/components/ui/cx";

// Shared by the client rows and the server-rendered header row.

/** Every row and the header share one template, so the columns line up across rows and pages. */
export const rowGrid = (showStatus: boolean) =>
  cx(
    "grid grid-cols-[4rem_minmax(0,1fr)] items-center gap-x-3 lg:gap-x-4",
    showStatus
      ? "lg:grid-cols-[2rem_minmax(0,1fr)_8rem_11rem_3rem_5rem_7rem_7rem_2.75rem]"
      : "lg:grid-cols-[2rem_minmax(0,1fr)_11rem_3rem_5rem_7rem_7rem_2.75rem]",
  );
