"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { AppPopup } from "@/common/components/AppPopup";
import { FormSelect } from "@/common/components/FormSelect";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Textarea } from "@/common/components/ui/textarea";
import { Label } from "@/common/components/ui/label";
import type { OperationMode } from "@/common/constants/types";
import { useCompanies } from "@/features/companies/hooks/useCompanies";
import { roleSchema, type RoleFormValues, type RoleRecord } from "../schemas/role.schema";
import { ROLE_SCOPE_OPTIONS, roleFormDefaults } from "../constants/roleFormDefaults";
import { useCreateRole, useUpdateRole } from "../hooks/useRoles";

export function RoleForm({
  visible,
  mode,
  record,
  onClose,
}: {
  visible: boolean;
  mode: OperationMode;
  record: RoleRecord | null;
  onClose: () => void;
}) {
  const formRef = React.useRef<HTMLFormElement>(null);
  const { data: companies = [] } = useCompanies();
  const createMutation = useCreateRole();
  const updateMutation = useUpdateRole();

  const isAddMode = mode === "Add";
  const isSubmitting = createMutation.isPending || updateMutation.isPending;

  const { control, register, handleSubmit, reset, watch, formState: { errors } } = useForm<RoleFormValues>({
    resolver: zodResolver(roleSchema),
    defaultValues: roleFormDefaults,
  });

  const scope = watch("scope");

  React.useEffect(() => {
    if (!visible) return;
    if (isAddMode || !record) {
      reset(roleFormDefaults);
      return;
    }
    reset({
      name: record.name,
      slug: record.slug,
      scope: record.scope,
      companyId: record.companyId ?? "",
      description: record.description ?? "",
      isActive: record.isActive,
    });
  }, [visible, isAddMode, record, reset]);

  const onSubmit = async (values: RoleFormValues) => {
    try {
      if (isAddMode) {
        await createMutation.mutateAsync(values);
        toast.success("Role created");
      } else if (record) {
        await updateMutation.mutateAsync({ id: record.id, values });
        toast.success("Role updated");
      }
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save role");
    }
  };

  const companyOptions = companies.map((c) => ({ label: `${c.code} — ${c.name}`, value: c.id }));

  return (
    <AppPopup
      visible={visible}
      onClose={onClose}
      title={`${mode} Dynamic Role`}
      subtitle="Supports thousands of reusable global or company-specific roles."
      size="md"
      footer={
        <>
          <Button onClick={() => formRef.current?.requestSubmit()} isLoading={isSubmitting}>
            {isAddMode ? "Create Role" : "Save Changes"}
          </Button>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <form ref={formRef} onSubmit={handleSubmit(onSubmit)} className="space-y-3">
        <div>
          <Label required>Role Name</Label>
          <Input {...register("name")} placeholder="e.g. Senior SEO Strategist" />
          {errors.name && <p className="text-[11px] text-danger mt-0.5">{errors.name.message}</p>}
        </div>
        <div>
          <Label>Slug (optional — auto-generated)</Label>
          <Input {...register("slug")} disabled={!isAddMode} placeholder="senior-seo-strategist" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <Label required>Scope</Label>
            <FormSelect name="scope" control={control} options={ROLE_SCOPE_OPTIONS} isDisabled={!isAddMode} />
          </div>
          {scope === "COMPANY_SPECIFIC" && (
            <div>
              <Label required>Company</Label>
              <FormSelect
                name="companyId"
                control={control}
                options={companyOptions}
                placeholder="Select company..."
                isClearable
                isDisabled={!isAddMode}
              />
            </div>
          )}
        </div>
        <div>
          <Label>Description</Label>
          <Textarea {...register("description")} placeholder="Short responsibility summary..." />
        </div>
        {!isAddMode && (
          <label className="inline-flex items-center gap-2 text-xs text-foreground cursor-pointer">
            <input type="checkbox" {...register("isActive")} disabled={record?.isSystem} className="accent-primary" />
            <span>Active {record?.isSystem ? "(System roles cannot be disabled)" : ""}</span>
          </label>
        )}
      </form>
    </AppPopup>
  );
}
