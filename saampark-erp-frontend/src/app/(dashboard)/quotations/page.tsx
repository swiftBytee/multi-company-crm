import { Suspense } from "react";
import { QuotationsIndex } from "@/features/quotations";
import { PageShellSkeleton } from "@/common/components/Skeleton";

export default function Page() {
  return (
    <Suspense fallback={<PageShellSkeleton />}>
      <QuotationsIndex />
    </Suspense>
  );
}
