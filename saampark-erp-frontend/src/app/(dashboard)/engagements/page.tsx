import { Suspense } from "react";
import { EngagementsIndex } from "@/features/engagements";
import { PageShellSkeleton } from "@/common/components/Skeleton";

export default function Page() {
  return (
    <Suspense fallback={<PageShellSkeleton />}>
      <EngagementsIndex />
    </Suspense>
  );
}
