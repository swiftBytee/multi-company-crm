"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { AppPopup } from "@/common/components/AppPopup";
import { FormSelect } from "@/common/components/FormSelect";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";
import type { OperationMode } from "@/common/constants/types";
import { useCompanies } from "@/features/companies/hooks/useCompanies";
import { useRoles } from "@/features/roles/hooks/useRoles";
import { createUserSchema, type GlobalUserRecord, type UserFormValues } from "../schemas/user.schema";
import { userFormDefaults } from "../constants/userFormDefaults";
import { useCreateGlobalUser, useUpdateGlobalUser } from "../hooks/useUsers";

export function UserForm({
  visible,
  mode,
  record,
  onClose,
}: {
  visible: boolean;
  mode: OperationMode;
  record: GlobalUserRecord | null;
  onClose: () => void;
}) {
  const formRef = React.useRef<HTMLFormElement>(null);
  const { data: companies = [] } = useCompanies();
  const { data: roles = [] } = useRoles();
  const createMutation = useCreateGlobalUser();
  const updateMutation = useUpdateGlobalUser();

  const isAddMode = mode === "Add";
  const isSubmitting = createMutation.isPending || updateMutation.isPending;

  const { control, register, handleSubmit, reset, watch, formState: { errors } } = useForm<UserFormValues>({
    resolver: zodResolver(createUserSchema),
    defaultValues: userFormDefaults,
  });

  const selectedCompanyId = watch("companyId");
  const isSuperAdminChecked = watch("isSuperAdmin");

  const filteredRoles = React.useMemo(() => {
    if (!selectedCompanyId) return roles;
    return roles.filter((r) => r.scope === "GLOBAL" || r.companyId === selectedCompanyId);
  }, [roles, selectedCompanyId]);

  React.useEffect(() => {
    if (!visible) return;
    if (isAddMode || !record) {
      reset(userFormDefaults);
      return;
    }
    reset({
      fullName: record.fullName,
      email: record.email,
      phone: record.phone ?? "",
      dateOfBirth: record.dateOfBirth ? String(record.dateOfBirth).slice(0, 10) : "",
      password: "",
      isSuperAdmin: record.isSuperAdmin,
      canAccessGroupPanel: Boolean(record.canAccessGroupPanel ?? record.isSuperAdmin),
      isActive: record.isActive,
      companyId: "",
      roleId: "",
    });
  }, [visible, isAddMode, record, reset]);

  const onSubmit = async (values: UserFormValues) => {
    try {
      if (isAddMode) {
        if (!values.password || values.password.length < 8) {
          toast.error("Password of at least 8 characters is required");
          return;
        }
        if (!values.isSuperAdmin && (!values.companyId || !values.roleId)) {
          toast.error("Select Company and Role for company-scoped users");
          return;
        }
        await createMutation.mutateAsync(values);
        toast.success("User created & synced to company workspace");
      } else if (record) {
        await updateMutation.mutateAsync({ id: record.id, values });
        toast.success("User updated");
      }
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save user");
    }
  };

  return (
    <AppPopup
      visible={visible}
      onClose={onClose}
      title={`${mode} User`}
      subtitle="Company-scoped by default (logs in directly on company domain). Enable Group Panel access only for multi-company executives."
      size="md"
      footer={
        <>
          <Button onClick={() => formRef.current?.requestSubmit()} isLoading={isSubmitting}>
            {isAddMode ? "Create User" : "Save Changes"}
          </Button>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <form ref={formRef} onSubmit={handleSubmit(onSubmit, (errs) => { const first = Object.values(errs)[0]; toast.error(first?.message ? String(first.message) : "Please check required user fields"); })} className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2">
            <Label required>Full Name</Label>
            <Input {...register("fullName")} placeholder="Arjun Mondal" />
            {errors.fullName && <p className="text-[11px] text-danger mt-0.5">{errors.fullName.message}</p>}
          </div>
          <div>
            <Label required>Email</Label>
            <Input type="email" {...register("email")} placeholder="user@saamparktech.com" />
            {errors.email && <p className="text-[11px] text-danger mt-0.5">{errors.email.message}</p>}
          </div>
          <div>
            <Label>Phone</Label>
            <Input {...register("phone")} placeholder="+919830011223" />
            {errors.phone && <p className="text-[11px] text-danger mt-0.5">{errors.phone.message}</p>}
          </div>
          <div>
            <Label>Date of Birth (DOB)</Label>
            <Input type="date" {...register("dateOfBirth")} />
          </div>
          {isAddMode && (
            <div>
              <Label required>Initial Password</Label>
              <Input type="password" {...register("password")} placeholder="Min 8 characters" />
              {errors.password && <p className="text-[11px] text-danger mt-0.5">{errors.password.message}</p>}
            </div>
          )}
        </div>

        {isAddMode && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-border">
            <div>
              <Label required={!isSuperAdminChecked}>Company Scope</Label>
              <FormSelect
                name="companyId"
                control={control}
                isClearable
                placeholder="Select company..."
                options={companies.map((c) => ({ label: `${c.code} — ${c.name}`, value: c.id }))}
              />
            </div>
            <div>
              <Label required={!isSuperAdminChecked}>Role in Company</Label>
              <FormSelect
                name="roleId"
                control={control}
                isClearable
                placeholder="Select role..."
                options={filteredRoles.map((r) => ({ label: `${r.name} (${r.scope})`, value: r.id }))}
              />
            </div>
          </div>
        )}

        <div className="flex flex-col gap-2 pt-2 border-t border-border">
          <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
            <input type="checkbox" {...register("isSuperAdmin")} className="accent-primary" />
            <span>Super Admin (Full Group Control Plane access)</span>
          </label>
          {!isSuperAdminChecked && (
            <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input type="checkbox" {...register("canAccessGroupPanel")} className="accent-primary" />
              <span>Allow Group Panel Login (keep unchecked for company-only direct login)</span>
            </label>
          )}
          {!isAddMode && (
            <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input type="checkbox" {...register("isActive")} className="accent-primary" />
              <span>Account Active</span>
            </label>
          )}
        </div>
      </form>
    </AppPopup>
  );
}
