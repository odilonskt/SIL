import { BodyLoading } from "@/components/skeletons/body-loading";
import { UsersSkeleton } from "@/components/skeletons/page-skeletons";

export default function Loading() {
  return <BodyLoading skeleton={UsersSkeleton} />;
}
