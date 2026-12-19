"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, ShieldAlert } from "lucide-react";
import { apiClient } from "@/common/utility/apiClient";
import { Button } from "@/common/components/ui/button";

interface VerifyResult {
  verified: boolean;
  docType: string;
  documentNumber: string;
  holderName: string;
  issuedDate: string;
  statusLabel: string;
  summary?: Record<string, unknown>;
}

export function PublicVerifyIndex() {
  const params = useSearchParams();
  const token = params.get("token") || "";
  const id = params.get("id") || "";
  const type = params.get("type") || "";

  const [state, setState] = React.useState<{ loading: boolean; data: VerifyResult | null; error: string }>({
    loading: true, data: null, error: "",
  });

  React.useEffect(() => {
    if (!token && !(id && type)) {
      setState({ loading: false, data: null, error: "Provide a valid QR token or document ID." });
      return;
    }
    apiClient
      .get<VerifyResult>("/api/documents/public/verify", { token, id, type }, { skipAuth: true })
      .then((res) => setState({ loading: false, data: res.data, error: "" }))
      .catch((err) => setState({ loading: false, data: null, error: err instanceof Error ? err.message : "Invalid QR code" }));
  }, [token, id, type]);

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-background">
      <div className="surface-card max-w-lg w-full p-6 space-y-4">
        {state.loading ? (
          <p className="text-xs text-muted-foreground text-center py-6">Verifying document authenticity...</p>
        ) : state.error || !state.data ? (
          <div className="text-center space-y-2">
            <ShieldAlert size={36} className="text-rose-600 mx-auto" />
            <h1 className="text-base font-extrabold text-foreground">Verification Failed</h1>
            <p className="text-xs text-muted-foreground">{state.error}</p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center gap-3 pb-3 border-b border-border">
              {state.data.verified ? (
                <CheckCircle2 size={32} className="text-emerald-600 shrink-0" />
              ) : (
                <ShieldAlert size={32} className="text-rose-600 shrink-0" />
              )}
              <div>
                <h1 className="text-base font-extrabold text-foreground">
                  {state.data.verified ? "Authentic Document Verified" : "Document Invalid / Revoked"}
                </h1>
                <p className="text-xs font-semibold text-muted-foreground">{state.data.statusLabel}</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div><p className="text-muted-foreground">Type</p><p className="font-bold">{state.data.docType}</p></div>
              <div><p className="text-muted-foreground">Document No.</p><p className="font-mono font-bold">{state.data.documentNumber}</p></div>
              <div><p className="text-muted-foreground">Holder</p><p className="font-bold">{state.data.holderName}</p></div>
              <div><p className="text-muted-foreground">Issued Date</p><p className="font-bold">{String(state.data.issuedDate).slice(0, 10)}</p></div>
            </div>
            <div className="flex justify-end no-print pt-2">
              <Button variant="secondary" size="sm" onClick={() => window.print()}>Print Verification</Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
