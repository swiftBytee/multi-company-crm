"use client";

import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Copy, ExternalLink, FileText, Landmark, Search, ShieldAlert, ShieldCheck, Upload, UserPlus, Zap } from "lucide-react";
import { toast } from "sonner";
import { apiClient, resolveUploadUrl } from "@/common/utility/apiClient";
import { AppPopup } from "@/common/components/AppPopup";
import { SearchableSelect } from "@/common/components/SearchableSelect";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";
import { useTenantStore } from "@/store/useTenantStore";

interface CompanyRoleOption { id: string; name: string; slug: string; scope: string; }
interface BranchOption { id: string; name: string; branchCode: string; subBranches?: Array<{ id: string; name: string; subBranchCode: string }>; }
interface DeptOption { id: string; name: string; designations?: Array<{ id: string; title: string }>; }
interface ShiftOption { id: string; name: string; startTime: string; endTime: string; }

export interface ResubmitDraftUser {
  id: string; fullName: string; email: string; phone?: string | null; dateOfBirth?: string | null;
  employeeProfile?: {
    branchId: string; subBranchId?: string | null; departmentId?: string | null; designationId?: string | null; shiftId?: string | null;
    employeeCategory: string; employmentType?: string; workMode: string; dateOfJoining?: string; dateOfBirth?: string | null;
    panNumber?: string | null; aadhaarMasked?: string | null; bankName?: string | null; bankBranchName?: string | null;
    bankAccountHolderName?: string | null; bankIfsc?: string | null; kycRejectionReason?: string | null;
    documents?: Array<{ id: string; docType: string; title: string; fileUrl: string }>;
  } | null;
}

const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;

