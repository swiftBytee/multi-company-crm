import { Suspense } from "react";
import { PublicVerifyIndex } from "@/features/public-verify";
import { DocumentPreviewSkeleton } from "@/common/components/Skeleton";

export default function PublicVerifyPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-background p-6 flex items-center justify-center">
          <div className="max-w-3xl w-full">
            <DocumentPreviewSkeleton />
          </div>
        </div>
      }
    >
      <PublicVerifyIndex />
    </Suspense>
  );
}
