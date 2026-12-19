"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Crosshair } from "lucide-react";
import { toast } from "sonner";
import { AppPopup } from "@/common/components/AppPopup";
import { SectionHeading } from "@/common/components/SectionHeading";
import { IndianAddressFields } from "@/common/components/IndianAddressFields";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";
import type { OperationMode } from "@/common/constants/types";
import { branchSchema, type BranchFormValues, type BranchRecord } from "../schemas/branch.schema";
import { branchFormDefaults } from "../constants/branchFormDefaults";
import { useCreateBranch, useUpdateBranch } from "../hooks/useBranches";

export function BranchForm({
  visible,
  mode,
  record,
  onClose,
}: {
  visible: boolean;
  mode: OperationMode;
  record: BranchRecord | null;
  onClose: () => void;
}) {
  const formRef = React.useRef<HTMLFormElement>(null);
  const createMut = useCreateBranch();
  const updateMut = useUpdateBranch();
  const isAdd = mode === "Add";
  const isReadOnly = mode === "View";

  const { control, register, handleSubmit, reset, setValue, watch, formState: { errors } } = useForm<BranchFormValues>({
    resolver: zodResolver(branchSchema),
    defaultValues: branchFormDefaults,
  });

  React.useEffect(() => {
    if (!visible) return;
    if (isAdd || !record) return reset(branchFormDefaults);
    reset({
      branchCode: record.branchCode,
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
      enforceStrictGeofence: record.enforceStrictGeofence,
      isHeadOffice: record.isHeadOffice,
      useParentTheme: record.useParentTheme,
    });
  }, [visible, isAdd, record, reset]);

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

  const onSubmit = async (values: BranchFormValues) => {
    try {
      if (isAdd) {
        await createMut.mutateAsync(values);
        toast.success("Branch created");
      } else if (record) {
        await updateMut.mutateAsync({ id: record.id, values });
        toast.success("Branch updated");
      }
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Save failed");
    }
  };

  return (
    <AppPopup
      visible={visible}
      onClose={onClose}
      title={`${mode} Branch`}
      subtitle="Enter 6-digit Indian Pincode to auto-populate Post Office, City, District, State & GST Code."
      size="xl"
      footer={
        <>
          {!isReadOnly && (
            <Button onClick={() => formRef.current?.requestSubmit()} isLoading={createMut.isPending || updateMut.isPending}>
              {isAdd ? "Create Branch" : "Save Changes"}
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>Close</Button>
        </>
      }
    >
      <form ref={formRef} onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <SectionHeading title="Branch Identity" />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div><Label required>Branch Code</Label><Input {...register("branchCode")} disabled={!isAdd || isReadOnly} placeholder="BR-HOW" /></div>
          <div className="sm:col-span-2"><Label required>Branch Name</Label><Input {...register("name")} disabled={isReadOnly} placeholder="Shibpur Head Office" /></div>
          <div><Label>Phone</Label><Input {...register("phone")} disabled={isReadOnly} /></div>
          <div className="sm:col-span-2"><Label>Email</Label><Input type="email" {...register("email")} disabled={isReadOnly} /></div>
        </div>

        <SectionHeading title="Address & GST Jurisdiction (India Post Auto-Fill)" />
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
          title="Attendance GPS Geofence (Default 5m)"
          right={
            !isReadOnly && (
              <Button variant="secondary" size="sm" onClick={captureCurrentGps}>
                <Crosshair size={13} /> Use Current GPS
              </Button>
            )
          }
        />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div><Label>Latitude</Label><Input type="number" step="any" {...register("latitude", { valueAsNumber: true })} disabled={isReadOnly} placeholder="22.5678" /></div>
          <div><Label>Longitude</Label><Input type="number" step="any" {...register("longitude", { valueAsNumber: true })} disabled={isReadOnly} placeholder="88.3210" /></div>
          <div><Label>Radius (meters)</Label><Input type="number" {...register("geofenceRadiusMeters", { valueAsNumber: true })} disabled={isReadOnly} /></div>
        </div>
        <div className="flex flex-wrap gap-5 text-xs">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input type="checkbox" {...register("enforceStrictGeofence")} disabled={isReadOnly} className="accent-primary" />
            Enforce strict geofence (block out-of-range punches)
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input type="checkbox" {...register("isHeadOffice")} disabled={isReadOnly} className="accent-primary" />
            Head Office
          </label>
        </div>
      </form>
    </AppPopup>
  );
}
