"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, EyeOff, Lock, Mail, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";
import { useAuthStore, type GroupCompanyChoice, type GroupRoleChoice } from "@/store/useAuthStore";
import { loginSchema, type LoginFormValues } from "./schemas/login.schema";
import { loginFormDefaults } from "./constants/loginFormDefaults";
import { useGroupLogin, useSelectContext } from "./hooks/useGroupAuth";
import { CompanyPickerModal } from "./components/CompanyPickerModal";
import { RolePickerModal } from "./components/RolePickerModal";

export function LoginIndex() {
  const router = useRouter();
  const { setSession } = useAuthStore();
  const loginMutation = useGroupLogin();
  const selectContextMutation = useSelectContext();

  const [showPassword, setShowPassword] = React.useState(false);
  const [companyPickerOpen, setCompanyPickerOpen] = React.useState(false);
  const [rolePickerOpen, setRolePickerOpen] = React.useState(false);
  const [companies, setCompanies] = React.useState<GroupCompanyChoice[]>([]);
  const [isSuperAdmin, setIsSuperAdmin] = React.useState(false);
  const [selectedCompany, setSelectedCompany] = React.useState<GroupCompanyChoice | null>(null);
  const [roleChoices, setRoleChoices] = React.useState<GroupRoleChoice[]>([]);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: loginFormDefaults,
  });

  const onSubmit = async (values: LoginFormValues) => {
    try {
      const data = await loginMutation.mutateAsync(values);
      setSession(data.token, data.user, data.companies);
      setCompanies(data.companies);
      setIsSuperAdmin(data.user.isSuperAdmin);
      toast.success(`Welcome back, ${data.user.fullName}`);

      if (data.user.isSuperAdmin) {
        router.push("/dashboard");
      } else {
        setCompanyPickerOpen(true);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Login failed");
    }
  };

  const handleSelectCompany = async (choice: GroupCompanyChoice) => {
    setSelectedCompany(choice);
    try {
      const res = await selectContextMutation.mutateAsync({
        companyId: choice.company.id,
        targetDomain: choice.company.primaryDomain,
      });
      if (res.requiresRolePicker && res.roles) {
        setRoleChoices(res.roles);
        setCompanyPickerOpen(false);
        setRolePickerOpen(true);
        return;
      }
      if (res.redirectUrl) {
        toast.success(`Redirecting to ${choice.company.name}...`);
        window.location.href = res.redirectUrl;
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unable to open company");
    }
  };

  const handleSelectRole = async (role: GroupRoleChoice) => {
    if (!selectedCompany) return;
    try {
      const res = await selectContextMutation.mutateAsync({
        companyId: selectedCompany.company.id,
        roleId: role.id,
        targetDomain: selectedCompany.company.primaryDomain,
      });
      if (res.redirectUrl) {
        toast.success(`Opening ${selectedCompany.company.name} as ${role.name}...`);
        window.location.href = res.redirectUrl;
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unable to issue SSO handoff");
    }
  };

  return (
    <div className="min-h-screen relative flex items-center justify-center p-4 bg-background overflow-hidden">
      {/* Ambient gradient mesh inspired by src.zip */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        <div className="absolute -top-[15%] -left-[10%] w-[520px] h-[520px] rounded-full bg-blue-500/15 blur-[130px]" />
        <div className="absolute -bottom-[15%] -right-[10%] w-[520px] h-[520px] rounded-full bg-indigo-500/15 blur-[130px]" />
        <div className="absolute inset-0 bg-auth-grid opacity-60" />
      </div>

      <div className="relative z-10 w-full max-w-md glass-panel p-6 sm:p-8 shadow-xl">
        <div className="flex flex-col items-center text-center mb-6">
          <div className="w-12 h-12 rounded-sm bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center font-black text-xl shadow-md mb-3">
            S
          </div>
          <h1 className="text-lg font-extrabold tracking-tight text-foreground">SAAMPARK GROUP</h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Single Sign-On for all companies &amp; Control Plane
          </p>
          <div className="inline-flex items-center gap-1.5 mt-2.5 px-2.5 py-1 rounded-sm badge-blue text-[11px] font-semibold">
            <ShieldCheck size={13} /> Central Auth Portal
          </div>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <Label htmlFor="email" required>Email Address</Label>
            <Input
              id="email"
              type="email"
              placeholder="superadmin@saampark.com"
              leftIcon={<Mail size={14} />}
              {...register("email")}
            />
            {errors.email && <p className="text-[11px] text-danger mt-1">{errors.email.message}</p>}
          </div>

          <div>
            <Label htmlFor="password" required>Password</Label>
            <Input
              id="password"
              type={showPassword ? "text" : "password"}
              placeholder="Enter password"
              leftIcon={<Lock size={14} />}
              rightIcon={
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="text-muted-foreground hover:text-foreground cursor-pointer"
                  aria-label="Toggle password visibility"
                >
                  {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              }
              {...register("password")}
            />
            {errors.password && <p className="text-[11px] text-danger mt-1">{errors.password.message}</p>}
          </div>

          <Button type="submit" size="lg" className="w-full" isLoading={loginMutation.isPending}>
            Sign In to Saampark Group
          </Button>
        </form>

        <p className="text-[11px] text-center text-muted-foreground mt-5 pt-4 border-t border-border">
          After login, choose your company workspace. If multiple roles are assigned, you&apos;ll pick one next.
        </p>
      </div>

      <CompanyPickerModal
        visible={companyPickerOpen}
        onClose={() => setCompanyPickerOpen(false)}
        companies={companies}
        isSuperAdmin={isSuperAdmin}
        isLoading={selectContextMutation.isPending}
        onSelectCompany={handleSelectCompany}
        onEnterControlPlane={() => router.push("/dashboard")}
      />

      <RolePickerModal
        visible={rolePickerOpen}
        onClose={() => setRolePickerOpen(false)}
        companyName={selectedCompany?.company.name || ""}
        roles={roleChoices}
        isLoading={selectContextMutation.isPending}
        onSelectRole={handleSelectRole}
      />
    </div>
  );
}
