import type { Metadata } from "next";
import {
  MediaDetailPage,
  mediaDetailMetadata,
} from "@/components/media/detail-page";

export const generateMetadata = ({
  params,
}: PageProps<"/manga/[id]/[[...slug]]">): Promise<Metadata> =>
  mediaDetailMetadata("manga", params);

export default function Page({ params }: PageProps<"/manga/[id]/[[...slug]]">) {
  return <MediaDetailPage kind="manga" params={params} />;
}
