import { Suspense } from "react";

import { StatusTokenAction } from "@/components/status/status-token-action";

export default function Page() {
  return (
    <Suspense>
      <StatusTokenAction action="unsubscribe" />
    </Suspense>
  );
}
