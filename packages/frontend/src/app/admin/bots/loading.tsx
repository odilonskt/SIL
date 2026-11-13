import { BodyLoading } from "@/components/skeletons/body-loading";
import { BotsSkeleton } from "@/components/skeletons/page-skeletons";

export default function Loading() {
  return <BodyLoading skeleton={BotsSkeleton} />;
}
