"use client";

import { useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  PauseCircle,
  PlayCircle,
  Plus,
  Repeat,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "@/common/utility/apiClient";
import { DataTable } from "@/common/components/DataTable";
import { useServerTableState } from "@/common/hooks/useServerTableState";
import { usePaginatedApi } from "@/common/hooks/usePaginatedApi";
import { RowActions } from "@/common/components/RowActions";
import { KpiCard } from "@/common/components/KpiCard";
import { Tabs } from "@/common/components/Tabs";
import { AppPopup } from "@/common/components/AppPopup";
import { FormSearchableSelect } from "@/common/components/FormSearchableSelect";
import { SearchableSelect } from "@/common/components/SearchableSelect";
import { StatusBadge } from "@/common/components/StatusBadge";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";
import { useConfirm } from "@/common/hooks/useConfirm";

interface RecOccurrence {
  id: string;
  cycleNo: number;
  dueDate: string;
  expectedAmount: number | string | null;
  actualAmount: number | string | null;
  status: string;
  paidAt: string | null;
}

interface RecSchedule {
  id: string;
  scheduleCode: string;
  ownerScope: "PERSONAL_OWN" | "COMPANY" | "BRANCH" | "SUB_BRANCH";
  title: string;
  vendorOrPayee: string | null;
  referenceOrConsumerNo: string | null;
  expectedAmount: number | string | null;
  recurrenceUnit: string;
  completedCycles: number;
  totalCycles: number | null;
  reminderEnabled: boolean;
  status: string;
  notes: string | null;
  occurrences: RecOccurrence[];
}

const recSchema = z.object({
  ownerScope: z.enum(["PERSONAL_OWN", "COMPANY", "BRANCH"]),
  title: z.string().min(2, "Bill title is required"),
  vendorOrPayee: z.string().optional(),
  referenceOrConsumerNo: z.string().optional(),
  expectedAmount: z.number().min(0).optional().or(z.nan()),
  recurrenceUnit: z.enum(["MONTHLY", "QUARTERLY", "HALF_YEARLY", "YEARLY"]),
  startDate: z.string().min(8, "First due date required"),
  notes: z.string().optional(),
});
type RecValues = z.infer<typeof recSchema>;

function getDaysUntil(dateStr?: string | null): number | null {
  if (!dateStr) return null;
  const target = new Date(String(dateStr).slice(0, 10) + "T00:00:00");
  const today = new Date();
  const todayMid = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((target.getTime() - todayMid.getTime()) / 86400000);
}

function toMonthlyEquivalent(amount: number, unit: string): number {
  if (unit === "QUARTERLY") return amount / 3;
  if (unit === "HALF_YEARLY") return amount / 6;
  if (unit === "YEARLY") return amount / 12;
  return amount;
}

export function RecurringExpensesIndex() {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const [filterTab, setFilterTab] = useState("ALL");
  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<RecSchedule | null>(null);

  // Pay occurrence modal state
  const [payTarget, setPayTarget] = useState<{ schedule: RecSchedule; occ: RecOccurrence } | null>(null);
  const [payAmount, setPayAmount] = useState<number>(0);
  const [payMode, setPayMode] = useState("UPI");
  const [payRef, setPayRef] = useState("");
  const [payRemarks, setPayRemarks] = useState("");

  const tbl = useServerTableState({ defaultLimit: 15 });
  const { data: recRes, isLoading, isFetching } = usePaginatedApi<RecSchedule, { totalAll: number; overdueCount: number; dueSoonCount: number; pendingDueCount: number; pendingDueAmount: number; activeCount: number; monthlyBurn: number; totalCyclesPaid: number; personalCount: number; companyCount: number; pausedCount: number }>(
    ["erp-recurring", filterTab],
    "/api/recurring-expenses/schedules",
    { ...tbl.queryParams, filterTab: filterTab !== "ALL" ? filterTab : undefined }
  );
  const data = recRes?.items ?? [];
  const recSummary = recRes?.meta.summary;

  const { control, register, handleSubmit, reset, formState: { errors } } = useForm<RecValues>({
    resolver: zodResolver(recSchema),
    defaultValues: {
      ownerScope: "PERSONAL_OWN",
      title: "",
      vendorOrPayee: "",
      referenceOrConsumerNo: "",
      expectedAmount: 0,
      recurrenceUnit: "MONTHLY",
      startDate: new Date().toISOString().slice(0, 10),
      notes: "",
    },
  });

  const createMut = useMutation({
    mutationFn: async (v: RecValues) => {
      const expected = typeof v.expectedAmount === "number" && !Number.isNaN(v.expectedAmount) ? v.expectedAmount : undefined;
      if (editTarget) {
        return apiClient.patch(`/api/recurring-expenses/schedules/${editTarget.id}`, {
          title: v.title,
          vendorOrPayee: v.vendorOrPayee || null,
          referenceOrConsumerNo: v.referenceOrConsumerNo || null,
          expectedAmount: expected ?? null,
          recurrenceUnit: v.recurrenceUnit,
          notes: v.notes || null,
        });
      }
      return apiClient.post("/api/recurring-expenses/schedules", { ...v, expectedAmount: expected });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp-recurring"] });
      toast.success(editTarget ? "Recurring bill updated" : "Recurring bill schedule created");
      setCreateOpen(false);
      setEditTarget(null);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Save failed"),
  });

  const payMut = useMutation({
    mutationFn: async () => {
      if (!payTarget) return;
      return apiClient.post(`/api/recurring-expenses/occurrences/${payTarget.occ.id}/mark-paid`, {
        actualAmount: payAmount,
        paymentMode: payMode,
        transactionRef: payRef.trim() || undefined,
        remarks: payRemarks.trim() || undefined,
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp-recurring"] });
      toast.success("Bill marked PAID & next cycle scheduled!");
      setPayTarget(null);
      setPayRef("");
      setPayRemarks("");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Payment failed"),
  });

  const toggleStatusMut = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: "ACTIVE" | "PAUSED" }) =>
      apiClient.patch(`/api/recurring-expenses/schedules/${id}`, { status }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp-recurring"] });
      toast.success("Schedule status updated");
    },
  });

  const deleteMut = useMutation({
    mutationFn: async (id: string) => apiClient.delete(`/api/recurring-expenses/schedules/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp-recurring"] });
      toast.success("Recurring bill removed");
    },
  });

  // Compute live alert metrics & due statuses
  const enriched = useMemo(() => {
    return data.map((s) => {
      const nextOcc = s.occurrences.find((o) => o.status !== "PAID" && o.status !== "SKIPPED") ?? null;
      const daysUntil = s.status === "ACTIVE" && nextOcc ? getDaysUntil(nextOcc.dueDate) : null;
      const isOverdue = daysUntil !== null && daysUntil < 0;
      const isDueSoon = daysUntil !== null && daysUntil >= 0 && daysUntil <= 7;
      return { ...s, nextOcc, daysUntil, isOverdue, isDueSoon };
    });
  }, [data]);

  const overdueList = enriched.filter((r) => r.isOverdue);
  const dueSoonList = enriched.filter((r) => r.isDueSoon);
  const pendingDueCount = overdueList.length + dueSoonList.length;
  const pendingDueAmount = Math.round(
    [...overdueList, ...dueSoonList].reduce((sum, r) => sum + Number(r.expectedAmount || 0), 0)
  );
  const activeList = enriched.filter((r) => r.status === "ACTIVE");
  const monthlyBurn = Math.round(
    activeList.reduce((sum, r) => sum + toMonthlyEquivalent(Number(r.expectedAmount || 0), r.recurrenceUnit), 0)
  );
  const totalCyclesPaid = enriched.reduce((sum, r) => sum + r.completedCycles, 0);

  const filteredRows = useMemo(() => {
    if (filterTab === "DUE") return enriched.filter((r) => r.isOverdue || r.isDueSoon);
    if (filterTab === "PERSONAL") return enriched.filter((r) => r.ownerScope === "PERSONAL_OWN");
    if (filterTab === "COMPANY") return enriched.filter((r) => r.ownerScope !== "PERSONAL_OWN");
    if (filterTab === "PAUSED") return enriched.filter((r) => r.status !== "ACTIVE");
    return enriched;
  }, [enriched, filterTab]);

  const openAdd = () => {
    setEditTarget(null);
    reset({
      ownerScope: "PERSONAL_OWN",
      title: "",
      vendorOrPayee: "",
      referenceOrConsumerNo: "",
      expectedAmount: 0,
      recurrenceUnit: "MONTHLY",
      startDate: new Date().toISOString().slice(0, 10),
      notes: "",
    });
    setCreateOpen(true);
  };

  const openEdit = (row: RecSchedule) => {
    setEditTarget(row);
    reset({
      ownerScope: row.ownerScope === "SUB_BRANCH" ? "BRANCH" : row.ownerScope,
      title: row.title,
      vendorOrPayee: row.vendorOrPayee ?? "",
      referenceOrConsumerNo: row.referenceOrConsumerNo ?? "",
      expectedAmount: Number(row.expectedAmount || 0),
      recurrenceUnit: (["MONTHLY", "QUARTERLY", "HALF_YEARLY", "YEARLY"].includes(row.recurrenceUnit)
        ? row.recurrenceUnit
        : "MONTHLY") as RecValues["recurrenceUnit"],
      startDate: row.occurrences[0]?.dueDate ? String(row.occurrences[0].dueDate).slice(0, 10) : new Date().toISOString().slice(0, 10),
      notes: row.notes ?? "",
    });
    setCreateOpen(true);
  };

  const columns = useMemo<ColumnDef<(typeof enriched)[number]>[]>(
    () => [
      {
        accessorKey: "title",
        header: "Bill / Payee",
        cell: ({ row }) => (
          <div>
            <p className="font-bold text-foreground">{row.original.title}</p>
            <p className="text-[11px] text-muted-foreground">
              <span className="font-mono">{row.original.scheduleCode}</span>
              {row.original.vendorOrPayee ? ` • ${row.original.vendorOrPayee}` : ""}
              {row.original.referenceOrConsumerNo ? ` • A/C ${row.original.referenceOrConsumerNo}` : ""}
            </p>
          </div>
        ),
      },
      {
        id: "scope",
        header: "Scope & Cycle",
        cell: ({ row }) => (
          <div className="flex flex-wrap gap-1">
            <Badge tone={row.original.ownerScope === "PERSONAL_OWN" ? "purple" : "blue"}>
              {row.original.ownerScope === "PERSONAL_OWN" ? "Private" : row.original.ownerScope}
            </Badge>
            <Badge tone="slate">{row.original.recurrenceUnit}</Badge>
          </div>
        ),
      },
      {
        accessorKey: "expectedAmount",
        header: "Expected Amt",
        cell: ({ row }) => (
          <span className="font-mono font-extrabold text-foreground">
            ₹{Number(row.original.expectedAmount || 0).toLocaleString("en-IN")}
          </span>
        ),
      },
      {
        id: "nextDue",
        header: "Next Due Date & Alert",
        cell: ({ row }) => {
          const { nextOcc, daysUntil, isOverdue, isDueSoon } = row.original;
          if (!nextOcc) return <span className="text-muted-foreground">—</span>;
          return (
            <div className="space-y-0.5">
              <p className="font-mono font-semibold text-foreground">{String(nextOcc.dueDate).slice(0, 10)}</p>
              {isOverdue && (
                <Badge tone="rose">Overdue {Math.abs(daysUntil!)}d • Cycle #{nextOcc.cycleNo}</Badge>
              )}
              {isDueSoon && (
                <Badge tone="amber">
                  {daysUntil === 0 ? "Due Today!" : `Due in ${daysUntil}d`} • Cycle #{nextOcc.cycleNo}
                </Badge>
              )}
              {!isOverdue && !isDueSoon && daysUntil !== null && (
                <span className="text-[10.5px] text-muted-foreground">In {daysUntil}d • Cycle #{nextOcc.cycleNo}</span>
              )}
            </div>
          );
        },
      },
      {
        id: "progress",
        header: "Paid Cycles",
        cell: ({ row }) => (
          <span className="font-mono text-xs font-semibold">
            {row.original.completedCycles}
            {row.original.totalCycles ? ` / ${row.original.totalCycles}` : " paid"}
          </span>
        ),
      },
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ row }) => <StatusBadge status={row.original.status} />,
      },
      {
        id: "actions",
        header: () => <span className="ml-auto">Actions</span>,
        enableSorting: false,
        cell: ({ row }) => {
          const r = row.original;
          return (
            <RowActions
              onEdit={() => openEdit(r)}
              onDelete={async () => {
                const ok = await confirm({
                  title: `Delete '${r.title}'?`,
                  message: "This removes the recurring bill schedule and upcoming reminders.",
                  confirmLabel: "Delete",
                });
                if (ok) deleteMut.mutate(r.id);
              }}
              extraActions={[
                ...(r.nextOcc && r.status === "ACTIVE"
                  ? [
                      {
                        label: "Mark Paid",
                        title: "Record payment & schedule next cycle",
                        icon: <CheckCircle2 size={14} className="text-emerald-600" />,
                        onClick: () => {
                          setPayTarget({ schedule: r, occ: r.nextOcc! });
                          setPayAmount(Math.max(1, Number(r.expectedAmount || 0)));
                        },
                      },
                    ]
                  : []),
                {
                  label: r.status === "ACTIVE" ? "Pause" : "Resume",
                  title: r.status === "ACTIVE" ? "Pause schedule" : "Resume schedule",
                  icon:
                    r.status === "ACTIVE" ? (
                      <PauseCircle size={14} className="text-amber-600" />
                    ) : (
                      <PlayCircle size={14} className="text-blue-600" />
                    ),
                  onClick: () =>
                    toggleStatusMut.mutate({
                      id: r.id,
                      status: r.status === "ACTIVE" ? "PAUSED" : "ACTIVE",
                    }),
                },
              ]}
            />
          );
        },
      },
    ],
    [confirm, deleteMut, toggleStatusMut]
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight inline-flex items-center gap-2">
            <Repeat size={18} className="text-primary" /> My Recurring Bills &amp; Scheduled Expenses
          </h1>
          <p className="text-xs text-muted-foreground">
            Track private personal bills (Wi-Fi, EMIs, subscriptions) and company/branch recurring expenses with due-date alerts.
          </p>
        </div>
        <Button size="sm" onClick={openAdd}><Plus size={14} /> Add Recurring Bill</Button>
      </div>

      {/* Live Due / Overdue Alert Strip */}
      {pendingDueCount > 0 && (
        <div
          className={`p-3.5 rounded-sm border flex flex-wrap items-center justify-between gap-3 ${
            overdueList.length > 0
              ? "bg-rose-50 border-rose-200 text-rose-900 dark:bg-rose-950/30 dark:border-rose-800 dark:text-rose-200"
              : "bg-amber-50 border-amber-200 text-amber-900 dark:bg-amber-950/30 dark:border-amber-800 dark:text-amber-200"
          }`}
        >
          <div className="flex items-center gap-2.5 text-xs">
            <AlertTriangle size={16} className={overdueList.length > 0 ? "text-rose-600 shrink-0" : "text-amber-600 shrink-0"} />
            <div>
              <p className="font-extrabold">
                {pendingDueCount} Pending Due Bill{pendingDueCount === 1 ? "" : "s"} Requiring Attention (₹{pendingDueAmount.toLocaleString("en-IN")})
              </p>
              <p className="text-[11px] opacity-85">
                {overdueList.length > 0 ? `${overdueList.length} overdue` : "0 overdue"} • {dueSoonList.length} due within the next 7 days.
              </p>
            </div>
          </div>
          <Button size="sm" variant={overdueList.length > 0 ? "danger" : "secondary"} onClick={() => setFilterTab("DUE")}>
            View {pendingDueCount} Pending Due
          </Button>
        </div>
      )}

      {/* 4 Colorful 3D KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <KpiCard
          icon={AlertTriangle}
          colorClass={overdueList.length > 0 ? "bg-gradient-to-br from-rose-500 to-pink-600" : "bg-gradient-to-br from-emerald-500 to-teal-600"}
          value={`${overdueList.length} Overdue`}
          label="Overdue Bills"
          badgeText={overdueList.length > 0 ? "Action Required" : "All Clear"}
          badgeTone={overdueList.length > 0 ? "rose" : "emerald"}
        />
        <KpiCard
          icon={CalendarClock}
          colorClass="bg-gradient-to-br from-amber-500 to-orange-600"
          value={`${dueSoonList.length} Due Soon`}
          label="Due Within 7 Days"
          badgeText={`₹${pendingDueAmount.toLocaleString("en-IN")} Pending`}
          badgeTone="amber"
        />
        <KpiCard
          icon={Wallet}
          colorClass="bg-gradient-to-br from-indigo-500 to-violet-600"
          value={`₹${monthlyBurn.toLocaleString("en-IN")}`}
          label="Est. Monthly Commitment"
          badgeText="Active Schedules"
          badgeTone="purple"
        />
        <KpiCard
          icon={CreditCard}
          colorClass="bg-gradient-to-br from-blue-500 to-sky-600"
          value={activeList.length}
          label="Active Schedules"
          badgeText={`${totalCyclesPaid} Cycles Paid`}
          badgeTone="blue"
        />
      </div>

      {/* Filter Tabs + Proper Enterprise DataTable */}
      <Tabs
        activeTab={filterTab}
        onChange={(v) => { setFilterTab(v); tbl.setPage(1); }}
        tabs={[
          { id: "ALL", label: `All Bills (${recSummary?.totalAll ?? recRes?.meta.total ?? enriched.length})` },
          { id: "DUE", label: `Pending Due / Overdue (${recSummary?.pendingDueCount ?? pendingDueCount})` },
          { id: "PERSONAL", label: `Private / Personal (${recSummary?.personalCount ?? 0})` },
          { id: "COMPANY", label: `Company / Branch (${recSummary?.companyCount ?? 0})` },
          { id: "PAUSED", label: `Paused / Completed (${recSummary?.pausedCount ?? 0})` },
        ]}
      />

      <DataTable
        columns={columns}
        data={enriched}
        isLoading={isLoading}
        serverPagination={tbl.bindServerPagination(recRes?.meta, isFetching)}
        searchPlaceholder="Search bill title, vendor, account no, schedule code..."
      />

      {/* Add / Edit Recurring Bill Popup */}
      <AppPopup
        visible={createOpen}
        onClose={() => { setCreateOpen(false); setEditTarget(null); }}
        title={editTarget ? `Edit Recurring Bill — ${editTarget.scheduleCode}` : "Add Custom Recurring Bill"}
        size="md"
        footer={
          <>
            <Button onClick={handleSubmit((v) => createMut.mutate(v))} isLoading={createMut.isPending}>
              {editTarget ? "Save Changes" : "Save Schedule"}
            </Button>
            <Button variant="secondary" onClick={() => { setCreateOpen(false); setEditTarget(null); }}>Cancel</Button>
          </>
        }
      >
        <form className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <Label>Scope</Label>
            <FormSearchableSelect
              name="ownerScope"
              control={control}
              isDisabled={Boolean(editTarget)}
              isClearable={false}
              options={[
                { value: "PERSONAL_OWN", label: "Personal (Private to me)" },
                { value: "COMPANY", label: "Company" },
                { value: "BRANCH", label: "Branch" },
              ]}
            />
          </div>
          <div>
            <Label>Frequency</Label>
            <FormSearchableSelect
              name="recurrenceUnit"
              control={control}
              isClearable={false}
              options={[
                { value: "MONTHLY", label: "Monthly" },
                { value: "QUARTERLY", label: "Quarterly" },
                { value: "HALF_YEARLY", label: "Half-Yearly" },
                { value: "YEARLY", label: "Yearly" },
              ]}
            />
          </div>
          <div className="sm:col-span-2">
            <Label required>Bill Title</Label>
            <Input {...register("title")} placeholder="e.g. Airtel Fiber Wi-Fi / Office Rent / AWS VPS" />
            {errors.title && <p className="text-[11px] text-danger mt-0.5">{errors.title.message}</p>}
          </div>
          <div><Label>Vendor / Payee</Label><Input {...register("vendorOrPayee")} placeholder="e.g. Airtel / HDFC" /></div>
          <div><Label>Consumer / Account No.</Label><Input {...register("referenceOrConsumerNo")} className="font-mono" placeholder="Optional" /></div>
          <div><Label>Expected Amount (₹)</Label><Input type="number" step="0.01" {...register("expectedAmount", { valueAsNumber: true })} /></div>
          <div><Label required>First Due Date</Label><Input type="date" {...register("startDate")} disabled={Boolean(editTarget)} /></div>
          <div className="sm:col-span-2"><Label>Notes</Label><Input {...register("notes")} placeholder="Optional payment instructions" /></div>
        </form>
      </AppPopup>

      {/* Mark Paid Modal */}
      <AppPopup
        visible={Boolean(payTarget)}
        onClose={() => setPayTarget(null)}
        title={payTarget ? `Mark Paid — ${payTarget.schedule.title} (Cycle #${payTarget.occ.cycleNo})` : "Mark Paid"}
        subtitle={payTarget ? `Due Date: ${String(payTarget.occ.dueDate).slice(0, 10)} • Next cycle auto-scheduled on save` : ""}
        size="sm"
        footer={
          <>
            <Button variant="success" onClick={() => payMut.mutate()} isLoading={payMut.isPending} disabled={payAmount <= 0}>
              Confirm Payment
            </Button>
            <Button variant="secondary" onClick={() => setPayTarget(null)}>Cancel</Button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <Label required>Actual Paid Amount (₹)</Label>
            <Input type="number" step="0.01" min={1} value={payAmount} onChange={(e) => setPayAmount(Number(e.target.value))} />
          </div>
          <div>
            <Label>Payment Mode</Label>
            <SearchableSelect
              isClearable={false}
              value={payMode}
              onChange={setPayMode}
              options={["UPI", "NEFT", "BANK_TRANSFER", "CARD", "CASH", "AUTO_DEBIT"].map((m) => ({ value: m, label: m.replaceAll("_", " ") }))}
            />
          </div>
          <div><Label>UTR / Receipt Reference</Label><Input value={payRef} onChange={(e) => setPayRef(e.target.value)} placeholder="Optional ref..." /></div>
          <div><Label>Remarks</Label><Input value={payRemarks} onChange={(e) => setPayRemarks(e.target.value)} placeholder="Optional note..." /></div>
        </div>
      </AppPopup>
    </div>
  );
}
