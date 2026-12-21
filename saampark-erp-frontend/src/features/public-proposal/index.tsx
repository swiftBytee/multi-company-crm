"use client";

import * as React from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, MessageSquareWarning, XCircle } from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "@/common/utility/apiClient";
import { Button } from "@/common/components/ui/button";
import { Textarea } from "@/common/components/ui/textarea";
import { StatusBadge } from "@/common/components/StatusBadge";
import { DocumentPreviewSkeleton } from "@/common/components/Skeleton";

interface PublicQuote {
  quotationNo: string;
  docType: string;
  billingType: string;
  grandTotal: number;
  status: string;
  validUntil: string;
  items: Array<{ id: string; description: string; durationCycles: number; unitPrice: number; lineTotal: number }>;
}

export function PublicProposalIndex({ token }: { token: string }) {
  const qc = useQueryClient();
  const [remarks, setRemarks] = React.useState("");

  const { data, isLoading, error } = useQuery({
    queryKey: ["public-proposal", token],
    queryFn: async () =>
      (await apiClient.get<PublicQuote>(`/api/sales/public/quotations/${token}`, undefined, { skipAuth: true })).data,
  });

  const respondMut = useMutation({
    mutationFn: async (action: "ACCEPT" | "REQUEST_REVISION" | "REJECT") =>
      apiClient.post(`/api/sales/public/quotations/${token}/respond`, { action, remarks }, undefined, { skipAuth: true }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["public-proposal", token] });
      toast.success("Response submitted cleanly");
      setRemarks("");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed"),
  });

  return (
    <div className="min-h-screen bg-background p-4 flex items-center justify-center">
      <div className="surface-card max-w-2xl w-full p-6 space-y-4">
        {isLoading ? (
          <DocumentPreviewSkeleton />
        ) : error || !data ? (
          <p className="text-xs text-danger text-center py-8">{error instanceof Error ? error.message : "Invalid proposal link"}</p>
        ) : (
          <>
            <div className="flex items-start justify-between gap-2 pb-3 border-b border-border">
              <div>
                <h1 className="text-lg font-extrabold">{data.docType} • {data.quotationNo}</h1>
                <p className="text-xs text-muted-foreground">Valid until {String(data.validUntil).slice(0, 10)} • {data.billingType}</p>
              </div>
              <StatusBadge status={data.status} />
            </div>
            <div className="border border-border rounded-sm overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-muted border-b border-border"><tr><th className="p-2 text-left">Item</th><th className="p-2 text-right">Qty/Cycles</th><th className="p-2 text-right">Line Total</th></tr></thead>
                <tbody className="divide-y divide-border/70">
                  {data.items.map((it) => <tr key={it.id}><td className="p-2">{it.description}</td><td className="p-2 text-right">{it.durationCycles}</td><td className="p-2 text-right">₹{Number(it.lineTotal).toLocaleString("en-IN")}</td></tr>)}
                </tbody>
              </table>
            </div>
            <div className="text-right text-base font-extrabold">Grand Total: ₹{Number(data.grandTotal).toLocaleString("en-IN")}</div>
            <Textarea value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Optional comment or revision notes..." />
            <div className="flex flex-wrap gap-2 justify-end">
              <Button variant="danger" size="sm" onClick={() => respondMut.mutate("REJECT")} isLoading={respondMut.isPending}><XCircle size={13} /> Reject</Button>
              <Button variant="secondary" size="sm" onClick={() => respondMut.mutate("REQUEST_REVISION")} isLoading={respondMut.isPending}><MessageSquareWarning size={13} /> Request Revision</Button>
              <Button variant="success" size="sm" onClick={() => respondMut.mutate("ACCEPT")} isLoading={respondMut.isPending}><Check size={13} /> Accept Proposal</Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
