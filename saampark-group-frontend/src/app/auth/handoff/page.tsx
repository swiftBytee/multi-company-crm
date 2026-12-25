"use client";

import * as React from "react";
import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { apiClient } from "@/common/utility/apiClient";
import { useAuthStore, type GroupCompanyChoice, type GroupUser } from "@/store/useAuthStore";

function GroupHandoffInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { setSession } = useAuthStore();
  const ranRef = React.useRef(false);

  React.useEffect(() => {
    if (ranRef.current) return;
    ranRef.current = true;
    const handoffToken = searchParams.get("token");
    if (!handoffToken) {
      router.replace("/dashboard");
      return;
    }
    apiClient
      .post<{ token: string; user: GroupUser; companies: GroupCompanyChoice[] }>(
        "/api/auth/handoff-exchange",
        { token: handoffToken }
      )
      .then((res) => {
        setSession(res.data.token, res.data.user, res.data.companies ?? []);
        router.replace("/dashboard");
      })
      .catch((err) => {
        toast.error(err instanceof Error ? err.message : "Session handoff expired — please sign in");
        router.replace("/login");
      });
  }, [searchParams, setSession, router]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-background">
      <div className="flex items-center gap-2 text-xs text-muted-foreground font-semibold">
        <span className="h-4 w-4 rounded-full border-2 border-primary/25 border-t-primary animate-spin" />
        Opening Group Control Plane...
      </div>
    </div>
  );
}

export default function GroupHandoffPage() {
  return (
    <Suspense fallback={null}>
      <GroupHandoffInner />
    </Suspense>
  );
}
