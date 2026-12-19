import { Suspense } from "react";
import { SsoCallbackIndex } from "@/features/sso-callback";

export default function SsoCallbackPage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center text-xs">Loading SSO...</div>}>
      <SsoCallbackIndex />
    </Suspense>
  );
}
