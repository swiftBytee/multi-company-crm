"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, CheckCircle2, ShieldCheck } from "lucide-react";
import { apiClient, getTenantDomain } from "@/common/utility/apiClient";
import {
  useTenantStore,
  type RolePermissionItem,
  type TenantCompany,
  type TenantRole,
  type TenantUser,
} from "@/store/useTenantStore";
import { Button } from "@/common/components/ui/button";

interface CallbackData {
  token: string;
  user: TenantUser;
  activeRole: TenantRole;
  company: TenantCompany;
  permissions: RolePermissionItem[];
}

export function SsoCallbackIndex() {
  const router = useRouter();
  const params = useSearchParams();
  const setSession = useTenantStore((s) => s.setSession);
  const calledRef = React.useRef(false);

  const [status, setStatus] = React.useState<"loading" | "success" | "error">("loading");
  const [errorMsg, setErrorMsg] = React.useState("");

  React.useEffect(() => {
    if (calledRef.current) return;
    calledRef.current = true;

    const code = params.get("code");
    if (!code) {
      setStatus("error");
      setErrorMsg("Missing SSO authorization code in URL.");
      return;
    }

    const domain = getTenantDomain();
    apiClient
      .post<CallbackData>("/api/auth/callback", { code, domain }, undefined, { skipAuth: true, domain })
      .then((res) => {
        setSession(res.data);
        setStatus("success");
        router.replace("/dashboard");
      })
      .catch((err) => {
        setStatus("error");
        setErrorMsg(err instanceof Error ? err.message : "SSO verification failed");
      });
  }, [params, router, setSession]);

  const groupLoginUrl = process.env.NEXT_PUBLIC_GROUP_LOGIN_URL || "http://localhost:3000/login";

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-background">
      <div className="surface-card max-w-md w-full p-6 text-center space-y-3">
        {status === "loading" && (
          <>
            <div className="w-11 h-11 rounded-sm bg-primary/10 text-primary border border-primary/25 flex items-center justify-center mx-auto">
              <ShieldCheck size={20} />
            </div>
            <h1 className="text-sm font-bold text-foreground">Completing Single Sign-On...</h1>
            <p className="text-xs text-muted-foreground">Exchanging 30-second verification code with Saampark Group.</p>
            <div className="flex justify-center pt-1">
              <span className="h-5 w-5 rounded-full border-2 border-primary/25 border-t-primary animate-spin" />
            </div>
          </>
        )}
        {status === "success" && (
          <>
            <div className="w-11 h-11 rounded-sm bg-emerald-500/10 text-emerald-600 border border-emerald-500/25 flex items-center justify-center mx-auto">
              <CheckCircle2 size={20} />
            </div>
            <h1 className="text-sm font-bold text-foreground">Session Established</h1>
            <p className="text-xs text-muted-foreground">Redirecting to your dashboard...</p>
          </>
        )}
        {status === "error" && (
          <>
            <div className="w-11 h-11 rounded-sm bg-rose-500/10 text-rose-600 border border-rose-500/25 flex items-center justify-center mx-auto">
              <AlertCircle size={20} />
            </div>
            <h1 className="text-sm font-bold text-foreground">SSO Handoff Failed</h1>
            <p className="text-xs text-muted-foreground">{errorMsg}</p>
            <a href={groupLoginUrl} className="inline-block pt-2">
              <Button size="sm">Return to Group Login</Button>
            </a>
          </>
        )}
      </div>
    </div>
  );
}
