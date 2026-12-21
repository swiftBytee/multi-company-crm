"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { FileText, Plus, Trash2, Upload, Wallet } from "lucide-react";
import { toast } from "sonner";
import { apiClient, resolveUploadUrl } from "@/common/utility/apiClient";
import { DataTable } from "@/common/components/DataTable";
import { Tabs } from "@/common/components/Tabs";
import { BranchPerformanceTab } from "@/features/reports/components/BranchPerformanceTab";
import { AppPopup } from "@/common/components/AppPopup";
import { FormSearchableSelect } from "@/common/components/FormSearchableSelect";
import { StatusBadge } from "@/common/components/StatusBadge";
import { Card, CardContent, CardHeader, CardTitle } from "@/common/components/ui/card";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";
import { Badge } from "@/common/components/ui/badge";
import { useTenantStore } from "@/store/useTenantStore";

interface AccountRow {
  id: string;
  accountName: string;
  accountType: string;
  bankName: string | null;
  accountNumber: string | null;
  upiId: string | null;
  currentBalance: number | string;
  transactions: Array<{ id: string; entryType: string; amount: number | string; balanceAfter: number | string; remarks: string | null; transactionDate: string }>;
}

interface ExpenseRow {
  id: string;
  expenseCode: string;
  title: string;
  amount: number | string;
  expenseDate: string;
  paymentMode: string;
  approvalStatus: string;
  billFileUrl?: string | null;
  category: { name: string };
  branch: { name: string };
}

interface ReceiptRow {
  id: string;
  receiptNo: string;
  amount: number | string;
  paymentMode: string;
  transactionId: string | null;
  paidAt: string;
  client: { companyName: string };
  invoice: { invoiceNo: string; billingType: string };
}

const accSchema = z.object({
  branchId: z.string().uuid("Select branch"),
  accountName: z.string().min(2),
  accountType: z.enum(["BANK", "CASH", "UPI_WALLET", "PAYMENT_GATEWAY"]),
  bankName: z.string().optional(),
  accountNumber: z.string().optional(),
  ifscCode: z.string().optional(),
  upiId: z.string().optional(),
  openingBalance: z.number().min(0),
});
type AccValues = z.infer<typeof accSchema>;

const expSchema = z.object({
  branchId: z.string().uuid("Select branch"),
  categoryId: z.string().uuid("Select category"),
  title: z.string().min(2),
  amount: z.number().positive(),
  gstInputAmount: z.number().min(0),
  expenseDate: z.string().min(8),
  paymentMode: z.string().min(2),
  vendorName: z.string().optional(),
  financialAccountId: z.string().optional().nullable(),
});
type ExpValues = z.infer<typeof expSchema>;

