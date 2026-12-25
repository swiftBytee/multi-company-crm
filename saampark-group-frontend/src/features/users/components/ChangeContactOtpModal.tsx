"use client";

import * as React from "react";
import { Mail, Phone, Send, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { AppPopup } from "@/common/components/AppPopup";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";
import { Badge } from "@/common/components/ui/badge";
import type { GlobalUserRecord } from "../schemas/user.schema";
import { useSendContactChangeOtp, useVerifyContactChangeOtp } from "../hooks/useUsers";

export function ChangeContactOtpModal({
  visible,
  user,
  onClose,
}: {
  visible: boolean;
  user: GlobalUserRecord | null;
  onClose: () => void;
}) {
  const [channel, setChannel] = React.useState<"EMAIL" | "PHONE">("EMAIL");
  const [newValue, setNewValue] = React.useState("");
  const [otp, setOtp] = React.useState("");
  const [otpSentInfo, setOtpSentInfo] = React.useState<string | null>(null);

  const sendMut = useSendContactChangeOtp();
  const verifyMut = useVerifyContactChangeOtp();

  React.useEffect(() => {
    if (!visible) return;
    setChannel("EMAIL");
    setNewValue("");
    setOtp("");
    setOtpSentInfo(null);
  }, [visible, user]);

  if (!user) return null;

  const handleSendOtp = async () => {
    if (!newValue.trim()) {
      toast.error(channel === "EMAIL" ? "Enter new email address" : "Enter new mobile number");
      return;
    }
    try {
      const res = await sendMut.mutateAsync({ id: user.id, channel, newValue: newValue.trim() });
      setOtpSentInfo(`6-digit OTP sent via ${res.dispatchedVia.replaceAll("_", " ")} (valid 10 mins)`);
      toast.success("Verification OTP sent!");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to send OTP");
    }
  };

  const handleVerify = async () => {
    if (otp.trim().length !== 6) {
      toast.error("Enter the 6-digit OTP");
      return;
    }
    try {
      await verifyMut.mutateAsync({ id: user.id, channel, newValue: newValue.trim(), otp: otp.trim() });
      toast.success(`${channel === "EMAIL" ? "Email" : "Mobile number"} updated & synced to company ERPs`);
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "OTP verification failed");
    }
  };

  return (
    <AppPopup
      visible={visible}
      onClose={onClose}
      title={`Change Email / Mobile (OTP) — ${user.fullName}`}
      subtitle={`Current: ${user.email} • ${user.phone || "No phone set"}`}
      size="sm"
      footer={
        <>
          <Button
            onClick={handleVerify}
            isLoading={verifyMut.isPending}
            disabled={!otpSentInfo || otp.trim().length !== 6}
          >
            <ShieldCheck size={14} /> Verify OTP &amp; Update
          </Button>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <div className="space-y-3.5 text-xs">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => { setChannel("EMAIL"); setNewValue(""); setOtp(""); setOtpSentInfo(null); }}
            className={`flex-1 py-2 px-3 rounded-lg font-bold border inline-flex items-center justify-center gap-1.5 cursor-pointer ${
              channel === "EMAIL" ? "bg-primary text-white border-primary" : "bg-surface border-border text-muted-foreground"
            }`}
          >
            <Mail size={13} /> Change Email
          </button>
          <button
            type="button"
            onClick={() => { setChannel("PHONE"); setNewValue(""); setOtp(""); setOtpSentInfo(null); }}
            className={`flex-1 py-2 px-3 rounded-lg font-bold border inline-flex items-center justify-center gap-1.5 cursor-pointer ${
              channel === "PHONE" ? "bg-primary text-white border-primary" : "bg-surface border-border text-muted-foreground"
            }`}
          >
            <Phone size={13} /> Change Mobile
          </button>
        </div>

        <div>
          <Label required>{channel === "EMAIL" ? "New Email Address" : "New Mobile Number"}</Label>
          <div className="flex gap-2">
            <Input
              type={channel === "EMAIL" ? "email" : "text"}
              value={newValue}
              onChange={(e) => { setNewValue(e.target.value); setOtpSentInfo(null); }}
              placeholder={channel === "EMAIL" ? "new.email@company.com" : "+919876543210"}
            />
            <Button type="button" size="sm" variant="secondary" onClick={handleSendOtp} isLoading={sendMut.isPending}>
              <Send size={12} /> Send OTP
            </Button>
          </div>
        </div>

        {otpSentInfo && (
          <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 space-y-2">
            <Badge tone="emerald">{otpSentInfo}</Badge>
            <div>
              <Label required>Enter 6-Digit OTP</Label>
              <Input
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="123456"
                className="font-mono tracking-[0.25em] text-center font-bold"
              />
            </div>
          </div>
        )}
      </div>
    </AppPopup>
  );
}
