"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiClient } from "@/common/utility/apiClient";
import { AppPopup } from "@/common/components/AppPopup";
import { LoadOverlay } from "@/common/components/LoadOverlay";
import { SectionHeading } from "@/common/components/SectionHeading";
import { FormSearchableSelect } from "@/common/components/FormSearchableSelect";
import { IndianAddressFields } from "@/common/components/IndianAddressFields";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";
import { parseGstinMeta } from "@/common/constants/indianStates";
import { SHORTCUTS } from "@/common/constants/shortcuts";
import type { OperationMode } from "@/common/constants/types";
import { useKeyboardShortcuts } from "@/common/hooks/useKeyboardShortcuts";
import { useTenantStore } from "@/store/useTenantStore";
import { clientSchema, type ClientFormValues, type ClientRecord } from "../schemas/client.schema";
import { clientFormDefaults, ENTITY_TYPE_OPTIONS } from "../constants/clientFormDefaults";
import { useCreateClient, useUpdateClient } from "../hooks/useClients";

export function ClientForm({
  visible,
  mode,
  record,
  onClose,
}: {
  visible: boolean;
  mode: OperationMode;
  record: ClientRecord | null;
  onClose: () => void;
}) {
  const formRef = React.useRef<HTMLFormElement>(null);
  const activeBranchId = useTenantStore((s) => s.activeBranchId);
  const createMut = useCreateClient();
  const updateMut = useUpdateClient();

  const isAdd = mode === "Add";
  const isReadOnly = mode === "View";
  const isSubmitting = createMut.isPending || updateMut.isPending;

  const { data: branches = [] } = useQuery({
    queryKey: ["topbar-branches"],
    enabled: visible,
    queryFn: async () => (await apiClient.get<Array<{ id: string; name: string; branchCode: string }>>("/api/org/branches")).data,
  });
  const { data: users = [] } = useQuery({
    queryKey: ["rbac-users"],
    enabled: visible,
    queryFn: async () => (await apiClient.get<Array<{ id: string; fullName: string; email: string }>>("/api/rbac/users")).data,
  });

  const { control, register, handleSubmit, reset, setValue, watch, formState: { errors } } = useForm<ClientFormValues>({
    resolver: zodResolver(clientSchema),
    defaultValues: clientFormDefaults,
  });

  const isReferred = watch("isReferred");
  const gstinVal = watch("gstin") || "";

  React.useEffect(() => {
    if (!visible) return;
    if (isAdd || !record) {
      reset({ ...clientFormDefaults, branchId: activeBranchId || branches[0]?.id || "" });
      return;
    }
    reset({
      branchId: record.branchId,
      subBranchId: record.subBranchId ?? "",
      entityType: record.entityType,
      clientGroup: record.clientGroup ?? "",
      companyName: record.companyName,
      primaryContact: record.primaryContact,
      phone: record.phone,
      whatsappPhone: record.whatsappPhone ?? "",
      email: record.email ?? "",
      gstin: record.gstin ?? "",
      pan: record.pan ?? "",
      pincode: record.pincode ?? "",
      postOffice: record.postOffice ?? "",
      policeStation: record.policeStation ?? "",
      city: record.city ?? "",
      district: record.district ?? "",
      state: record.state || "West Bengal",
      stateCode: record.stateCode || "19",
      billingAddress: record.billingAddress ?? "",
      isReferred: record.isReferred,
      referredByUserId: record.referredByUserId ?? "",
      externalReferrerName: record.externalReferrerName ?? "",
      externalReferrerPhone: record.externalReferrerPhone ?? "",
    });
  }, [visible, isAdd, record, activeBranchId, branches, reset]);

  // Pro UX: Entering a 15-char GSTIN automatically fills PAN and aligns State Name + GST Code!
  const handleGstinBlur = () => {
    if (isReadOnly || !gstinVal) return;
    const meta = parseGstinMeta(gstinVal);
    if (meta.pan && !watch("pan")) setValue("pan", meta.pan);
    if (meta.stateName && meta.stateCode) {
      setValue("state", meta.stateName, { shouldValidate: true });
      setValue("stateCode", meta.stateCode, { shouldValidate: true });
    }
  };

  useKeyboardShortcuts(
    { [SHORTCUTS.SAVE]: () => !isReadOnly && formRef.current?.requestSubmit(), [SHORTCUTS.EXIT]: onClose },
    visible
  );

  const onSubmit = async (values: ClientFormValues) => {
    try {
      if (isAdd) {
        await createMut.mutateAsync(values);
        toast.success("Client created");
      } else if (record) {
        await updateMut.mutateAsync({ id: record.id, values });
        toast.success("Client updated");
      }
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Save failed");
    }
  };

  const branchOptions = branches.map((b) => ({ value: b.id, label: b.name, badge: b.branchCode }));
  const userOptions = users.map((u) => ({ value: u.id, label: u.fullName, subtitle: u.email }));

  return (
    <AppPopup
      visible={visible}
      onClose={onClose}
      title={`${mode} Client`}
      subtitle="Enter Pincode for India Post auto-fill, or enter GSTIN to auto-extract PAN & State."
      size="xl"
      footer={
        <>
          {!isReadOnly && (
            <Button onClick={() => formRef.current?.requestSubmit()} isLoading={isSubmitting}>
              {isAdd ? "Create Client" : "Save Changes"}
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>Close</Button>
        </>
      }
    >
      <form ref={formRef} onSubmit={handleSubmit(onSubmit)} className="relative space-y-4">
        <LoadOverlay visible={isSubmitting} />

        <SectionHeading title="Client Identity & Tax Info" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <Label required>Servicing Branch</Label>
            <FormSearchableSelect name="branchId" control={control} options={branchOptions} isDisabled={isReadOnly} placeholder="Search branch..." />
          </div>
          <div>
            <Label>Entity Type</Label>
            <FormSearchableSelect name="entityType" control={control} options={ENTITY_TYPE_OPTIONS} isDisabled={isReadOnly} isClearable={false} />
          </div>
          <div className="sm:col-span-2">
            <Label required>Company / Client Name</Label>
            <Input {...register("companyName")} disabled={isReadOnly} placeholder="VoltGo EV Motors Pvt Ltd" />
            {errors.companyName && <p className="text-[11px] text-danger mt-0.5">{errors.companyName.message}</p>}
          </div>
          <div>
            <Label required>Primary Contact</Label>
            <Input {...register("primaryContact")} disabled={isReadOnly} placeholder="Subhankar Roy" />
          </div>
          <div>
            <Label required>Phone</Label>
            <Input {...register("phone")} disabled={isReadOnly} placeholder="+919830099887" />
          </div>
          <div>
            <Label>WhatsApp Phone</Label>
            <Input {...register("whatsappPhone")} disabled={isReadOnly} placeholder="919830099887" />
          </div>
          <div>
            <Label>Email (Used for Portal &amp; OTP)</Label>
            <Input type="email" {...register("email")} disabled={isReadOnly} placeholder="accounts@client.com" />
          </div>
          <div>
            <Label>GSTIN (Auto-fills PAN &amp; State)</Label>
            <Input {...register("gstin")} onBlur={handleGstinBlur} disabled={isReadOnly} placeholder="19ABCDE1234F1Z5" className="uppercase font-mono" />
          </div>
          <div>
            <Label>PAN</Label>
            <Input {...register("pan")} disabled={isReadOnly} placeholder="ABCDE1234F" className="uppercase font-mono" />
          </div>
          <div>
            <Label>Client Group / Tier</Label>
            <Input {...register("clientGroup")} disabled={isReadOnly} placeholder="VIP / Corporate / Retail" />
          </div>
        </div>

        <SectionHeading title="Billing Address (India Post API Pincode Lookup)" />
        <IndianAddressFields
          register={register}
          control={control}
          setValue={setValue}
          watch={watch}
          errors={errors}
          addressFieldName="billingAddress"
          hasStateCodeField
          isReadOnly={isReadOnly}
        />

        <SectionHeading title="Referral Attribution" />
        <div className="space-y-3">
          <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
            <input type="checkbox" {...register("isReferred")} disabled={isReadOnly} className="accent-primary" />
            <span>This client was referred by a partner or team member</span>
          </label>
          {isReferred && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <Label>Internal User / Registered Partner</Label>
                <FormSearchableSelect
                  name="referredByUserId"
                  control={control}
                  options={userOptions}
                  isDisabled={isReadOnly}
                  placeholder="Search partner or employee..."
                />
              </div>
              <div>
                <Label>Or External Referrer Name</Label>
                <Input {...register("externalReferrerName")} disabled={isReadOnly} placeholder="Walk-in referrer" />
              </div>
              <div>
                <Label>External Referrer Phone</Label>
                <Input {...register("externalReferrerPhone")} disabled={isReadOnly} placeholder="+91..." />
              </div>
            </div>
          )}
        </div>
      </form>
    </AppPopup>
  );
}
