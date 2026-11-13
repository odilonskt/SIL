import { BodyLoading } from "@/components/skeletons/body-loading";
import { StaffSupportSkeleton } from "@/components/skeletons/page-skeletons";

export default function Loading() {
  return <BodyLoading skeleton={StaffSupportSkeleton} />;
}
