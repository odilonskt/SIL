import { BodyLoading } from "@/components/skeletons/body-loading";
import { AdminProductsSkeleton } from "@/components/skeletons/page-skeletons";

export default function Loading() {
  return <BodyLoading skeleton={AdminProductsSkeleton} />;
}
