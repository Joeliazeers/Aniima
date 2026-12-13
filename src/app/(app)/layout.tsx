import type { ReactNode } from "react";
import { ListFeedbackProvider } from "@/components/list/list-feedback";

/** The signed-in app's pages: the list undo history and toast live here, not on the landing page. */
export default function AppLayout({ children }: { children: ReactNode }) {
  return <ListFeedbackProvider>{children}</ListFeedbackProvider>;
}