export function CreateUserKycModal({ visible, onClose, resubmitUser = null }: { visible: boolean; onClose: () => void; resubmitUser?: ResubmitDraftUser | null; }) {
  const qc = useQueryClient();
  const { user, activeRole, activeBranchId } = useTenantStore();
  const isSuperAdmin = Boolean(user?.isSuperAdmin || activeRole?.slug === "super-admin");
  const isResubmit = Boolean(resubmitUser);

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [masterRoleId, setMasterRoleId] = useState("");
  const [password, setPassword] = useState("");
  const [branchId, setBranchId] = useState("");
  const [subBranchId, setSubBranchId] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [designationId, setDesignationId] = useState("");
  const [shiftId, setShiftId] = useState("");
  const [employeeCategory, setEmployeeCategory] = useState("FIXED_SALARY");
  const [employmentType, setEmploymentType] = useState("FULL_TIME");
  const [workMode, setWorkMode] = useState("OFFICE");
  const [dateOfJoining, setDateOfJoining] = useState(new Date().toISOString().slice(0, 10));

  const [panNumber, setPanNumber] = useState("");
  const [aadhaarLast4, setAadhaarLast4] = useState("");
  const [bankIfsc, setBankIfsc] = useState("");
  const [bankName, setBankName] = useState("");
  const [bankBranchName, setBankBranchName] = useState("");
  const [bankAccountHolderName, setBankAccountHolderName] = useState("");
  const [bankAccountNo, setBankAccountNo] = useState("");
  const [lookingUpIfsc, setLookingUpIfsc] = useState(false);

  const [panFile, setPanFile] = useState<File | null>(null);
  const [aadhaarFile, setAadhaarFile] = useState<File | null>(null);
  const [bankProofFile, setBankProofFile] = useState<File | null>(null);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [fastTrackResult, setFastTrackResult] = useState<{ fullName: string; email: string; temporaryPassword: string } | null>(null);

  const { data: roles = [] } = useQuery({ queryKey: ["rbac-company-roles"], enabled: visible, queryFn: async () => (await apiClient.get<CompanyRoleOption[]>("/api/rbac/roles")).data });
  const { data: branches = [] } = useQuery({ queryKey: ["topbar-branches", "all"], enabled: visible, queryFn: async () => (await apiClient.get<BranchOption[]>("/api/org/branches", { all: "true" })).data });
  const { data: depts = [] } = useQuery({ queryKey: ["hr-depts"], enabled: visible, queryFn: async () => (await apiClient.get<DeptOption[]>("/api/hr/departments")).data });
  const { data: shifts = [] } = useQuery({ queryKey: ["hr-shifts"], enabled: visible, queryFn: async () => (await apiClient.get<ShiftOption[]>("/api/hr/shifts")).data });

  const selectableRoles = useMemo(() => roles.filter((r) => isSuperAdmin || r.slug !== "super-admin"), [roles, isSuperAdmin]);
  const selectedRole = useMemo(() => selectableRoles.find((r) => r.id === masterRoleId) ?? null, [selectableRoles, masterRoleId]);
  const subBranches = useMemo(() => branches.find((b) => b.id === branchId)?.subBranches ?? [], [branches, branchId]);
  const designations = useMemo(() => depts.find((d) => d.id === departmentId)?.designations ?? [], [depts, departmentId]);

  useEffect(() => {
    if (!visible) return;
    setFastTrackResult(null); setPanFile(null); setAadhaarFile(null); setBankProofFile(null); setPhotoFile(null); setPassword("");
    if (resubmitUser) {
      const ep = resubmitUser.employeeProfile;
      setFullName(resubmitUser.fullName || ""); setEmail(resubmitUser.email || ""); setPhone(resubmitUser.phone || "");
      const dobRaw = resubmitUser.dateOfBirth || ep?.dateOfBirth || "";
      setDateOfBirth(dobRaw ? String(dobRaw).slice(0, 10) : "");
      setBranchId(ep?.branchId || activeBranchId || branches[0]?.id || ""); setSubBranchId(ep?.subBranchId || "");
      setDepartmentId(ep?.departmentId || ""); setDesignationId(ep?.designationId || ""); setShiftId(ep?.shiftId || "");
      setEmployeeCategory(ep?.employeeCategory || "FIXED_SALARY"); setEmploymentType(ep?.employmentType || "FULL_TIME"); setWorkMode(ep?.workMode || "OFFICE");
      setDateOfJoining(ep?.dateOfJoining ? String(ep.dateOfJoining).slice(0, 10) : new Date().toISOString().slice(0, 10));
      setPanNumber(ep?.panNumber || ""); setAadhaarLast4((ep?.aadhaarMasked || "").replace(/\D/g, "").slice(-4));
      setBankIfsc(ep?.bankIfsc || ""); setBankName(ep?.bankName || ""); setBankBranchName(ep?.bankBranchName || "");
      setBankAccountHolderName(ep?.bankAccountHolderName || resubmitUser.fullName || ""); setBankAccountNo("");
    } else {
      setFullName(""); setEmail(""); setPhone(""); setDateOfBirth(""); setMasterRoleId("");
      setBranchId(activeBranchId || branches[0]?.id || ""); setSubBranchId(""); setDepartmentId(""); setDesignationId(""); setShiftId("");
      setEmployeeCategory("FIXED_SALARY"); setEmploymentType("FULL_TIME"); setWorkMode("OFFICE");
      setDateOfJoining(new Date().toISOString().slice(0, 10));
      setPanNumber(""); setAadhaarLast4(""); setBankIfsc(""); setBankName(""); setBankBranchName(""); setBankAccountHolderName(""); setBankAccountNo("");
    }
  }, [visible, resubmitUser, activeBranchId, branches]);

  const handleIfscLookup = async () => {
    const code = bankIfsc.trim().toUpperCase();
    if (!IFSC_REGEX.test(code)) return toast.error("Enter a valid 11-character IFSC code first");
    setLookingUpIfsc(true);
    try {
      const res = await apiClient.get<{ BANK?: string; BRANCH?: string; bankName?: string; branchName?: string }>(`/api/kyc/ifsc/${code}`);
      if (res.data?.bankName || res.data?.BANK) setBankName(res.data.bankName || res.data.BANK || "");
      if (res.data?.branchName || res.data?.BRANCH) setBankBranchName(res.data.branchName || res.data.BRANCH || "");
      toast.success("Bank & branch auto-filled via IFSC");
    } catch (err) { toast.error(err instanceof Error ? err.message : "IFSC lookup failed"); } finally { setLookingUpIfsc(false); }
  };

  const existingDocs = resubmitUser?.employeeProfile?.documents ?? [];
  const existingPanDoc = existingDocs.find((d) => d.docType === "PAN");
  const existingAadhaarDoc = existingDocs.find((d) => d.docType === "AADHAAR");
  const existingBankDoc = existingDocs.find((d) => d.docType === "CANCELLED_CHEQUE" || d.docType === "PASSBOOK_FRONT");

  const submitMut = useMutation({
    mutationFn: async () => {
      if (fullName.trim().length < 2) throw new Error("Full name is required");
      if (!email.includes("@")) throw new Error("Valid work email is required");
      if (phone.trim().length < 8) throw new Error("Valid mobile number is required");
      if (!selectedRole && !isResubmit) throw new Error("Select a role (e.g. Developer)");
      if (!branchId) throw new Error("Select a branch");
      if (!PAN_REGEX.test(panNumber.trim().toUpperCase())) throw new Error("Valid 10-character PAN number is required");
      if (!/^\d{4}$/.test(aadhaarLast4.trim())) throw new Error("Enter the last 4 digits of Aadhaar");
      if (bankName.trim().length < 2 || bankAccountNo.trim().length < 6 || !IFSC_REGEX.test(bankIfsc.trim().toUpperCase())) throw new Error("Complete bank details (Name, Account No, valid IFSC) are mandatory");
      if (!panFile && !existingPanDoc) throw new Error("PAN Card proof upload is mandatory");
      if (!aadhaarFile && !existingAadhaarDoc) throw new Error("Aadhaar Card proof upload is mandatory");
      if (!bankProofFile && !existingBankDoc) throw new Error("Bank Passbook / Cancelled Cheque upload is mandatory");

      const fd = new FormData();
      fd.append("fullName", fullName.trim()); fd.append("email", email.trim().toLowerCase()); fd.append("phone", phone.trim());
      if (dateOfBirth) fd.append("dateOfBirth", dateOfBirth);
      if (selectedRole) { fd.append("masterRoleId", selectedRole.id); fd.append("roleSlug", selectedRole.slug); fd.append("roleName", selectedRole.name); }
      if (password.trim()) fd.append("password", password.trim());
      fd.append("branchId", branchId); if (subBranchId) fd.append("subBranchId", subBranchId);
      if (departmentId) fd.append("departmentId", departmentId); if (designationId) fd.append("designationId", designationId); if (shiftId) fd.append("shiftId", shiftId);
      fd.append("employeeCategory", employeeCategory); fd.append("employmentType", employmentType); fd.append("workMode", workMode); fd.append("dateOfJoining", dateOfJoining);
      fd.append("panNumber", panNumber.trim().toUpperCase()); fd.append("aadhaarLast4", aadhaarLast4.trim());
      fd.append("bankName", bankName.trim()); if (bankBranchName.trim()) fd.append("bankBranchName", bankBranchName.trim());
      fd.append("bankAccountHolderName", bankAccountHolderName.trim() || fullName.trim()); fd.append("bankAccountNo", bankAccountNo.trim()); fd.append("bankIfsc", bankIfsc.trim().toUpperCase());
      if (panFile) fd.append("panDoc", panFile); if (aadhaarFile) fd.append("aadhaarDoc", aadhaarFile); if (bankProofFile) fd.append("bankProofDoc", bankProofFile); if (photoFile) fd.append("photoDoc", photoFile);

      return apiClient.post<{ mode: "ACTIVATED_IMMEDIATELY" | "PENDING_SUPERADMIN_APPROVAL"; temporaryPassword?: string }>(
        isResubmit ? `/api/rbac/users/${resubmitUser!.id}/resubmit` : "/api/rbac/users", fd
      );
    },
    onSuccess: (res) => {
      ["rbac-users", "hr-employees", "profiles-users-directory", "erp-approval-reqs", "kyc-review-queue"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      if (res.data?.mode === "ACTIVATED_IMMEDIATELY" && res.data.temporaryPassword) {
        toast.success(res.message || "User activated immediately (Super Admin Fast-Track)!");
        setFastTrackResult({ fullName: fullName.trim(), email: email.trim().toLowerCase(), temporaryPassword: res.data.temporaryPassword });
      } else {
        toast.success(res.message || "Submitted for Super Admin approval. Alert email sent!");
        onClose();
      }
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "User onboarding failed"),
  });

  return (
    <AppPopup
      visible={visible} onClose={onClose}
      title={isResubmit ? `Fix & Resubmit User Onboarding — ${resubmitUser?.fullName}` : "Create Company User & Mandatory KYC"}
      subtitle="Company-scoped user with DOB, PAN, Aadhaar, Bank details & proof uploads. Signs in directly at /login without Group Panel access."
      size="xl"
      footer={fastTrackResult ? <Button onClick={onClose}>Done</Button> : (
        <>
          <Button onClick={() => submitMut.mutate()} isLoading={submitMut.isPending}>
            {isSuperAdmin && !isResubmit ? <><Zap size={14} /> Create, Verify KYC &amp; Activate Immediately</> : <><UserPlus size={14} /> {isResubmit ? "Resubmit for Super Admin Approval" : "Submit for Super Admin Approval"}</>}
          </Button>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
        </>
      )}
    >
      {fastTrackResult ? (
        <div className="p-4 rounded-xl border border-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/30 space-y-3 text-xs">
          <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300 font-extrabold text-sm"><CheckCircle2 size={18} /> User Activated Immediately (Super Admin Fast-Track)</div>
          <div className="p-3 rounded-xl bg-surface border border-border flex flex-wrap items-center justify-between gap-2">
            <div><p className="text-[11px] text-muted-foreground">Login Email</p><p className="font-mono font-bold">{fastTrackResult.email}</p></div>
            <div><p className="text-[11px] text-muted-foreground">Temporary Password</p><p className="font-mono font-extrabold text-primary text-sm">{fastTrackResult.temporaryPassword}</p></div>
            <Button size="sm" variant="secondary" onClick={() => { navigator.clipboard?.writeText(`Email: ${fastTrackResult.email}\nPassword: ${fastTrackResult.temporaryPassword}\nLogin: ${window.location.origin}/login`); toast.success("Credentials copied"); }}><Copy size={12} /> Copy Credentials</Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4 text-xs">
          {isSuperAdmin && !isResubmit ? (
            <div className="p-3 rounded-xl border border-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200 flex items-start gap-2">
              <Zap size={16} className="text-emerald-600 shrink-0 mt-0.5" />
              <div><p className="font-extrabold">Super Admin Fast-Track Active</p><p className="text-[11px] opacity-90">Bypasses approval queue, verifies KYC immediately, and emails direct login credentials right away.</p></div>
            </div>
          ) : (
            <div className="p-3 rounded-xl border border-amber-300 bg-amber-50/80 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 flex items-start gap-2">
              <ShieldAlert size={16} className="text-amber-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-extrabold">Super Admin Approval Required</p>
                <p className="text-[11px] opacity-90">PAN, Aadhaar, Bank details &amp; proof uploads are mandatory. Submitting alerts Super Admin by email — login activates only after approval.</p>
                {resubmitUser?.employeeProfile?.kycRejectionReason && <p className="mt-1 font-bold text-rose-700">Previous Rejection: {resubmitUser.employeeProfile.kycRejectionReason}</p>}
              </div>
            </div>
          )}

          <div className="p-3.5 rounded-xl border border-border bg-muted/20 space-y-3">
            <p className="font-extrabold text-xs uppercase tracking-wider text-primary flex items-center gap-1.5"><ShieldCheck size={14} /> 1. Account, DOB, Role &amp; Branch</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div><Label required>Full Name</Label><Input value={fullName} onChange={(e) => { setFullName(e.target.value); if (!bankAccountHolderName) setBankAccountHolderName(e.target.value); }} placeholder="e.g. Rahul Sharma" /></div>
              <div><Label required>Work Email (Login ID)</Label><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} disabled={isResubmit} placeholder="rahul@company.com" /></div>
              <div><Label required>Mobile Number</Label><Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 9876543210" /></div>
              <div><Label>Date of Birth (DOB)</Label><Input type="date" value={dateOfBirth} onChange={(e) => setDateOfBirth(e.target.value)} /></div>
              <div><Label required>Role</Label><SearchableSelect options={selectableRoles.map((r) => ({ value: r.id, label: r.name, badge: r.slug }))} value={masterRoleId} onChange={setMasterRoleId} placeholder="Select role (e.g. Developer)..." /></div>
              <div><Label required>Branch</Label><SearchableSelect options={branches.map((b) => ({ value: b.id, label: `${b.branchCode} — ${b.name}`, badge: b.branchCode }))} value={branchId} onChange={(v) => { setBranchId(v); setSubBranchId(""); }} placeholder="Select branch..." /></div>
              <div><Label>Sub-Branch (Optional)</Label><SearchableSelect options={subBranches.map((sb) => ({ value: sb.id, label: `${sb.subBranchCode} — ${sb.name}`, badge: sb.subBranchCode }))} value={subBranchId} onChange={setSubBranchId} placeholder="Entire branch..." /></div>
              <div><Label>Employee Category</Label><select value={employeeCategory} onChange={(e) => setEmployeeCategory(e.target.value)} className="inputField"><option value="FIXED_SALARY">Fixed Salary</option><option value="COMMISSION_BASED">Commission Based</option><option value="SALES_FIELD">Sales / Field</option></select></div>
              <div><Label>Work Mode</Label><select value={workMode} onChange={(e) => setWorkMode(e.target.value)} className="inputField"><option value="OFFICE">Office</option><option value="WORK_FROM_HOME">Work From Home</option><option value="HYBRID">Hybrid</option><option value="FIELD">Field</option></select></div>
              <div><Label>Department</Label><SearchableSelect options={depts.map((d) => ({ value: d.id, label: d.name }))} value={departmentId} onChange={(v) => { setDepartmentId(v); setDesignationId(""); }} placeholder="Optional..." /></div>
              <div><Label>Designation</Label><SearchableSelect options={designations.map((d) => ({ value: d.id, label: d.title }))} value={designationId} onChange={setDesignationId} placeholder="Optional..." /></div>
              <div><Label>Shift</Label><SearchableSelect options={shifts.map((s) => ({ value: s.id, label: `${s.name} (${s.startTime}-${s.endTime})` }))} value={shiftId} onChange={setShiftId} placeholder="Optional..." /></div>
              <div><Label>Date of Joining</Label><Input type="date" value={dateOfJoining} onChange={(e) => setDateOfJoining(e.target.value)} /></div>
              <div className="sm:col-span-2"><Label>Temporary Login Password (Optional — Auto-generated if blank)</Label><Input value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Leave blank to auto-generate" /></div>
            </div>
          </div>

          <div className="p-3.5 rounded-xl border border-border bg-muted/20 space-y-3">
            <p className="font-extrabold text-xs uppercase tracking-wider text-primary flex items-center gap-1.5"><Landmark size={14} /> 2. Mandatory KYC &amp; Bank Details</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div><Label required>PAN Number</Label><Input value={panNumber} onChange={(e) => setPanNumber(e.target.value.toUpperCase().slice(0, 10))} placeholder="10-char PAN" className="font-mono uppercase" /></div>
              <div><Label required>Aadhaar Last 4 Digits</Label><Input value={aadhaarLast4} onChange={(e) => setAadhaarLast4(e.target.value.replace(/\D/g, "").slice(0, 4))} placeholder="Last 4 digits" className="font-mono" /></div>
              <div><Label required>Bank IFSC Code</Label><div className="flex gap-1.5"><Input value={bankIfsc} onChange={(e) => setBankIfsc(e.target.value.toUpperCase().slice(0, 11))} placeholder="11-char IFSC" className="font-mono uppercase" /><Button type="button" size="sm" variant="secondary" onClick={handleIfscLookup} isLoading={lookingUpIfsc}><Search size={12} /></Button></div></div>
              <div><Label required>Bank Name</Label><Input value={bankName} onChange={(e) => setBankName(e.target.value)} placeholder="Bank Name" /></div>
              <div><Label>Bank Branch</Label><Input value={bankBranchName} onChange={(e) => setBankBranchName(e.target.value)} /></div>
              <div><Label required>Account Holder Name</Label><Input value={bankAccountHolderName} onChange={(e) => setBankAccountHolderName(e.target.value)} /></div>
              <div className="sm:col-span-3"><Label required>Bank Account Number</Label><Input value={bankAccountNo} onChange={(e) => setBankAccountNo(e.target.value.replace(/\s+/g, ""))} className="font-mono" /></div>
            </div>
          </div>

          <div className="p-3.5 rounded-xl border border-border bg-muted/20 space-y-3">
            <p className="font-extrabold text-xs uppercase tracking-wider text-primary flex items-center gap-1.5"><Upload size={14} /> 3. Mandatory KYC Proof Uploads</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-2.5 rounded-xl bg-surface border border-border space-y-1.5"><div className="flex items-center justify-between"><Label required className="mb-0">PAN Card Proof</Label>{existingPanDoc && <a href={resolveUploadUrl(existingPanDoc.fileUrl)} target="_blank" rel="noreferrer" className="text-[10.5px] text-primary hover:underline inline-flex items-center gap-0.5"><FileText size={11} /> Existing <ExternalLink size={10} /></a>}</div><input type="file" accept=".pdf,image/*" onChange={(e) => setPanFile(e.target.files?.[0] ?? null)} className="text-[11px] w-full" /></div>
              <div className="p-2.5 rounded-xl bg-surface border border-border space-y-1.5"><div className="flex items-center justify-between"><Label required className="mb-0">Aadhaar Card Proof</Label>{existingAadhaarDoc && <a href={resolveUploadUrl(existingAadhaarDoc.fileUrl)} target="_blank" rel="noreferrer" className="text-[10.5px] text-primary hover:underline inline-flex items-center gap-0.5"><FileText size={11} /> Existing <ExternalLink size={10} /></a>}</div><input type="file" accept=".pdf,image/*" onChange={(e) => setAadhaarFile(e.target.files?.[0] ?? null)} className="text-[11px] w-full" /></div>
              <div className="p-2.5 rounded-xl bg-surface border border-border space-y-1.5"><div className="flex items-center justify-between"><Label required className="mb-0">Bank Passbook / Cancelled Cheque</Label>{existingBankDoc && <a href={resolveUploadUrl(existingBankDoc.fileUrl)} target="_blank" rel="noreferrer" className="text-[10.5px] text-primary hover:underline inline-flex items-center gap-0.5"><FileText size={11} /> Existing <ExternalLink size={10} /></a>}</div><input type="file" accept=".pdf,image/*" onChange={(e) => setBankProofFile(e.target.files?.[0] ?? null)} className="text-[11px] w-full" /></div>
              <div className="p-2.5 rounded-xl bg-surface border border-border space-y-1.5"><Label className="mb-0">Profile Photo (Optional)</Label><input type="file" accept="image/*" onChange={(e) => setPhotoFile(e.target.files?.[0] ?? null)} className="text-[11px] w-full" /></div>
            </div>
          </div>
        </div>
      )}
    </AppPopup>
  );
}
