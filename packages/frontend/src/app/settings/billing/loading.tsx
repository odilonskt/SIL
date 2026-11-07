import { BillingSkeleton } from "@/components/skeletons/page-skeletons";
import { RouteLoading } from "@/components/skeletons/route-loading";

export default function Loading() {
  return <RouteLoading title="Assinatura e pagamentos" skeleton={BillingSkeleton} />;
}
