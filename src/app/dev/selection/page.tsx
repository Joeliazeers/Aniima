import { notFound } from "next/navigation";
import { nodeEnv } from "@/lib/env";
import { Gallery } from "./gallery";

// Dev-only fixture for the selection components (visual checks and e2e).
export default function SelectionPage() {
  if (nodeEnv() === "production") notFound();
  return <Gallery />;
}
