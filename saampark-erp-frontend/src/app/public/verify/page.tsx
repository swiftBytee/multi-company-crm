import { Suspense } from "react";
import { PublicVerifyIndex } from "@/features/public-verify";

export default function PublicVerifyPage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center text-xs">Loading verification...</div>}>
      <PublicVerifyIndex />
    </Suspense>
  );
}
