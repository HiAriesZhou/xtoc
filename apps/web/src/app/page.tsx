import { HomePage } from "@/components/home-page";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata("home");

export default function Page() {
  return <HomePage />;
}
