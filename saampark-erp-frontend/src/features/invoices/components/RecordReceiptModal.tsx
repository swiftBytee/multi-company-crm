"use client";

import * as React from "react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "@/common/utility/apiClient";
import { AppPopup } from "@/common/components/AppPopup";
import { FormSearchableSelect } from "@/common/components/FormSearchableSelect";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";
import { receiptFormSchema, type InvoiceRecord, type ReceiptFormValues } from "../schemas/invoice.schema";
import { PAYMENT_MODE_OPTIONS } from "../constants/invoiceFormDefaults";
import { useRecordReceipt } from "../hooks/useInvoices";

const toNum = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

export function RecordReceiptModal({
  invoice,
  prefillAmount,
  prefillNotes,
  onClose,
}: {
  invoice: InvoiceRecord | null;
  prefillAmount?: number | null;
  prefillNotes?: string | null;
  onClose: () => void;
}) {
  const formRef = React.useRef<HTMLFormElement>(null);
  const receiptMut = useRecordReceipt();

  const { data: accounts = [] } = useQuery({
    queryKey: ["erp-accounts"],
    enabled: Boolean(invoice),
    queryFn: async () =>
      (
        await apiClient.get<
          Array<{ id: string; accountName: string; accountType: string; currentBalance: number | string }>
        >("/api/billing/accounts")
      ).data,
  });

  const { control, register, handleSubmit, reset, setValue, formState: { errors } } = useForm<ReceiptFormValues>({
    resolver: zodResolver(receiptFormSchema),
    defaultValues: {
      splits: [{ amount: 0, paymentMode: "UPI", transactionId: "", chequeNo: "", bankName: "", financialAccountId: "", notes: "" }],
    },
  });

  const { fields, append, remove } = useFieldArray({ control, name: "splits" });
  const watchedSplits = useWatch({ control, name: "splits" });
  const splits = watchedSplits ?? [];

  React.useEffect(() => {
    if (!invoice) return;
    const maxDue = Number(invoice.balanceDue);
    const defaultAmt =
      prefillAmount && prefillAmount > 0 ? Math.min(maxDue, Math.round(prefillAmount * 100) / 100) : maxDue;
    reset({
      splits: [
        {
          amount: defaultAmt,
          paymentMode: "UPI",
          transactionId: "",
          chequeNo: "",
          bankName: "",
          financialAccountId: accounts[0]?.id ?? "",
          notes: prefillNotes || "",
        },
      ],
    });
  }, [invoice, prefillAmount, prefillNotes, accounts, reset]);

  const due = Number(invoice?.balanceDue || 0);
  const totalEntering = Math.round(splits.reduce((s, r) => s + Math.max(0, toNum(r?.amount)), 0) * 100) / 100;
  const remainingAfter = Math.round((due - totalEntering) * 100) / 100;
  const isOverpaying = totalEntering > due + 0.01;
  const clearsInvoice = due > 0 && !isOverpaying && remainingAfter <= 0.01;

  const accountOptions = accounts.map((a) => ({
    value: a.id,
    label: a.accountName,
    badge: a.accountType,
    subtitle: `Balance: ₹${Number(a.currentBalance).toLocaleString("en-IN")}`,
  }));

  const handleAddRow = () => {
    append({
      amount: Math.max(0, remainingAfter),
      paymentMode: "CASH",
      transactionId: "",
      chequeNo: "",
      bankName: "",
      financialAccountId: accounts[0]?.id ?? "",
      notes: "",
    });
  };

  const onSubmit = async (values: ReceiptFormValues) => {
    if (!invoice) return;
    if (isOverpaying) {
      toast.error(`Total split payment ₹${totalEntering.toFixed(2)} exceeds balance due ₹${due.toFixed(2)}`);
      return;
    }
    try {
      await receiptMut.mutateAsync({ invoiceId: invoice.id, values });
      toast.success(
        clearsInvoice
          ? `${values.splits.length > 1 ? `${values.splits.length} split payments` : "Full payment"} recorded! Linked Project & Referral commissions released.`
          : `${values.splits.length > 1 ? `${values.splits.length} split receipts` : "Partial receipt"} recorded.`
      );
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Payment failed");
    }
  };

  return (
    <AppPopup
      visible={Boolean(invoice)}
      onClose={onClose}
      title={invoice ? `Record Payment (Single or Split) — ${invoice.invoiceNo}` : "Record Payment"}
      subtitle={
        invoice
          ? `Grand Total: ₹${Number(invoice.grandTotal).toLocaleString("en-IN")} • Already Paid: ₹${Number(invoice.amountPaid).toLocaleString("en-IN")} • Balance Due: ₹${due.toLocaleString("en-IN")}`
          : ""
      }
      size="xl"
      footer={
        <>
          <div className="mr-auto flex flex-wrap items-center gap-2 text-xs font-bold">
            <span>Entering ({fields.length} {fields.length === 1 ? "row" : "rows"}): ₹{totalEntering.toLocaleString("en-IN")}</span>
            <Badge tone={isOverpaying ? "rose" : clearsInvoice ? "emerald" : "amber"}>
              {isOverpaying
                ? `Exceeds due by ₹${(totalEntering - due).toFixed(2)}`
                : clearsInvoice
                  ? "Clears Full Balance (₹0 Due)"
                  : `Balance After: ₹${Math.max(0, remainingAfter).toLocaleString("en-IN")}`}
            </Badge>
          </div>
          <Button
            onClick={() => formRef.current?.requestSubmit()}
            isLoading={receiptMut.isPending}
            disabled={isOverpaying || totalEntering <= 0}
          >
            Record {fields.length > 1 ? `${fields.length} Split Receipts` : "Receipt"}
          </Button>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <form ref={formRef} onSubmit={handleSubmit(onSubmit)} className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">
            Split a single client payment across multiple modes &amp; accounts (e.g., part UPI to Bank + part Cash).
          </p>
          <Button size="sm" variant="secondary" onClick={handleAddRow}>
            <Plus size={13} /> Add Payment Row
          </Button>
        </div>

        <div className="space-y-2.5">
          {fields.map((field, idx) => (
            <div
              key={field.id}
              className="p-3 border border-border rounded-sm bg-muted/25 space-y-2.5"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-primary">
                  Payment Row #{idx + 1}
                </span>
                <div className="flex items-center gap-1.5">
                  {remainingAfter > 0 && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-6 text-[11px] text-blue-600"
                      onClick={() =>
                        setValue(
                          `splits.${idx}.amount`,
                          Math.round((toNum(splits[idx]?.amount) + remainingAfter) * 100) / 100,
                          { shouldDirty: true }
                        )
                      }
                    >
                      + Fill Remaining (₹{remainingAfter.toLocaleString("en-IN")})
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="icon"
                    disabled={fields.length === 1}
                    onClick={() => remove(idx)}
                    className="h-7 w-7 text-danger"
                    title="Remove payment row"
                  >
                    <Trash2 size={13} />
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                <div>
                  <Label required>Amount (₹)</Label>
                  <Input
                    type="number"
                    step="0.01"
                    min={0}
                    {...register(`splits.${idx}.amount`, { valueAsNumber: true })}
                  />
                  {errors.splits?.[idx]?.amount && (
                    <p className="text-[11px] text-danger mt-0.5">{errors.splits[idx]?.amount?.message}</p>
                  )}
                </div>
                <div>
                  <Label required>Payment Mode</Label>
                  <FormSearchableSelect
                    name={`splits.${idx}.paymentMode`}
                    control={control}
                    options={PAYMENT_MODE_OPTIONS}
                    isClearable={false}
                  />
                </div>
                <div className="lg:col-span-2">
                  <Label>Credit Account (Bank / Cash / UPI)</Label>
                  <FormSearchableSelect
                    name={`splits.${idx}.financialAccountId`}
                    control={control}
                    options={accountOptions}
                    placeholder="Select account..."
                  />
                </div>
                <div>
                  <Label>UTR / Cheque Ref</Label>
                  <Input {...register(`splits.${idx}.transactionId`)} placeholder="UTR / Ref No." />
                </div>
                <div className="sm:col-span-2 lg:col-span-5">
                  <Input {...register(`splits.${idx}.notes`)} placeholder="Optional note for this split payment row..." />
                </div>
              </div>
            </div>
          ))}
        </div>

        {clearsInvoice && (
          <div className="p-2.5 rounded-sm badge-emerald text-[11px] font-semibold">
            This payment brings Balance Due to ₹0 — linked Project &amp; Referral commissions will automatically move to ELIGIBLE and linked installments will be marked PAID.
          </div>
        )}
      </form>
    </AppPopup>
  );
}
