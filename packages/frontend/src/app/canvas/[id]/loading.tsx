import { CanvasEditorSkeleton } from "@/components/canvas/canvas-skeletons";
import { RouteLoading } from "@/components/skeletons/route-loading";

export default function Loading() {
  return <RouteLoading titleKey="canvas" skeleton={CanvasEditorSkeleton} />;
}
