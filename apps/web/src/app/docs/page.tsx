import { DocsPageView } from "@/components/docs-view";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata("docs");

export default function Page() {
  return <DocsPageView />;
}
