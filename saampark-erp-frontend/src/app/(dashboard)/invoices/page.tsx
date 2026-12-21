import { Suspense } from "react";
import { InvoicesIndex } from "@/features/invoices";
import { PageShellSkeleton } from "@/common/components/Skeleton";

export default function Page() {
  return (
    <Suspense fallback={<PageShellSkeleton />}>
      <InvoicesIndex />
    </Suspense>
  );
}
