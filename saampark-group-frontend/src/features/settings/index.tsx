"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { KeyRound } from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "@/common/utility/apiClient";
import { useAuthStore } from "@/store/useAuthStore";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/common/components/ui/card";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";

const pwdSchema = z.object({
  currentPassword: z.string().min(6),
  newPassword: z.string().min(8, "Min 8 characters"),
});
type PwdValues = z.infer<typeof pwdSchema>;

export function SettingsIndex() {
  const user = useAuthStore((s) => s.user);
  const [saving, setSaving] = React.useState(false);
  const { register, handleSubmit, reset, formState: { errors } } = useForm<PwdValues>({
    resolver: zodResolver(pwdSchema),
    defaultValues: { currentPassword: "", newPassword: "" },
  });

  const onSubmit = async (values: PwdValues) => {
    setSaving(true);
    try {
      await apiClient.post("/api/auth/change-password", values);
      toast.success("Password updated successfully");
      reset();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Password update failed");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 max-w-2xl">
      <div>
        <h1 className="text-lg font-extrabold text-foreground tracking-tight">Account Settings</h1>
        <p className="text-xs text-muted-foreground">Manage your central Saampark Group credentials.</p>
      </div>

      <Card>
        <CardHeader><CardTitle>Profile Summary</CardTitle></CardHeader>
        <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div><p className="text-muted-foreground">Name</p><p className="font-bold">{user?.fullName}</p></div>
          <div><p className="text-muted-foreground">Email</p><p className="font-bold">{user?.email}</p></div>
          <div><p className="text-muted-foreground">Global User Code</p><p className="font-mono font-bold">{user?.globalUserCode}</p></div>
          <div><p className="text-muted-foreground">Role Level</p><p className="font-bold">{user?.isSuperAdmin ? "Super Admin" : "Standard User"}</p></div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Change Password</CardTitle>
            <CardDescription>Updates your password across all SSO-linked companies.</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-3 max-w-sm">
            <div>
              <Label required>Current Password</Label>
              <Input type="password" {...register("currentPassword")} />
              {errors.currentPassword && <p className="text-[11px] text-danger mt-0.5">{errors.currentPassword.message}</p>}
            </div>
            <div>
              <Label required>New Password</Label>
              <Input type="password" {...register("newPassword")} />
              {errors.newPassword && <p className="text-[11px] text-danger mt-0.5">{errors.newPassword.message}</p>}
            </div>
            <Button type="submit" isLoading={saving}>
              <KeyRound size={14} /> Update Password
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