export function AccountsIndex() {
  const qc = useQueryClient();
  const activeBranchId = useTenantStore((s) => s.activeBranchId);
  const activeFinancialYear = useTenantStore((s) => s.activeFinancialYear);
  const [tab, setTab] = React.useState("accounts");
  const [accOpen, setAccOpen] = React.useState(false);
  const [expOpen, setExpOpen] = React.useState(false);
  const [newCatName, setNewCatName] = React.useState("");
  const [expBillFile, setExpBillFile] = React.useState<File | null>(null);

  const { data: branches = [] } = useQuery({
    queryKey: ["topbar-branches"],
    queryFn: async () => (await apiClient.get<Array<{ id: string; name: string; branchCode: string }>>("/api/org/branches")).data,
  });
  const { data: accounts = [] } = useQuery({
    queryKey: ["erp-accounts"],
    queryFn: async () => (await apiClient.get<AccountRow[]>("/api/billing/accounts")).data,
  });
  const { data: expenses = [], isLoading: loadingExp } = useQuery({
    queryKey: ["erp-expenses", activeFinancialYear],
    queryFn: async () => (await apiClient.get<ExpenseRow[]>("/api/billing/expenses", { financialYear: activeFinancialYear !== "ALL" ? activeFinancialYear : undefined })).data,
  });
  const { data: receipts = [], isLoading: loadingRcpt } = useQuery({
    queryKey: ["erp-receipts", activeFinancialYear],
    queryFn: async () => (await apiClient.get<ReceiptRow[]>("/api/billing/receipts", { financialYear: activeFinancialYear !== "ALL" ? activeFinancialYear : undefined })).data,
  });
  const { data: categories = [] } = useQuery({
    queryKey: ["erp-exp-cats"],
    queryFn: async () => (await apiClient.get<Array<{ id: string; name: string }>>("/api/billing/expense-categories", { isPersonal: "false" })).data,
  });

  const accForm = useForm<AccValues>({
    resolver: zodResolver(accSchema),
    defaultValues: { branchId: "", accountName: "", accountType: "BANK", bankName: "", accountNumber: "", ifscCode: "", upiId: "", openingBalance: 0 },
  });
  const expForm = useForm<ExpValues>({
    resolver: zodResolver(expSchema),
    defaultValues: { branchId: "", categoryId: "", title: "", amount: 0, gstInputAmount: 0, expenseDate: new Date().toISOString().slice(0, 10), paymentMode: "UPI", vendorName: "" },
  });

  const createAccMut = useMutation({
    mutationFn: async (v: AccValues) => apiClient.post("/api/billing/accounts", v),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp-accounts"] });
      toast.success("Financial account added");
      setAccOpen(false);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const createExpMut = useMutation({
    mutationFn: async (v: ExpValues) => {
      const fd = new FormData();
      fd.append("branchId", v.branchId);
      fd.append("categoryId", v.categoryId);
      fd.append("title", v.title);
      fd.append("amount", String(v.amount));
      fd.append("gstInputAmount", String(v.gstInputAmount || 0));
      fd.append("expenseDate", v.expenseDate);
      fd.append("paymentMode", v.paymentMode);
      if (v.vendorName) fd.append("vendorName", v.vendorName);
      if (v.financialAccountId) fd.append("financialAccountId", v.financialAccountId);
      if (expBillFile) fd.append("billFile", expBillFile);
      return apiClient.post("/api/billing/expenses", fd);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp-expenses"] });
      qc.invalidateQueries({ queryKey: ["erp-accounts"] });
      toast.success("Expense recorded & account ledger synced");
      setExpOpen(false);
      setExpBillFile(null);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const deleteExpMut = useMutation({
    mutationFn: async (id: string) => apiClient.delete(`/api/billing/expenses/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp-expenses"] });
      toast.success("Expense moved to Recycle Bin");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const addCategory = async () => {
    if (!newCatName.trim()) return;
    try {
      await apiClient.post("/api/billing/expense-categories", { name: newCatName.trim(), isPersonal: false });
      qc.invalidateQueries({ queryKey: ["erp-exp-cats"] });
      setNewCatName("");
      toast.success("Category created");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed");
    }
  };

  const branchOptions = branches.map((b) => ({ value: b.id, label: b.name, badge: b.branchCode }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight inline-flex items-center gap-2"><Wallet size={18} className="text-primary" /> Accounts, Expenses &amp; Receipts</h1>
          <p className="text-xs text-muted-foreground">Bank/Cash/UPI ledgers, company expenses with approval thresholds, and payment receipt log.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={() => { accForm.reset({ ...accForm.getValues(), branchId: activeBranchId || branches[0]?.id || "" }); setAccOpen(true); }}>
            <Plus size={13} /> Add Account
          </Button>
          <Button size="sm" onClick={() => { expForm.reset({ ...expForm.getValues(), branchId: activeBranchId || branches[0]?.id || "" }); setExpOpen(true); }}>
            <Plus size={13} /> Record Expense
          </Button>
        </div>
      </div>

      <Tabs
        activeTab={tab}
        onChange={setTab}
        tabs={[
          { id: "accounts", label: `Bank & Cash Accounts (${accounts.length})` },
          { id: "expenses", label: `Company Expenses (${expenses.length})` },
          { id: "receipts", label: `Payment Receipts (${receipts.length})` },
          { id: "performance", label: "Branch & Sub-Branch Performance" },
        ]}
      />

      {tab === "accounts" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {accounts.map((a) => (
            <Card key={a.id}>
              <CardHeader>
                <div>
                  <CardTitle>{a.accountName}</CardTitle>
                  <p className="text-[11px] text-muted-foreground">{a.bankName || a.accountType} {a.upiId ? `• ${a.upiId}` : ""}</p>
                </div>
                <span className="text-base font-extrabold text-primary">₹{Number(a.currentBalance).toLocaleString("en-IN")}</span>
              </CardHeader>
              <CardContent className="space-y-1.5 text-xs">
                <p className="text-[10px] font-bold uppercase text-muted-foreground">Latest Ledger Entries</p>
                {a.transactions.length === 0 ? (
                  <p className="text-muted-foreground">No transactions yet.</p>
                ) : (
                  a.transactions.slice(0, 5).map((t) => (
                    <div key={t.id} className="flex items-center justify-between border-b border-border/60 pb-1 last:border-0">
                      <span className="truncate max-w-[240px]">{t.remarks || t.entryType}</span>
                      <Badge tone={t.entryType === "CREDIT" ? "emerald" : "rose"}>
                        {t.entryType === "CREDIT" ? "+" : "-"}₹{Number(t.amount).toLocaleString("en-IN")}
                      </Badge>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {tab === "performance" && <BranchPerformanceTab />}

      {tab === "expenses" && (
        <DataTable
          data={expenses}
          isLoading={loadingExp}
          exportFilename={`expenses-${activeFinancialYear.replace("/", "-")}.csv`}
          searchPlaceholder="Search expense code, title, category, branch..."
          quickFilters={[
            { id: "category", label: "Categories", options: categories.map((c) => ({ value: c.name, label: c.name })), predicate: (r, val) => r.category.name === val },
            { id: "status", label: "Statuses", options: ["APPROVED", "PENDING_APPROVAL", "REJECTED"].map((s) => ({ value: s, label: s.replaceAll("_", " ") })), predicate: (r, val) => r.approvalStatus === val },
            { id: "mode", label: "Modes", options: ["UPI", "NEFT", "BANK_TRANSFER", "CASH", "CARD"].map((m) => ({ value: m, label: m })), predicate: (r, val) => r.paymentMode.toUpperCase().includes(val) },
          ]}
          columns={[
            { accessorKey: "expenseCode", header: "Code", cell: ({ row }) => <span className="font-mono font-bold">{row.original.expenseCode}</span> },
            { accessorKey: "title", header: "Expense & Branch", cell: ({ row }) => <div><p className="font-bold">{row.original.title}</p><p className="text-[11px] text-muted-foreground">{row.original.category.name} • {row.original.branch.name}</p></div> },
            { accessorKey: "expenseDate", header: "Date", cell: ({ row }) => <span className="font-mono">{String(row.original.expenseDate).slice(0, 10)}</span> },
            { accessorKey: "paymentMode", header: "Mode", cell: ({ row }) => <Badge tone="blue">{row.original.paymentMode}</Badge> },
            { accessorKey: "amount", header: "Amount", cell: ({ row }) => <span className="font-mono font-bold text-rose-600">₹{Number(row.original.amount).toLocaleString("en-IN")}</span> },
            {
              accessorKey: "approvalStatus",
              header: "Status & Bill",
              cell: ({ row }) => (
                <div className="inline-flex items-center gap-1.5">
                  <StatusBadge status={row.original.approvalStatus} />
                  {row.original.billFileUrl && <a href={resolveUploadUrl(row.original.billFileUrl)} target="_blank" rel="noreferrer" className="text-primary hover:underline" title="View Vendor Bill"><FileText size={13} /></a>}
                  <button type="button" onClick={() => deleteExpMut.mutate(row.original.id)} className="text-muted-foreground hover:text-danger cursor-pointer" title="Move to Recycle Bin"><Trash2 size={13} /></button>
                </div>
              ),
            },
          ]}
        />
      )}

      {false && (
        <div className="surface-card overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted border-b border-border">
              <tr><th className="p-2.5 text-left">Code</th><th className="p-2.5 text-left">Title / Category</th><th className="p-2.5 text-left">Date</th><th className="p-2.5 text-right">Amount</th><th className="p-2.5 text-center">Status</th></tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {expenses.map((e) => (
                <tr key={e.id}>
                  <td className="p-2.5 font-mono font-semibold">{e.expenseCode}</td>
                  <td className="p-2.5"><p className="font-bold">{e.title}</p><p className="text-[11px] text-muted-foreground">{e.category.name} • {e.branch.name}</p></td>
                  <td className="p-2.5">{String(e.expenseDate).slice(0, 10)}</td>
                  <td className="p-2.5 text-right font-bold">₹{Number(e.amount).toLocaleString("en-IN")}</td>
                  <td className="p-2.5 text-center">
                    <div className="inline-flex items-center gap-1.5">
                      <StatusBadge status={e.approvalStatus} />
                      {e.billFileUrl && <a href={resolveUploadUrl(e.billFileUrl)} target="_blank" rel="noreferrer" className="text-primary hover:underline" title="View Vendor Bill"><FileText size={13} /></a>}
                      <button type="button" onClick={() => deleteExpMut.mutate(e.id)} className="text-muted-foreground hover:text-danger cursor-pointer" title="Move to Recycle Bin"><Trash2 size={13} /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "receipts" && (
        <DataTable
          data={receipts}
          isLoading={loadingRcpt}
          exportFilename={`receipts-${activeFinancialYear.replace("/", "-")}.csv`}
          searchPlaceholder="Search receipt no, client, invoice, UTR..."
          quickFilters={[
            { id: "mode", label: "Payment Modes", options: ["UPI", "NEFT", "IMPS", "BANK_TRANSFER", "CASH", "CHEQUE", "CARD"].map((m) => ({ value: m, label: m })), predicate: (r, val) => r.paymentMode === val },
            { id: "tax", label: "Tax Types", options: [{ value: "GST", label: "GST" }, { value: "NON_GST", label: "Non-GST" }], predicate: (r, val) => r.invoice.billingType === val },
          ]}
          columns={[
            { accessorKey: "receiptNo", header: "Receipt No", cell: ({ row }) => <span className="font-mono font-bold text-primary">{row.original.receiptNo}</span> },
            { id: "party", header: "Client & Invoice", cell: ({ row }) => <div><p className="font-bold">{row.original.client.companyName}</p><p className="text-[11px] font-mono text-muted-foreground">{row.original.invoice.invoiceNo} ({row.original.invoice.billingType})</p></div> },
            { accessorKey: "paymentMode", header: "Mode & Ref", cell: ({ row }) => <span><Badge tone="blue">{row.original.paymentMode}</Badge> {row.original.transactionId ? <span className="font-mono text-[11px] ml-1">{row.original.transactionId}</span> : ""}</span> },
            { accessorKey: "amount", header: "Amount", cell: ({ row }) => <span className="font-mono font-extrabold text-emerald-600">₹{Number(row.original.amount).toLocaleString("en-IN")}</span> },
            { accessorKey: "paidAt", header: "Paid Date", cell: ({ row }) => <span className="font-mono text-muted-foreground">{new Date(row.original.paidAt).toLocaleDateString()}</span> },
          ]}
        />
      )}

      {false && (
        <div className="surface-card overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted border-b border-border">
              <tr><th className="p-2.5 text-left">Receipt No</th><th className="p-2.5 text-left">Invoice / Client</th><th className="p-2.5 text-left">Mode / Ref</th><th className="p-2.5 text-right">Amount</th><th className="p-2.5 text-right">Paid At</th></tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {receipts.map((r) => (
                <tr key={r.id}>
                  <td className="p-2.5 font-mono font-bold">{r.receiptNo}</td>
                  <td className="p-2.5"><p className="font-bold">{r.client.companyName}</p><p className="text-[11px] text-muted-foreground">{r.invoice.invoiceNo} ({r.invoice.billingType})</p></td>
                  <td className="p-2.5">{r.paymentMode} {r.transactionId ? `• ${r.transactionId}` : ""}</td>
                  <td className="p-2.5 text-right font-bold text-emerald-600">₹{Number(r.amount).toLocaleString("en-IN")}</td>
                  <td className="p-2.5 text-right text-muted-foreground">{new Date(r.paidAt).toLocaleDateString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <AppPopup
        visible={accOpen}
        onClose={() => setAccOpen(false)}
        title="Add Bank / Cash / UPI Account"
        size="md"
        footer={
          <>
            <Button onClick={accForm.handleSubmit((v) => createAccMut.mutate(v))} isLoading={createAccMut.isPending}>Save Account</Button>
            <Button variant="secondary" onClick={() => setAccOpen(false)}>Cancel</Button>
          </>
        }
      >
        <form className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div><Label required>Branch</Label><FormSearchableSelect name="branchId" control={accForm.control} options={branchOptions} /></div>
          <div><Label required>Type</Label><FormSearchableSelect name="accountType" control={accForm.control} isClearable={false} options={[{ value: "BANK", label: "Bank" }, { value: "CASH", label: "Cash" }, { value: "UPI_WALLET", label: "UPI Wallet" }, { value: "PAYMENT_GATEWAY", label: "Gateway" }]} /></div>
          <div className="sm:col-span-2"><Label required>Account Name</Label><Input {...accForm.register("accountName")} placeholder="HDFC Current A/C - HQ" /></div>
          <div><Label>Bank Name</Label><Input {...accForm.register("bankName")} /></div>
          <div><Label>Opening Balance (₹)</Label><Input type="number" step="0.01" {...accForm.register("openingBalance", { valueAsNumber: true })} /></div>
          <div><Label>Account Number</Label><Input {...accForm.register("accountNumber")} className="font-mono" /></div>
          <div><Label>UPI ID</Label><Input {...accForm.register("upiId")} /></div>
        </form>
      </AppPopup>

      <AppPopup
        visible={expOpen}
        onClose={() => setExpOpen(false)}
        title="Record Company / Branch Expense"
        size="md"
        footer={
          <>
            <Button onClick={expForm.handleSubmit((v) => createExpMut.mutate(v))} isLoading={createExpMut.isPending}>Save Expense</Button>
            <Button variant="secondary" onClick={() => setExpOpen(false)}>Cancel</Button>
          </>
        }
      >
        <form className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div><Label required>Branch</Label><FormSearchableSelect name="branchId" control={expForm.control} options={branchOptions} /></div>
            <div><Label required>Category</Label><FormSearchableSelect name="categoryId" control={expForm.control} options={categories.map((c) => ({ value: c.id, label: c.name }))} placeholder="Search category..." /></div>
          </div>
          <div className="flex gap-1.5 items-center">
            <Input value={newCatName} onChange={(e) => setNewCatName(e.target.value)} placeholder="Quick-add new expense category..." />
            <Button variant="secondary" size="sm" onClick={addCategory}>Add Cat</Button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2"><Label required>Title</Label><Input {...expForm.register("title")} placeholder="Cloud VPS Renewal" /></div>
            <div><Label required>Amount (₹)</Label><Input type="number" step="0.01" {...expForm.register("amount", { valueAsNumber: true })} /></div>
            <div><Label>GST Input (₹)</Label><Input type="number" step="0.01" {...expForm.register("gstInputAmount", { valueAsNumber: true })} /></div>
            <div><Label required>Expense Date</Label><Input type="date" {...expForm.register("expenseDate")} /></div>
            <div><Label required>Payment Mode</Label><Input {...expForm.register("paymentMode")} placeholder="UPI / NEFT / CASH" /></div>
            <div className="sm:col-span-2">
              <Label>Debit From Bank / Cash Account (Optional)</Label>
              <FormSearchableSelect name="financialAccountId" control={expForm.control} options={accounts.map((a) => ({ value: a.id, label: a.accountName, badge: a.accountType, subtitle: `Bal: ₹${Number(a.currentBalance).toLocaleString("en-IN")}` }))} placeholder="Select account to auto-debit..." />
            </div>
            <div className="sm:col-span-2">
              <Label>Upload Vendor Bill / Receipt (PDF / Image)</Label>
              <label className="flex items-center justify-center gap-2 h-9 border border-dashed border-border rounded-sm bg-muted/30 cursor-pointer text-xs font-semibold">
                <Upload size={13} /> {expBillFile ? expBillFile.name : "Choose bill image or PDF"}
                <input type="file" accept=".pdf,image/*" className="hidden" onChange={(e) => setExpBillFile(e.target.files?.[0] || null)} />
              </label>
            </div>
          </div>
        </form>
      </AppPopup>
    </div>
  );
}
