import { BodyLoading } from "@/components/skeletons/body-loading";
import { CouponsSkeleton } from "@/components/skeletons/page-skeletons";

export default function Loading() {
  return <BodyLoading skeleton={CouponsSkeleton} />;
}
