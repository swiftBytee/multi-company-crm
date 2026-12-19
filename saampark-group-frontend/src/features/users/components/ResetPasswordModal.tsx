"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { AppPopup } from "@/common/components/AppPopup";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";
import { resetPasswordSchema, type GlobalUserRecord, type ResetPasswordValues } from "../schemas/user.schema";
import { useResetUserPassword } from "../hooks/useUsers";

export function ResetPasswordModal({
  visible,
  user,
  onClose,
}: {
  visible: boolean;
  user: GlobalUserRecord | null;
  onClose: () => void;
}) {
  const formRef = React.useRef<HTMLFormElement>(null);
  const resetMutation = useResetUserPassword();
  const { register, handleSubmit, reset, formState: { errors } } = useForm<ResetPasswordValues>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { newPassword: "" },
  });

  React.useEffect(() => {
    if (visible) reset({ newPassword: "" });
  }, [visible, reset]);

  const onSubmit = async (v: ResetPasswordValues) => {
    if (!user) return;
    try {
      await resetMutation.mutateAsync({ id: user.id, newPassword: v.newPassword });
      toast.success(`Password reset for ${user.email}`);
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Reset failed");
    }
  };

  return (
    <AppPopup
      visible={visible}
      onClose={onClose}
      title={`Reset Password — ${user?.fullName || ""}`}
      size="sm"
      footer={
        <>
          <Button onClick={() => formRef.current?.requestSubmit()} isLoading={resetMutation.isPending}>
            Update Password
          </Button>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <form ref={formRef} onSubmit={handleSubmit(onSubmit)} className="space-y-2">
        <Label required>New Password (min 8 chars)</Label>
        <Input type="password" {...register("newPassword")} placeholder="Enter new strong password" />
        {errors.newPassword && <p className="text-[11px] text-danger">{errors.newPassword.message}</p>}
      </form>
    </AppPopup>
  );
}
