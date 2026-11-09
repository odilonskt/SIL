import { BodyLoading } from "@/components/skeletons/body-loading";
import { TicketsSkeleton } from "@/components/skeletons/page-skeletons";

export default function Loading() {
  return <BodyLoading skeleton={TicketsSkeleton} />;
}
