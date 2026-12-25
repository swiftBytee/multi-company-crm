"use client";

import { useEffect, useRef } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiClient } from "@/common/utility/apiClient";
import { AppPopup } from "@/common/components/AppPopup";
import { LoadOverlay } from "@/common/components/LoadOverlay";
import { DuplicateWarningBanner } from "@/common/components/DuplicateWarningBanner";
import { SectionHeading } from "@/common/components/SectionHeading";
import { FormSearchableSelect } from "@/common/components/FormSearchableSelect";
import { IndianAddressFields } from "@/common/components/IndianAddressFields";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";
import { Loader2, Search } from "lucide-react";
import { parseGstinMeta } from "@/common/constants/indianStates";
import { useGstinLookup } from "@/common/hooks/useGstinLookup";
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
  const formRef = useRef<HTMLFormElement>(null);
  const activeBranchId = useTenantStore((s) => s.activeBranchId);
  const activeSubBranchId = useTenantStore((s) => s.activeSubBranchId);
  const createMut = useCreateClient();
  const { lookup: lookupGstin, loading: gstLoading } = useGstinLookup();
  const updateMut = useUpdateClient();

  const isAdd = mode === "Add";
  const isReadOnly = mode === "View";
  const isSubmitting = createMut.isPending || updateMut.isPending;

  const { data: branches = [] } = useQuery({
    queryKey: ["topbar-branches"],
    enabled: visible,
    queryFn: async () => (await apiClient.get<Array<{ id: string; name: string; branchCode: string; subBranches?: Array<{ id: string; name: string; subBranchCode: string }> }>>("/api/org/branches")).data,
  });
  const { data: users = [] } = useQuery({
    queryKey: ["rbac-users"],
    enabled: visible,
    queryFn: async () => (await apiClient.get<Array<{ id: string; fullName: string; email: string }>>("/api/rbac/users", { all: "true" })).data,
  });

  const { control, register, handleSubmit, reset, setValue, watch, formState: { errors } } = useForm<ClientFormValues>({
    resolver: zodResolver(clientSchema),
    defaultValues: clientFormDefaults,
  });

  const isReferred = watch("isReferred");
  const gstinVal = watch("gstin") || "";

  useEffect(() => {
    if (!visible) return;
    if (isAdd || !record) {
      reset({ ...clientFormDefaults, branchId: activeBranchId || branches[0]?.id || "", subBranchId: activeSubBranchId || "" });
      return;
    }
    reset({
      branchId: record.branchId,
      subBranchId: record.subBranchId ?? "",
      entityType: record.entityType,
      clientGroup: record.clientGroup ?? "",
      companyName: record.companyName,
      primaryContact: record.primaryContact,
      designation: record.designation ?? "",
      proprietorName: record.proprietorName ?? "",
      dateOfBirth: record.dateOfBirth ? String(record.dateOfBirth).slice(0, 10) : "",
      hasPrivateLeadsAccess: Boolean(record.hasPrivateLeadsAccess),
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

  // Entering a 15-char GSTIN validates checksum & calls GSTIN lookup API to auto-fill Company, Proprietor, PAN, Address & State!
  const handleGstinLookup = async (showHint = false) => {
    if (isReadOnly || !gstinVal || gstinVal.trim().length !== 15) return;
    const upper = gstinVal.trim().toUpperCase();
    setValue("gstin", upper);
    const res = await lookupGstin(upper);
    if (res) {
      if (res.pan) setValue("pan", res.pan);
      if (res.state) setValue("state", res.state, { shouldValidate: true });
      if (res.stateCode) setValue("stateCode", res.stateCode, { shouldValidate: true });
      if (res.entityType) setValue("entityType", res.entityType);
      if (res.tradeName && !watch("companyName")) setValue("companyName", res.tradeName);
      if (res.proprietorName && !watch("proprietorName")) setValue("proprietorName", res.proprietorName);
      if (res.address && !watch("billingAddress")) setValue("billingAddress", res.address);
      if (res.pincode) setValue("pincode", res.pincode);
      if (res.city) setValue("city", res.city);
      if (res.district) setValue("district", res.district);
      toast.success(
        res.source.startsWith("LIVE_")
          ? `GSTIN Verified (${res.gstStatus || "Active"}) — Auto-filled ${res.tradeName || res.legalName}!`
          : `GSTIN ${res.checksumValid ? "Valid" : "Parsed"}: PAN ${res.pan}, ${res.state || res.stateCode} (${res.constitutionOfBusiness})`
      );
      if (showHint && res.liveLookupHint) toast.info(res.liveLookupHint);
      return;
    }
    const meta = parseGstinMeta(upper);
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

        {!isReadOnly && <DuplicateWarningBanner phone={watch("phone")} gstin={watch("gstin")} email={watch("email")} excludeId={record?.id} />}
        <SectionHeading title="Client Identity & Tax Info" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <Label required>Servicing Branch</Label>
            <FormSearchableSelect name="branchId" control={control} options={branchOptions} isDisabled={isReadOnly} placeholder="Search branch..." />
          </div>
          <div>
            <Label>Sub-Branch (Optional)</Label>
            <FormSearchableSelect
              name="subBranchId"
              control={control}
              isDisabled={isReadOnly}
              options={(branches.find((b) => b.id === watch("branchId"))?.subBranches ?? []).map((sb) => ({ value: sb.id, label: sb.name, badge: sb.subBranchCode }))}
              placeholder="Entire branch..."
            />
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
            <Label>Contact Designation</Label>
            <Input {...register("designation")} disabled={isReadOnly} placeholder="Managing Director / Manager" />
          </div>
          <div>
            <Label>Proprietor / Owner Name</Label>
            <Input {...register("proprietorName")} disabled={isReadOnly} placeholder="Owner / Proprietor Name" />
          </div>
          <div>
            <Label>Client Date of Birth (Auto Birthday Wish)</Label>
            <Input type="date" {...register("dateOfBirth")} disabled={isReadOnly} />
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
            <Label>GSTIN (Auto-fills Details via GST API)</Label>
            <div className="flex gap-1.5">
              <Input {...register("gstin")} onBlur={() => void handleGstinLookup(false)} disabled={isReadOnly} maxLength={15} placeholder="19ABCDE1234F1Z5" className="uppercase font-mono" />
              {!isReadOnly && (
                <Button variant="secondary" size="icon" title="Lookup GSTIN details" disabled={gstLoading || gstinVal.trim().length !== 15} onClick={() => void handleGstinLookup(true)}>
                  {gstLoading ? <Loader2 size={13} className="animate-spin text-primary" /> : <Search size={13} />}
                </Button>
              )}
            </div>
          </div>
          <div>
            <Label>PAN</Label>
            <Input {...register("pan")} disabled={isReadOnly} placeholder="ABCDE1234F" className="uppercase font-mono" />
          </div>
          <div>
            <Label>Client Group / Tier</Label>
            <Input {...register("clientGroup")} disabled={isReadOnly} placeholder="VIP / Corporate / Retail" />
          </div>
          <label className="sm:col-span-2 lg:col-span-4 inline-flex items-center gap-2 text-xs font-semibold cursor-pointer pt-1">
            <input type="checkbox" {...register("hasPrivateLeadsAccess")} disabled={isReadOnly} className="accent-primary" />
            <span>Grant Exclusive Private Client Leads CRM Access (Also auto-unlocks by Digital Marketing package months)</span>
          </label>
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
