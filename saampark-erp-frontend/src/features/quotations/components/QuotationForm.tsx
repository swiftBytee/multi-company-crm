"use client";

import * as React from "react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "@/common/utility/apiClient";
import { AppPopup } from "@/common/components/AppPopup";
import { LoadOverlay } from "@/common/components/LoadOverlay";
import { SectionHeading } from "@/common/components/SectionHeading";
import { FormSearchableSelect } from "@/common/components/FormSearchableSelect";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Textarea } from "@/common/components/ui/textarea";
import { Label } from "@/common/components/ui/label";
import { SHORTCUTS } from "@/common/constants/shortcuts";
import { useKeyboardShortcuts } from "@/common/hooks/useKeyboardShortcuts";
import { useTenantStore } from "@/store/useTenantStore";
import { quotationSchema, type QuotationFormValues } from "../schemas/quotation.schema";
import { emptyQuotationItem, makeQuotationDefaults } from "../constants/quotationFormDefaults";
import { useCreateQuotation } from "../hooks/useQuotations";
import { QuotationItemRow, type ServiceLookupItem } from "./QuotationItemRow";

export function QuotationForm({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const formRef = React.useRef<HTMLFormElement>(null);
  const activeBranchId = useTenantStore((s) => s.activeBranchId);
  const createMut = useCreateQuotation();

  const { data: branches = [] } = useQuery({
    queryKey: ["topbar-branches"],
    enabled: visible,
    queryFn: async () => (await apiClient.get<Array<{ id: string; name: string; branchCode: string }>>("/api/org/branches")).data,
  });
  const { data: profiles = [] } = useQuery({
    queryKey: ["settings-billing"],
    enabled: visible,
    queryFn: async () => (await apiClient.get<Array<{ id: string; profileName: string }>>("/api/org/billing-profiles")).data,
  });
  const { data: clients = [] } = useQuery({
    queryKey: ["erp-clients", null],
    enabled: visible,
    queryFn: async () => (await apiClient.get<Array<{ id: string; companyName: string; clientCode: string }>>("/api/crm/clients")).data,
  });
  const { data: leads = [] } = useQuery({
    queryKey: ["erp-leads", {}],
    enabled: visible,
    queryFn: async () => (await apiClient.get<Array<{ id: string; businessName: string; leadCode: string }>>("/api/crm/leads")).data,
  });
  const { data: services = [] } = useQuery({
    queryKey: ["erp-services"],
    enabled: visible,
    queryFn: async () => (await apiClient.get<ServiceLookupItem[]>("/api/services")).data,
  });

  const { control, register, handleSubmit, reset, watch, setValue, formState: { errors } } = useForm<QuotationFormValues>({
    resolver: zodResolver(quotationSchema),
    defaultValues: makeQuotationDefaults(""),
  });

  const { fields, append, remove } = useFieldArray({ control, name: "items" });

  React.useEffect(() => {
    if (!visible) return;
    reset({
      ...makeQuotationDefaults(activeBranchId || branches[0]?.id || ""),
      billingProfileId: profiles[0]?.id || "",
    });
  }, [visible, activeBranchId, branches, profiles, reset]);

  useKeyboardShortcuts(
    { [SHORTCUTS.SAVE]: () => formRef.current?.requestSubmit(), [SHORTCUTS.EXIT]: onClose },
    visible
  );

  const billingType = watch("billingType");
  const discountType = watch("discountType");
  const rawDiscountVal = watch("discountValue");
  const watchedItems = useWatch({ control, name: "items" });
  const items = watchedItems ?? [];

  const toNum = (v: unknown) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  };
  const discountValue = Math.max(0, toNum(rawDiscountVal));

  let sub = 0;
  let tax = 0;
  for (const it of items) {
    const gross = Math.max(
      0,
      Math.max(0, toNum(it?.unitPrice)) * Math.max(0, toNum(it?.durationCycles)) +
        Math.max(0, toNum(it?.setupFee)) -
        Math.max(0, toNum(it?.discountAmount))
    );
    const rate = billingType === "NON_GST" ? 0 : Math.max(0, toNum(it?.gstRate));
    sub += gross;
    tax += (gross * rate) / 100;
  }
  const disc = discountType === "PERCENTAGE" ? (sub * discountValue) / 100 : Math.min(sub, discountValue);
  const totals = { sub, disc, tax, grand: Math.max(0, sub - disc + tax) };

  const onSubmit = async (values: QuotationFormValues) => {
    try {
      const created = await createMut.mutateAsync(values);
      toast.success(
        created.status === "PENDING_APPROVAL"
          ? `${created.quotationNo} created & queued for Super Admin discount approval`
          : `${created.quotationNo} created`
      );
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save quotation");
    }
  };

  return (
    <AppPopup
      visible={visible}
      onClose={onClose}
      title="Create Quotation / Estimate"
      subtitle="Supports GST & Non-GST quotes, dynamic service plan auto-fill, QR verification & email acceptance links."
      size="full"
      footer={
        <>
          <div className="mr-auto text-xs font-bold text-foreground">
            Subtotal: ₹{totals.sub.toFixed(2)} • Discount: ₹{totals.disc.toFixed(2)} • Tax: ₹{totals.tax.toFixed(2)} •{" "}
            <span className="text-primary">Grand Total: ₹{totals.grand.toFixed(2)}</span>
          </div>
          <Button onClick={() => formRef.current?.requestSubmit()} isLoading={createMut.isPending}>
            Save Document
          </Button>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <form ref={formRef} onSubmit={handleSubmit(onSubmit)} className="relative space-y-4">
        <LoadOverlay visible={createMut.isPending} />

        <SectionHeading title="Document Header" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <Label>Document Type</Label>
            <FormSearchableSelect
              name="docType"
              control={control}
              isClearable={false}
              options={[
                { value: "QUOTATION", label: "Quotation (QTN)" },
                { value: "ESTIMATE", label: "Estimate (EST)" },
              ]}
            />
          </div>
          <div>
            <Label>Tax Mode</Label>
            <FormSearchableSelect
              name="billingType"
              control={control}
              isClearable={false}
              options={[
                { value: "GST", label: "GST" },
                { value: "NON_GST", label: "Non-GST" },
              ]}
            />
          </div>
          <div>
            <Label required>Branch</Label>
            <FormSearchableSelect
              name="branchId"
              control={control}
              options={branches.map((b) => ({ value: b.id, label: b.name, badge: b.branchCode }))}
            />
          </div>
          <div>
            <Label>Billing Design Profile</Label>
            <FormSearchableSelect
              name="billingProfileId"
              control={control}
              options={profiles.map((p) => ({ value: p.id, label: p.profileName }))}
              placeholder="Select studio profile..."
            />
          </div>
          <div>
            <Label>Client (Existing)</Label>
            <FormSearchableSelect
              name="clientId"
              control={control}
              options={clients.map((c) => ({ value: c.id, label: c.companyName, badge: c.clientCode }))}
              placeholder="Search client..."
            />
          </div>
          <div>
            <Label>Or Lead (Prospect)</Label>
            <FormSearchableSelect
              name="leadId"
              control={control}
              options={leads.map((l) => ({ value: l.id, label: l.businessName, badge: l.leadCode }))}
              placeholder="Search lead..."
            />
          </div>
          <div>
            <Label required>Valid Until</Label>
            <Input type="date" {...register("validUntil")} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label>Discount Type</Label>
              <FormSearchableSelect
                name="discountType"
                control={control}
                isClearable={false}
                options={[{ value: "FLAT", label: "Flat ₹" }, { value: "PERCENTAGE", label: "%" }]}
              />
            </div>
            <div>
              <Label>Discount Value</Label>
              <Input type="number" step="0.01" min={0} {...register("discountValue", { valueAsNumber: true })} />
            </div>
          </div>
        </div>

        <SectionHeading
          title="Line Items"
          right={
            <Button size="sm" variant="secondary" onClick={() => append({ ...emptyQuotationItem, gstRate: billingType === "NON_GST" ? 0 : 18 })}>
              <Plus size={13} /> Add Item
            </Button>
          }
        />
        {errors.items?.message && <p className="text-[11px] text-danger">{errors.items.message}</p>}
        <div className="border border-border rounded-sm overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted border-b border-border">
              <tr>
                <th className="p-2 text-left">Service *</th>
                <th className="p-2 text-left">Plan</th>
                <th className="p-2 text-left">Description *</th>
                <th className="p-2 text-left">Cycles</th>
                <th className="p-2 text-left">Unit Price</th>
                <th className="p-2 text-left">Setup Fee</th>
                <th className="p-2 text-left">GST %</th>
                <th className="p-2 text-right">Line Total</th>
                <th className="p-2 text-center">Del</th>
              </tr>
            </thead>
            <tbody>
              {fields.map((f, idx) => (
                <QuotationItemRow
                  key={f.id}
                  index={idx}
                  control={control}
                  register={register}
                  setValue={setValue}
                  remove={remove}
                  canRemove={fields.length > 1}
                  billingType={billingType}
                  services={services}
                />
              ))}
            </tbody>
          </table>
        </div>

        <div>
          <Label>Terms &amp; Notes</Label>
          <Textarea {...register("termsNotes")} />
        </div>
      </form>
    </AppPopup>
  );
}
