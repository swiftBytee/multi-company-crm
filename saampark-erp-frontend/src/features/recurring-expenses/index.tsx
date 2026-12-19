"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { CheckCircle2, Plus, Repeat } from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "@/common/utility/apiClient";
import { AppPopup } from "@/common/components/AppPopup";
import { Card, CardContent, CardHeader, CardTitle } from "@/common/components/ui/card";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";
import { StatusBadge } from "@/common/components/StatusBadge";
import { Badge } from "@/common/components/ui/badge";

interface RecSchedule {
  id: string;
  scheduleCode: string;
  ownerScope: string;
  title: string;
  expectedAmount: number | string | null;
  recurrenceUnit: string;
  status: string;
  occurrences: Array<{ id: string; cycleNo: number; dueDate: string; status: string }>;
}

const recSchema = z.object({
  ownerScope: z.enum(["PERSONAL_OWN", "COMPANY", "BRANCH"]),
  title: z.string().min(2),
  vendorOrPayee: z.string().optional(),
  expectedAmount: z.number().min(0).optional().or(z.nan()),
  recurrenceUnit: z.enum(["MONTHLY", "QUARTERLY", "HALF_YEARLY", "YEARLY"]),
  startDate: z.string().min(8),
});
type RecValues = z.infer<typeof recSchema>;

export function RecurringExpensesIndex() {
  const qc = useQueryClient();
  const [open, setOpen] = React.useState(false);

  const { data = [], isLoading } = useQuery({
    queryKey: ["erp-recurring"],
    queryFn: async () => (await apiClient.get<RecSchedule[]>("/api/recurring-expenses/schedules")).data,
  });

  const createMut = useMutation({
    mutationFn: async (v: RecValues) =>
      apiClient.post("/api/recurring-expenses/schedules", {
        ...v,
        expectedAmount: typeof v.expectedAmount === "number" && !Number.isNaN(v.expectedAmount) ? v.expectedAmount : undefined,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp-recurring"] });
      toast.success("Custom recurring schedule created");
      setOpen(false);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed"),
  });

  const payMut = useMutation({
    mutationFn: async ({ occId, amount }: { occId: string; amount: number }) =>
      apiClient.post(`/api/recurring-expenses/occurrences/${occId}/mark-paid`, {
        actualAmount: amount,
        paymentMode: "UPI",
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp-recurring"] });
      toast.success("Marked paid & next cycle scheduled");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed"),
  });

  const { register, handleSubmit, reset } = useForm<RecValues>({
    resolver: zodResolver(recSchema),
    defaultValues: { ownerScope: "PERSONAL_OWN", title: "", vendorOrPayee: "", expectedAmount: 0, recurrenceUnit: "MONTHLY", startDate: new Date().toISOString().slice(0, 10) },
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight inline-flex items-center gap-2">
            <Repeat size={18} className="text-primary" /> Custom Recurring Expenses &amp; Own Bills
          </h1>
          <p className="text-xs text-muted-foreground">Zero preloaded bills — add your own Wi-Fi, loan EMI, rent, or branch schedules privately.</p>
        </div>
        <Button size="sm" onClick={() => { reset(); setOpen(true); }}><Plus size={14} /> Add Custom Bill</Button>
      </div>

      {isLoading ? (
        <p className="text-xs text-muted-foreground">Loading...</p>
      ) : data.length === 0 ? (
        <Card><CardContent className="py-10 text-center text-xs text-muted-foreground">No recurring bills configured yet. Click &quot;Add Custom Bill&quot; to start.</CardContent></Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {data.map((s) => {
            const nextOcc = s.occurrences.find((o) => o.status !== "PAID" && o.status !== "SKIPPED");
            return (
              <Card key={s.id}>
                <CardHeader>
                  <div className="min-w-0">
                    <CardTitle className="truncate">{s.title}</CardTitle>
                    <p className="text-[11px] text-muted-foreground">{s.scheduleCode} • {s.recurrenceUnit}</p>
                  </div>
                  <Badge tone={s.ownerScope === "PERSONAL_OWN" ? "purple" : "blue"}>{s.ownerScope === "PERSONAL_OWN" ? "Private" : s.ownerScope}</Badge>
                </CardHeader>
                <CardContent className="space-y-2.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Expected</span>
                    <span className="font-bold">₹{Number(s.expectedAmount || 0).toLocaleString("en-IN")}</span>
                  </div>
                  {nextOcc ? (
                    <div className="flex items-center justify-between pt-2 border-t border-border">
                      <span>Cycle #{nextOcc.cycleNo} • Due {String(nextOcc.dueDate).slice(0, 10)}</span>
                      <Button size="sm" variant="secondary" onClick={() => payMut.mutate({ occId: nextOcc.id, amount: Math.max(1, Number(s.expectedAmount || 1)) })}>
                        <CheckCircle2 size={12} /> Paid
                      </Button>
                    </div>
                  ) : (
                    <StatusBadge status={s.status} />
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <AppPopup
        visible={open}
        onClose={() => setOpen(false)}
        title="Add Custom Recurring Bill"
        size="md"
        footer={
          <>
            <Button onClick={handleSubmit((v) => createMut.mutate(v))} isLoading={createMut.isPending}>Save Schedule</Button>
            <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
          </>
        }
      >
        <form className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <Label>Scope</Label>
            <select {...register("ownerScope")} className="inputField">
              <option value="PERSONAL_OWN">Personal (Private to me)</option>
              <option value="COMPANY">Company</option>
              <option value="BRANCH">Branch</option>
            </select>
          </div>
          <div>
            <Label>Frequency</Label>
            <select {...register("recurrenceUnit")} className="inputField">
              <option value="MONTHLY">Monthly</option>
              <option value="QUARTERLY">Quarterly</option>
              <option value="HALF_YEARLY">Half-Yearly</option>
              <option value="YEARLY">Yearly</option>
            </select>
          </div>
          <div className="sm:col-span-2"><Label required>Bill Title (Custom)</Label><Input {...register("title")} placeholder="e.g. Home Fiber Wi-Fi / Car Loan EMI" /></div>
          <div><Label>Vendor / Payee</Label><Input {...register("vendorOrPayee")} /></div>
          <div><Label>Expected Amount (₹)</Label><Input type="number" step="0.01" {...register("expectedAmount", { valueAsNumber: true })} /></div>
          <div className="sm:col-span-2"><Label required>First Due Date</Label><Input type="date" {...register("startDate")} /></div>
        </form>
      </AppPopup>
    </div>
  );
}
