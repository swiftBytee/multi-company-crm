"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { AppPopup } from "@/common/components/AppPopup";
import { LoadOverlay } from "@/common/components/LoadOverlay";
import { SectionHeading } from "@/common/components/SectionHeading";
import { FormSelect } from "@/common/components/FormSelect";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";
import { ALL_MODULE_CODES, SHORTCUTS } from "@/common/constants/shortcuts";
import type { OperationMode } from "@/common/constants/types";
import { useKeyboardShortcuts } from "@/common/hooks/useKeyboardShortcuts";
import { companySchema, type CompanyFormValues, type CompanyRecord } from "../schemas/company.schema";
import { COMPANY_STATUS_OPTIONS, companyFormDefaults } from "../constants/companyFormDefaults";
import { useCreateCompany, useUpdateCompany } from "../hooks/useCompanies";

interface CompanyFormProps {
  visible: boolean;
  mode: OperationMode;
  record: CompanyRecord | null;
  onClose: () => void;
}

export function CompanyForm({ visible, mode, record, onClose }: CompanyFormProps) {
  const formRef = React.useRef<HTMLFormElement>(null);
  const createMutation = useCreateCompany();
  const updateMutation = useUpdateCompany();

  const isAddMode = mode === "Add";
  const isReadOnly = mode === "View";
  const isSubmitting = createMutation.isPending || updateMutation.isPending;

  const {
    control,
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors },
  } = useForm<CompanyFormValues>({
    resolver: zodResolver(companySchema),
    defaultValues: companyFormDefaults,
  });

  const selectedModules = watch("enabledModules") || [];

  React.useEffect(() => {
    if (!visible) return;
    if (isAddMode || !record) {
      reset(companyFormDefaults);
      return;
    }
    reset({
      code: record.code,
      name: record.name,
      legalName: record.legalName,
      primaryDomain: record.primaryDomain,
      allowedDomainsText: Array.isArray(record.allowedDomainsJson)
        ? record.allowedDomainsJson.join(", ")
        : "",
      logoUrl: record.logoUrl ?? "",
      accentColorHex: record.accentColorHex || "#2563eb",
      dbHost: record.dbHost,
      dbPort: record.dbPort,
      dbName: record.dbName,
      dbUser: record.dbUser,
      dbPassword: "",
      enabledModules: Array.isArray(record.enabledModulesJson) ? record.enabledModulesJson : [],
      status: record.status,
      autoProvisionDb: false,
    });
  }, [visible, isAddMode, record, reset]);

  useKeyboardShortcuts(
    {
      [SHORTCUTS.SAVE]: () => !isReadOnly && formRef.current?.requestSubmit(),
      [SHORTCUTS.EXIT]: onClose,
    },
    visible
  );

  const toggleModule = (mod: string) => {
    if (isReadOnly) return;
    if (selectedModules.includes(mod)) {
      setValue("enabledModules", selectedModules.filter((m) => m !== mod), { shouldValidate: true });
    } else {
      setValue("enabledModules", [...selectedModules, mod], { shouldValidate: true });
    }
  };

  const onSubmit = async (values: CompanyFormValues) => {
    try {
      if (isAddMode) {
        await createMutation.mutateAsync(values);
        toast.success("Company registered successfully");
      } else if (record) {
        await updateMutation.mutateAsync({ id: record.id, values });
        toast.success("Company updated successfully");
      }
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save company");
    }
  };

  return (
    <AppPopup
      visible={visible}
      onClose={onClose}
      title={`${mode} Company`}
      subtitle="Register isolated tenant domain, database metadata, branding & active modules."
      size="xl"
      footer={
        <>
          {!isReadOnly && (
            <Button onClick={() => formRef.current?.requestSubmit()} isLoading={isSubmitting}>
              {isAddMode ? "Create Company" : "Save Changes"}
            </Button>
          )}
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Close
          </Button>
        </>
      }
    >
      <form ref={formRef} onSubmit={handleSubmit(onSubmit)} className="relative space-y-4">
        <LoadOverlay visible={isSubmitting} label="Saving company..." />

        <section className="space-y-3">
          <SectionHeading title="Company Identity & Domains" />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <Label required>Company Code</Label>
              <Input {...register("code")} disabled={!isAddMode || isReadOnly} placeholder="TECH" />
              {errors.code && <p className="text-[11px] text-danger mt-0.5">{errors.code.message}</p>}
            </div>
            <div className="lg:col-span-2">
              <Label required>Display Name</Label>
              <Input {...register("name")} disabled={isReadOnly} placeholder="Saampark Consultancy" />
              {errors.name && <p className="text-[11px] text-danger mt-0.5">{errors.name.message}</p>}
            </div>
            <div>
              <Label>Status</Label>
              <FormSelect name="status" control={control} options={COMPANY_STATUS_OPTIONS} isDisabled={isAddMode || isReadOnly} />
            </div>
            <div className="sm:col-span-2">
              <Label required>Legal Name</Label>
              <Input {...register("legalName")} disabled={isReadOnly} placeholder="Saampark Consultancy Services LLP" />
              {errors.legalName && <p className="text-[11px] text-danger mt-0.5">{errors.legalName.message}</p>}
            </div>
            <div>
              <Label required>Primary Domain</Label>
              <Input {...register("primaryDomain")} disabled={isReadOnly} placeholder="localhost:3002" />
              {errors.primaryDomain && <p className="text-[11px] text-danger mt-0.5">{errors.primaryDomain.message}</p>}
            </div>
            <div>
              <Label required>Brand Accent Hex</Label>
              <div className="flex gap-2">
                <input
                  type="color"
                  disabled={isReadOnly}
                  value={watch("accentColorHex") || "#2563eb"}
                  onChange={(e) => setValue("accentColorHex", e.target.value, { shouldValidate: true })}
                  className="h-9 w-11 p-0.5 rounded-sm border border-border bg-surface cursor-pointer"
                />
                <Input {...register("accentColorHex")} disabled={isReadOnly} />
              </div>
            </div>
            <div className="sm:col-span-2 lg:col-span-4">
              <Label>Allowed Alias Domains (comma-separated)</Label>
              <Input
                {...register("allowedDomainsText")}
                disabled={isReadOnly}
                placeholder="crm.saamparktech.com, localhost:3001, 127.0.0.1:3001"
              />
            </div>
          </div>
        </section>

        <section className="space-y-3">
          <SectionHeading title="Isolated MySQL Database Metadata" />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div>
              <Label required>DB Host</Label>
              <Input {...register("dbHost")} disabled={!isAddMode || isReadOnly} />
            </div>
            <div>
              <Label required>DB Port</Label>
              <Input type="number" {...register("dbPort", { valueAsNumber: true })} disabled={!isAddMode || isReadOnly} />
            </div>
            <div>
              <Label required>DB Name</Label>
              <Input {...register("dbName")} disabled={!isAddMode || isReadOnly} placeholder="saampark_consult_db" />
              {errors.dbName && <p className="text-[11px] text-danger mt-0.5">{errors.dbName.message}</p>}
            </div>
            <div>
              <Label required>DB User</Label>
              <Input {...register("dbUser")} disabled={!isAddMode || isReadOnly} />
            </div>
            <div>
              <Label>DB Password</Label>
              <Input
                type="password"
                {...register("dbPassword")}
                disabled={!isAddMode || isReadOnly}
                placeholder={isAddMode ? "Encrypted at rest" : "••••••••"}
              />
            </div>
          </div>
          {isAddMode && (
            <label className="inline-flex items-center gap-2 text-xs text-foreground cursor-pointer select-none">
              <input type="checkbox" {...register("autoProvisionDb")} className="rounded-sm accent-primary" />
              <span>Automatically create MySQL DB &amp; push ERP Prisma schema on save</span>
            </label>
          )}
        </section>

        <section className="space-y-2.5">
          <SectionHeading
            title={`Enabled Tenant Modules (${selectedModules.length}/${ALL_MODULE_CODES.length})`}
            right={
              !isReadOnly && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setValue("enabledModules", [...ALL_MODULE_CODES], { shouldValidate: true })}
                    className="text-[11px] font-semibold text-primary hover:underline cursor-pointer"
                  >
                    Select All
                  </button>
                  <button
                    type="button"
                    onClick={() => setValue("enabledModules", ["DASHBOARD"], { shouldValidate: true })}
                    className="text-[11px] font-semibold text-muted-foreground hover:underline cursor-pointer"
                  >
                    Minimal
                  </button>
                </div>
              )
            }
          />
          {errors.enabledModules && <p className="text-[11px] text-danger">{errors.enabledModules.message}</p>}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-1.5">
            {ALL_MODULE_CODES.map((mod) => {
              const checked = selectedModules.includes(mod);
              return (
                <label
                  key={mod}
                  className={`flex items-center gap-2 px-2.5 py-1.5 rounded-sm border text-[11px] font-medium cursor-pointer transition-colors ${
                    checked
                      ? "border-primary/50 bg-primary/8 text-foreground"
                      : "border-border bg-surface text-muted-foreground hover:bg-surface-hover"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={isReadOnly}
                    onChange={() => toggleModule(mod)}
                    className="accent-primary"
                  />
                  <span className="truncate">{mod.replaceAll("_", " ")}</span>
                </label>
              );
            })}
          </div>
        </section>
      </form>
    </AppPopup>
  );
}
