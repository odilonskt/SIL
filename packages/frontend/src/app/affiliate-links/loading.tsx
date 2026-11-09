import { AffiliateLinksSkeleton } from "@/components/skeletons/page-skeletons";
import { RouteLoading } from "@/components/skeletons/route-loading";

export default function Loading() {
  return <RouteLoading title="Links de Afiliado" skeleton={AffiliateLinksSkeleton} />;
}
