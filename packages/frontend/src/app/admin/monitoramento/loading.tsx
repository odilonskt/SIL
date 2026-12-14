import { BodyLoading } from "@/components/skeletons/body-loading";
import { MonitoringSkeleton } from "@/components/skeletons/page-skeletons";

export default function Loading() {
  return <BodyLoading skeleton={MonitoringSkeleton} />;
}
