import type { Metadata } from "next";
import {
  MediaDetailPage,
  mediaDetailMetadata,
} from "@/components/media/detail-page";

export const generateMetadata = ({
  params,
}: PageProps<"/anime/[id]/[[...slug]]">): Promise<Metadata> =>
  mediaDetailMetadata("anime", params);

export default function Page({ params }: PageProps<"/anime/[id]/[[...slug]]">) {
  return <MediaDetailPage kind="anime" params={params} />;
}
