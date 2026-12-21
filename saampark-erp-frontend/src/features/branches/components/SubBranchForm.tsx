"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Crosshair } from "lucide-react";
import { toast } from "sonner";
import { AppPopup } from "@/common/components/AppPopup";
import { SectionHeading } from "@/common/components/SectionHeading";
import { FormSearchableSelect } from "@/common/components/FormSearchableSelect";
import { IndianAddressFields } from "@/common/components/IndianAddressFields";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";
import type { OperationMode } from "@/common/constants/types";
import {
  subBranchSchema,
  type BranchRecord,
  type SubBranchFormValues,
  type SubBranchRecord,
} from "../schemas/branch.schema";
import { subBranchFormDefaults } from "../constants/branchFormDefaults";
import { useCreateSubBranch, useUpdateSubBranch } from "../hooks/useBranches";

export function SubBranchForm({
  visible,
  mode,
  record,
  defaultBranchId,
  branches,
  onClose,
}: {
  visible: boolean;
  mode: OperationMode;
  record: SubBranchRecord | null;
  defaultBranchId?: string;
  branches: BranchRecord[];
  onClose: () => void;
}) {
  const formRef = React.useRef<HTMLFormElement>(null);
  const createMut = useCreateSubBranch();
  const updateMut = useUpdateSubBranch();
  const isAdd = mode === "Add";
  const isReadOnly = mode === "View";

  const { control, register, handleSubmit, reset, setValue, watch, formState: { errors } } = useForm<SubBranchFormValues>({
    resolver: zodResolver(subBranchSchema),
    defaultValues: subBranchFormDefaults,
  });

  const useParentGeofence = watch("useParentGeofence");

  React.useEffect(() => {
    if (!visible) return;
    if (isAdd || !record) {
      reset({
        ...subBranchFormDefaults,
        branchId: defaultBranchId || branches[0]?.id || "",
      });
      return;
    }
    reset({
      branchId: record.branchId,
      subBranchCode: record.subBranchCode,
      name: record.name,
      phone: record.phone ?? "",
      email: record.email ?? "",
      address: record.address,
      postOffice: record.postOffice ?? "",
      policeStation: record.policeStation ?? "",
      district: record.district ?? "",
      city: record.city,
      state: record.state,
      stateCode: record.stateCode,
      pincode: record.pincode,
      latitude: record.latitude !== null ? Number(record.latitude) : undefined,
      longitude: record.longitude !== null ? Number(record.longitude) : undefined,
      geofenceRadiusMeters: record.geofenceRadiusMeters,
      useParentGeofence: record.useParentGeofence,
      enforceStrictGeofence: record.enforceStrictGeofence,
      useParentTheme: record.useParentTheme,
      useParentBillingProfile: record.useParentBillingProfile,
    });
  }, [visible, isAdd, record, defaultBranchId, branches, reset]);

  const captureCurrentGps = () => {
    if (!navigator.geolocation) return toast.error("Geolocation unsupported in this browser");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setValue("latitude", Number(pos.coords.latitude.toFixed(7)));
        setValue("longitude", Number(pos.coords.longitude.toFixed(7)));
        toast.success(`Captured GPS (±${Math.round(pos.coords.accuracy)}m accuracy)`);
      },
      (err) => toast.error(err.message || "Unable to read GPS"),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  const onSubmit = async (values: SubBranchFormValues) => {
    try {
      if (isAdd) {
        await createMut.mutateAsync(values);
        toast.success("Sub-branch created");
      } else if (record) {
        await updateMut.mutateAsync({ id: record.id, values });
        toast.success("Sub-branch updated");
      }
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Save failed");
    }
  };

  const branchOptions = branches.map((b) => ({
    value: b.id,
    label: b.name,
    badge: b.branchCode,
    subtitle: `${b.city}, ${b.state}`,
  }));

  return (
    <AppPopup
      visible={visible}
      onClose={onClose}
      title={`${mode} Sub-Branch`}
      subtitle="Attach a counter, desk, or satellite office under a parent Branch with independent or inherited 5m geofence & billing."
      size="xl"
      footer={
        <>
          {!isReadOnly && (
            <Button onClick={() => formRef.current?.requestSubmit()} isLoading={createMut.isPending || updateMut.isPending}>
              {isAdd ? "Create Sub-Branch" : "Save Changes"}
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>Close</Button>
        </>
      }
    >
      <form ref={formRef} onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <SectionHeading title="Parent Branch & Sub-Branch Identity" />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <Label required>Parent Branch</Label>
            <FormSearchableSelect
              name="branchId"
              control={control}
              options={branchOptions}
              isDisabled={!isAdd || isReadOnly}
              placeholder="Select parent branch..."
            />
          </div>
          <div>
            <Label required>Sub-Branch Code</Label>
            <Input {...register("subBranchCode")} disabled={!isAdd || isReadOnly} placeholder="SB-SHIBPUR" className="uppercase font-mono" />
            {errors.subBranchCode && <p className="text-[11px] text-danger mt-0.5">{errors.subBranchCode.message}</p>}
          </div>
          <div>
            <Label required>Sub-Branch Name</Label>
            <Input {...register("name")} disabled={isReadOnly} placeholder="Shibpur Sales Desk" />
            {errors.name && <p className="text-[11px] text-danger mt-0.5">{errors.name.message}</p>}
          </div>
          <div><Label>Phone</Label><Input {...register("phone")} disabled={isReadOnly} /></div>
          <div className="sm:col-span-2"><Label>Email</Label><Input type="email" {...register("email")} disabled={isReadOnly} /></div>
        </div>

        <SectionHeading title="Sub-Branch Address (India Post Pincode Auto-Fill)" />
        <IndianAddressFields
          register={register}
          control={control}
          setValue={setValue}
          watch={watch}
          errors={errors}
          addressFieldName="address"
          hasStateCodeField
          isReadOnly={isReadOnly}
          requiredAddress
        />

        <SectionHeading
          title="Geofence, Theme & Billing Inheritance"
          right={
            !isReadOnly && !useParentGeofence && (
              <Button variant="secondary" size="sm" onClick={captureCurrentGps}>
                <Crosshair size={13} /> Use Current GPS
              </Button>
            )
          }
        />
        <div className="flex flex-wrap gap-5 text-xs">
          <label className="inline-flex items-center gap-2 cursor-pointer font-semibold">
            <input type="checkbox" {...register("useParentGeofence")} disabled={isReadOnly} className="accent-primary" />
            Inherit Parent Branch 5m Geofence
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input type="checkbox" {...register("useParentTheme")} disabled={isReadOnly} className="accent-primary" />
            Inherit Parent Theme Palette
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input type="checkbox" {...register("useParentBillingProfile")} disabled={isReadOnly} className="accent-primary" />
            Inherit Parent Billing Profile
          </label>
        </div>

        {!useParentGeofence && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-sm border border-border bg-muted/30">
            <div><Label>Custom Latitude</Label><Input type="number" step="any" {...register("latitude", { valueAsNumber: true })} disabled={isReadOnly} placeholder="22.5678" /></div>
            <div><Label>Custom Longitude</Label><Input type="number" step="any" {...register("longitude", { valueAsNumber: true })} disabled={isReadOnly} placeholder="88.3210" /></div>
            <div><Label>Radius (meters)</Label><Input type="number" {...register("geofenceRadiusMeters", { valueAsNumber: true })} disabled={isReadOnly} /></div>
            <label className="sm:col-span-3 inline-flex items-center gap-2 text-xs cursor-pointer">
              <input type="checkbox" {...register("enforceStrictGeofence")} disabled={isReadOnly} className="accent-primary" />
              Enforce strict geofence (block out-of-range attendance punches)
            </label>
          </div>
        )}
      </form>
    </AppPopup>
  );
}
