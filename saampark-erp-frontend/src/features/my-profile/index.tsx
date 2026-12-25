"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Calendar, Camera, Edit3, ExternalLink, FileText, History, Landmark, Mail, Phone, ShieldCheck, Sparkles, Trash2, Upload, UserCircle2 } from "lucide-react";
import { PRESET_AVATAR_COLORS, PRESET_AVATAR_ICONS, UserAvatar } from "@/common/components/UserAvatar";
import { useTenantStore } from "@/store/useTenantStore";
import { toast } from "sonner";
import { apiClient, resolveUploadUrl } from "@/common/utility/apiClient";
import { formatDateDMY, formatDateTimeDMY } from "@/common/utility/dateFormat";
import { AppPopup } from "@/common/components/AppPopup";
import { StatusBadge } from "@/common/components/StatusBadge";
import { Tabs } from "@/common/components/Tabs";
import { DetailPageSkeleton } from "@/common/components/Skeleton";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";
import { Textarea } from "@/common/components/ui/textarea";

interface MyProfileResponse {
  activeRole: { id: string; name: string; slug: string };
  user: {
    id: string; fullName: string; email: string; phone: string | null; dateOfBirth: string | null; profileStatus: string; avatarUrl: string | null; isActive: boolean;
    branchAccess: Array<{ id: string; isDefault: boolean; branch?: { id: string; branchCode: string; name: string } | null; subBranch?: { id: string; subBranchCode: string; name: string } | null }>;
    employeeProfile?: {
      id: string; employeeCode: string; employeeCategory: string; employmentType: string; workMode: string; dateOfJoining: string; dateOfBirth?: string | null;
      panNumber?: string | null; aadhaarMasked?: string | null; bankName?: string | null; bankBranchName?: string | null; bankAccountHolderName?: string | null; bankAccountNo?: string | null; bankIfsc?: string | null;
      bloodGroup?: string | null; personalEmail?: string | null; emergencyContact?: string | null; emergencyRelation?: string | null; currentAddress?: string | null; permanentAddress?: string | null;
      kycStatus: string; kycRejectionReason?: string | null;
      branch?: { branchCode: string; name: string } | null;
      documents: Array<{ id: string; docType: string; title: string; docNumberMasked?: string | null; fileUrl: string; verificationStatus: string; createdAt: string }>;
    } | null;
  };
  changeRequests: Array<{
    id: string; requestType: string; documentType?: string | null; documentTitle?: string | null; documentUrl?: string | null;
    proposedChangesJson?: Record<string, unknown> | null; reason?: string | null; status: string; reviewerRemarks?: string | null;
    reviewedBy?: { fullName: string; email: string } | null; reviewedAt?: string | null; createdAt: string;
  }>;
}

const DOC_TYPES = ["PAN", "AADHAAR", "CANCELLED_CHEQUE", "PASSBOOK_FRONT", "PASSPORT", "DRIVING_LICENSE", "VOTER_ID", "ADDRESS_PROOF", "PASSPORT_PHOTO", "GRADUATION_DEGREE", "EXPERIENCE_LETTER", "SIGNED_OFFER_LETTER", "SIGNED_NDA", "OTHER"];

export function MyProfileIndex() {
  const qc = useQueryClient();
  const syncLiveProfile = useTenantStore((s) => s.syncLiveProfile);
  const [tab, setTab] = useState("overview");
  const [avatarOpen, setAvatarOpen] = useState(false);
  const [avatarMode, setAvatarMode] = useState<"photo" | "icon">("photo");
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [selectedIconId, setSelectedIconId] = useState("Rocket");
  const [selectedIconColor, setSelectedIconColor] = useState("#2563eb");

  const saveAvatarMut = useMutation({
    mutationFn: async (opts: { clear?: boolean } = {}) => {
      const fd = new FormData();
      if (opts.clear) {
        fd.append("clear", "true");
      } else if (avatarMode === "photo") {
        if (!avatarFile) throw new Error("Choose an image file (JPG, PNG, or WebP)");
        fd.append("file", avatarFile);
      } else {
        fd.append("presetIcon", `icon:${selectedIconId}:${selectedIconColor}`);
      }
      return apiClient.post<{ id: string; avatarUrl: string | null }>("/api/profiles/me/avatar", fd);
    },
    onSuccess: (res) => {
      syncLiveProfile({ user: { avatarUrl: res.data?.avatarUrl ?? null } });
      qc.invalidateQueries({ queryKey: ["my-self-profile"] });
      qc.invalidateQueries({ queryKey: ["user-360"] });
      qc.invalidateQueries({ queryKey: ["profiles-users-directory"] });
      toast.success("Profile photo / icon updated!");
      setAvatarOpen(false);
      setAvatarFile(null);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed to update avatar"),
  });
  const [editOpen, setEditOpen] = useState(false);
  const [editReason, setEditReason] = useState("");
  const [editForm, setEditForm] = useState({ fullName: "", phone: "", dateOfBirth: "", bloodGroup: "", personalEmail: "", emergencyContact: "", emergencyRelation: "", currentAddress: "", permanentAddress: "", panNumber: "", aadhaarMasked: "", bankName: "", bankBranchName: "", bankAccountHolderName: "", bankAccountNo: "", bankIfsc: "" });
  const [uploadOpen, setUploadOpen] = useState(false);
  const [docType, setDocType] = useState("PAN");
  const [docTitle, setDocTitle] = useState("PAN Card");
  const [docNumber, setDocNumber] = useState("");
  const [docReason, setDocReason] = useState("");
  const [docFile, setDocFile] = useState<File | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; title: string; docType: string } | null>(null);
  const [deleteReason, setDeleteReason] = useState("");

  const { data, isLoading, error } = useQuery({ queryKey: ["my-self-profile"], queryFn: async () => (await apiClient.get<MyProfileResponse>("/api/profiles/me")).data });

  const submitUpdateReqMut = useMutation({
    mutationFn: async () => {
      const cleaned: Record<string, string> = {};
      for (const [k, v] of Object.entries(editForm)) if (v.trim()) cleaned[k] = v.trim();
      if (Object.keys(cleaned).length === 0) throw new Error("Fill at least one field to request an update");
      const fd = new FormData();
      fd.append("requestType", "PROFILE_UPDATE");
      fd.append("proposedChangesJson", JSON.stringify(cleaned));
      fd.append("reason", editReason.trim() || "Self-service profile update request");
      return apiClient.post("/api/profiles/me/requests", fd);
    },
    onSuccess: (res) => { qc.invalidateQueries({ queryKey: ["my-self-profile"] }); toast.success(res.message || "Profile update request submitted!"); setEditOpen(false); setEditReason(""); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed to submit update request"),
  });

  const submitUploadReqMut = useMutation({
    mutationFn: async () => {
      if (!docFile) throw new Error("Please select a PDF or image file to upload");
      const fd = new FormData();
      fd.append("requestType", "DOCUMENT_UPLOAD");
      fd.append("documentType", docType);
      fd.append("documentTitle", docTitle.trim() || docType);
      if (docNumber.trim()) fd.append("documentNumber", docNumber.trim());
      fd.append("reason", docReason.trim() || "New KYC / profile requirement document uploaded");
      fd.append("file", docFile);
      return apiClient.post("/api/profiles/me/requests", fd);
    },
    onSuccess: (res) => { qc.invalidateQueries({ queryKey: ["my-self-profile"] }); toast.success(res.message || "Document upload request submitted!"); setUploadOpen(false); setDocFile(null); setDocNumber(""); setDocReason(""); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Upload request failed"),
  });

  const submitDeleteReqMut = useMutation({
    mutationFn: async () => {
      if (!deleteTarget) throw new Error("Select a document to delete");
      if (deleteReason.trim().length < 3) throw new Error("Please specify why this document should be deleted");
      const fd = new FormData();
      fd.append("requestType", "DOCUMENT_DELETE");
      fd.append("targetDocumentId", deleteTarget.id);
      fd.append("reason", deleteReason.trim());
      return apiClient.post("/api/profiles/me/requests", fd);
    },
    onSuccess: (res) => { qc.invalidateQueries({ queryKey: ["my-self-profile"] }); toast.success(res.message || "Document deletion request sent to Admin"); setDeleteTarget(null); setDeleteReason(""); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Deletion request failed"),
  });

  if (isLoading) return <DetailPageSkeleton />;
  if (error || !data) return <p className="text-xs text-danger p-6">{error instanceof Error ? error.message : "Unable to load your profile"}</p>;

  const { user, activeRole, changeRequests } = data;
  const emp = user.employeeProfile;
  const dob = user.dateOfBirth || emp?.dateOfBirth || null;
  const pendingCount = changeRequests.filter((r) => r.status === "PENDING").length;

  const openEditModal = () => {
    setEditForm({
      fullName: user.fullName || "", phone: user.phone || "", dateOfBirth: dob ? String(dob).slice(0, 10) : "",
      bloodGroup: emp?.bloodGroup || "", personalEmail: emp?.personalEmail || "", emergencyContact: emp?.emergencyContact || "", emergencyRelation: emp?.emergencyRelation || "",
      currentAddress: emp?.currentAddress || "", permanentAddress: emp?.permanentAddress || "",
      panNumber: emp?.panNumber || "", aadhaarMasked: emp?.aadhaarMasked || "",
      bankName: emp?.bankName || "", bankBranchName: emp?.bankBranchName || "", bankAccountHolderName: emp?.bankAccountHolderName || "", bankAccountNo: emp?.bankAccountNo || "", bankIfsc: emp?.bankIfsc || "",
    });
    setEditReason("");
    setEditOpen(true);
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-gradient-to-r from-[#0A1128] via-[#172a5e] to-[#1d4ed8] text-white p-5 shadow-lg border border-blue-900/50 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <button
              type="button"
              onClick={() => setAvatarOpen(true)}
              title="Change profile photo or icon"
              className="relative group shrink-0 cursor-pointer"
            >
              <UserAvatar name={user.fullName} avatarUrl={user.avatarUrl} size="xl" rounded="xl" showName={false} />
              <span className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-white text-blue-700 shadow-md flex items-center justify-center group-hover:scale-110 transition-transform">
                <Camera size={12} />
              </span>
            </button>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg sm:text-xl font-black tracking-tight">{user.fullName}</h1>
                <Badge tone="blue">{activeRole.name}</Badge>
                {emp?.employeeCode && <Badge tone="amber" className="font-mono">{emp.employeeCode}</Badge>}
                <StatusBadge status={user.profileStatus || "ACTIVE"} />
                {emp?.kycStatus && <StatusBadge status={emp.kycStatus} />}
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-blue-100/90">
                <span className="inline-flex items-center gap-1"><Mail size={12} /> {user.email}</span>
                {user.phone && <span className="inline-flex items-center gap-1"><Phone size={12} /> {user.phone}</span>}
                {dob && <span className="inline-flex items-center gap-1"><Calendar size={12} /> DOB: {formatDateDMY(dob)}</span>}
                {emp?.branch && <span className="inline-flex items-center gap-1"><Building2 size={12} /> {emp.branch.branchCode} — {emp.branch.name}</span>}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="secondary" onClick={() => setAvatarOpen(true)}><Camera size={13} /> Photo / Icon</Button>
            <Button size="sm" variant="secondary" onClick={openEditModal}><Edit3 size={13} /> Request Profile Update</Button>
            <Button size="sm" variant="success" onClick={() => setUploadOpen(true)}><Upload size={13} /> Upload KYC / Document</Button>
          </div>
        </div>
      </div>

      <Tabs activeTab={tab} onChange={setTab} tabs={[
        { id: "overview", label: "My Details & Banking" },
        { id: "documents", label: `My KYC & Documents (${emp?.documents?.length ?? 0})` },
        { id: "requests", label: `Change Requests & History (${changeRequests.length}${pendingCount ? ` • ${pendingCount} Pending` : ""})` },
      ]} />

      {tab === "overview" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
          <div className="surface-card p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-border pb-2">
              <p className="font-extrabold text-sm inline-flex items-center gap-1.5"><UserCircle2 size={15} className="text-primary" /> Personal &amp; Organization Info</p>
              <Button size="sm" variant="secondary" onClick={openEditModal}><Edit3 size={12} /> Request Edit</Button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><p className="text-[10.5px] text-muted-foreground">Profile Status</p><StatusBadge status={user.profileStatus || "ACTIVE"} /></div>
              <div><p className="text-[10.5px] text-muted-foreground">Date of Birth</p><p className="font-mono font-bold">{formatDateDMY(dob)}</p></div>
              <div><p className="text-[10.5px] text-muted-foreground">Blood Group</p><p className="font-semibold">{emp?.bloodGroup || "—"}</p></div>
              <div><p className="text-[10.5px] text-muted-foreground">Joining Date</p><p className="font-mono">{formatDateDMY(emp?.dateOfJoining)}</p></div>
              <div><p className="text-[10.5px] text-muted-foreground">Personal Email</p><p className="font-semibold">{emp?.personalEmail || "—"}</p></div>
              <div><p className="text-[10.5px] text-muted-foreground">Emergency Contact</p><p className="font-semibold">{emp?.emergencyContact ? `${emp.emergencyContact} (${emp.emergencyRelation || "Contact"})` : "—"}</p></div>
              <div className="col-span-2"><p className="text-[10.5px] text-muted-foreground">Current Address</p><p>{emp?.currentAddress || "—"}</p></div>
              <div className="col-span-2">
                <p className="text-[10.5px] text-muted-foreground mb-1">Assigned Branch Scope</p>
                <div className="flex flex-wrap gap-1.5">
                  {user.branchAccess.length === 0 ? <Badge tone="emerald">Company-Wide Access</Badge> : user.branchAccess.map((b) => (
                    <Badge key={b.id} tone={b.subBranch ? "purple" : "blue"}>
                      {b.branch ? `${b.branch.branchCode} — ${b.branch.name}` : "Branch"}
                      {b.subBranch ? ` → ${b.subBranch.subBranchCode} — ${b.subBranch.name}` : ""}
                    </Badge>
                  ))}
                </div>
              </div>
            </div>
          </div>
          <div className="surface-card p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-border pb-2">
              <p className="font-extrabold text-sm inline-flex items-center gap-1.5"><Landmark size={15} className="text-primary" /> KYC Identity &amp; Bank Payout Details</p>
              <StatusBadge status={emp?.kycStatus || "NOT_STARTED"} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><p className="text-[10.5px] text-muted-foreground">PAN Number</p><p className="font-mono font-bold">{emp?.panNumber || "—"}</p></div>
              <div><p className="text-[10.5px] text-muted-foreground">Aadhaar (Masked)</p><p className="font-mono font-bold">{emp?.aadhaarMasked || "—"}</p></div>
              <div><p className="text-[10.5px] text-muted-foreground">Bank Name</p><p className="font-semibold">{emp?.bankName || "—"}{emp?.bankBranchName ? ` (${emp.bankBranchName})` : ""}</p></div>
              <div><p className="text-[10.5px] text-muted-foreground">IFSC Code</p><p className="font-mono font-bold">{emp?.bankIfsc || "—"}</p></div>
              <div><p className="text-[10.5px] text-muted-foreground">Account Holder</p><p className="font-semibold">{emp?.bankAccountHolderName || "—"}</p></div>
              <div><p className="text-[10.5px] text-muted-foreground">Account Number</p><p className="font-mono font-bold">{emp?.bankAccountNo || "—"}</p></div>
            </div>
            {emp?.kycRejectionReason && <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 text-rose-700 text-xs"><strong>KYC Rejection Note:</strong> {emp.kycRejectionReason}</div>}
          </div>
        </div>
      )}

      {tab === "documents" && (
        <div className="surface-card p-4 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div><h2 className="font-extrabold text-sm">My Uploaded KYC &amp; Profile Requirements</h2><p className="text-muted-foreground">Upload missing requirements or request document removal. All changes are audited &amp; reviewed by Admin/Super Admin.</p></div>
            <Button size="sm" onClick={() => setUploadOpen(true)}><Upload size={13} /> Upload Document Request</Button>
          </div>
          {(emp?.documents ?? []).length === 0 ? (
            <p className="py-8 text-center text-muted-foreground">No profile documents uploaded yet.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {(emp?.documents ?? []).map((doc) => (
                <div key={doc.id} className="p-3 rounded-xl border border-border bg-muted/20 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0"><p className="font-bold truncate">{doc.title}</p><p className="text-[10.5px] font-mono text-muted-foreground">{doc.docType}{doc.docNumberMasked ? ` • ${doc.docNumberMasked}` : ""}</p></div>
                    <StatusBadge status={doc.verificationStatus} />
                  </div>
                  <p className="text-[10.5px] text-muted-foreground font-mono">Uploaded: {formatDateDMY(doc.createdAt)}</p>
                  <div className="flex items-center justify-between pt-2 border-t border-border/70">
                    <a href={resolveUploadUrl(doc.fileUrl)} target="_blank" rel="noreferrer" className="text-primary font-bold hover:underline inline-flex items-center gap-1"><FileText size={12} /> View File <ExternalLink size={11} /></a>
                    <Button size="sm" variant="ghost" className="h-7 text-rose-600 hover:text-rose-700" onClick={() => { setDeleteTarget({ id: doc.id, title: doc.title, docType: doc.docType }); setDeleteReason(""); }}><Trash2 size={12} /> Request Delete</Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "requests" && (
        <div className="surface-card overflow-hidden">
          <div className="px-4 py-3 border-b border-border flex items-center justify-between">
            <h2 className="text-sm font-extrabold inline-flex items-center gap-1.5"><History size={15} className="text-primary" /> Complete Profile Change &amp; Document Request History</h2>
            <Badge tone="blue">{changeRequests.length} Records</Badge>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-muted border-b border-border">
                <tr><th className="p-2.5 text-left">Date</th><th className="p-2.5 text-left">Request Type</th><th className="p-2.5 text-left">Details / Document</th><th className="p-2.5 text-left">Reason</th><th className="p-2.5 text-center">Status</th><th className="p-2.5 text-left">Admin Review</th></tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {changeRequests.length === 0 ? <tr><td colSpan={6} className="p-8 text-center text-muted-foreground">No profile change requests yet.</td></tr> : changeRequests.map((r) => (
                  <tr key={r.id}>
                    <td className="p-2.5 font-mono whitespace-nowrap">{formatDateTimeDMY(r.createdAt)}</td>
                    <td className="p-2.5"><Badge tone="purple">{r.requestType.replaceAll("_", " ")}</Badge></td>
                    <td className="p-2.5">
                      {r.documentTitle && <p className="font-bold">{r.documentTitle} ({r.documentType})</p>}
                      {r.documentUrl && <a href={resolveUploadUrl(r.documentUrl)} target="_blank" rel="noreferrer" className="text-primary hover:underline inline-flex items-center gap-1 text-[11px]">View Attachment <ExternalLink size={10} /></a>}
                      {r.proposedChangesJson && <div className="flex flex-wrap gap-1 mt-1">{Object.entries(r.proposedChangesJson).map(([k, v]) => <span key={k} className="px-1.5 py-0.5 rounded bg-muted text-[10.5px] font-mono">{k}: {String(v)}</span>)}</div>}
                    </td>
                    <td className="p-2.5 text-muted-foreground">{r.reason || "—"}</td>
                    <td className="p-2.5 text-center"><StatusBadge status={r.status} /></td>
                    <td className="p-2.5">{r.reviewedBy ? <div><p className="font-semibold">{r.reviewedBy.fullName}</p><p className="text-[10.5px] text-muted-foreground">{r.reviewerRemarks || formatDateTimeDMY(r.reviewedAt)}</p></div> : <span className="text-muted-foreground">Awaiting Admin</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <AppPopup visible={editOpen} onClose={() => setEditOpen(false)} title="Request Profile / KYC Update" subtitle="Changes are logged in history and applied once approved by Admin / Super Admin." size="lg" footer={<><Button onClick={() => submitUpdateReqMut.mutate()} isLoading={submitUpdateReqMut.isPending}><ShieldCheck size={14} /> Submit Update Request</Button><Button variant="secondary" onClick={() => setEditOpen(false)}>Cancel</Button></>}>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div><Label>Full Name</Label><Input value={editForm.fullName} onChange={(e) => setEditForm((p) => ({ ...p, fullName: e.target.value }))} /></div>
          <div><Label>Phone</Label><Input value={editForm.phone} onChange={(e) => setEditForm((p) => ({ ...p, phone: e.target.value }))} /></div>
          <div><Label>Date of Birth (DOB)</Label><Input type="date" value={editForm.dateOfBirth} onChange={(e) => setEditForm((p) => ({ ...p, dateOfBirth: e.target.value }))} /></div>
          <div><Label>Blood Group</Label><Input value={editForm.bloodGroup} onChange={(e) => setEditForm((p) => ({ ...p, bloodGroup: e.target.value }))} placeholder="O+ / B+" /></div>
          <div><Label>Personal Email</Label><Input type="email" value={editForm.personalEmail} onChange={(e) => setEditForm((p) => ({ ...p, personalEmail: e.target.value }))} /></div>
          <div><Label>Emergency Contact</Label><Input value={editForm.emergencyContact} onChange={(e) => setEditForm((p) => ({ ...p, emergencyContact: e.target.value }))} /></div>
          <div><Label>PAN Number</Label><Input value={editForm.panNumber} onChange={(e) => setEditForm((p) => ({ ...p, panNumber: e.target.value.toUpperCase() }))} className="font-mono" /></div>
          <div><Label>Aadhaar (Masked Last 4)</Label><Input value={editForm.aadhaarMasked} onChange={(e) => setEditForm((p) => ({ ...p, aadhaarMasked: e.target.value }))} placeholder="Masked value" className="font-mono" /></div>
          <div><Label>Bank IFSC</Label><Input value={editForm.bankIfsc} onChange={(e) => setEditForm((p) => ({ ...p, bankIfsc: e.target.value.toUpperCase() }))} className="font-mono" /></div>
          <div><Label>Bank Name</Label><Input value={editForm.bankName} onChange={(e) => setEditForm((p) => ({ ...p, bankName: e.target.value }))} /></div>
          <div><Label>Account Holder</Label><Input value={editForm.bankAccountHolderName} onChange={(e) => setEditForm((p) => ({ ...p, bankAccountHolderName: e.target.value }))} /></div>
          <div><Label>Account Number</Label><Input value={editForm.bankAccountNo} onChange={(e) => setEditForm((p) => ({ ...p, bankAccountNo: e.target.value }))} className="font-mono" /></div>
          <div className="sm:col-span-3"><Label>Current Address</Label><Input value={editForm.currentAddress} onChange={(e) => setEditForm((p) => ({ ...p, currentAddress: e.target.value }))} /></div>
          <div className="sm:col-span-3"><Label required>Reason for Update</Label><Textarea value={editReason} onChange={(e) => setEditReason(e.target.value)} placeholder="e.g. Updated new bank account / corrected DOB / new residential address" /></div>
        </div>
      </AppPopup>

      <AppPopup visible={uploadOpen} onClose={() => setUploadOpen(false)} title="Upload KYC / Profile Requirement Document" subtitle="Your uploaded document will be reviewed and added to your verified profile." size="md" footer={<><Button onClick={() => submitUploadReqMut.mutate()} isLoading={submitUploadReqMut.isPending} disabled={!docFile}><Upload size={14} /> Submit Document</Button><Button variant="secondary" onClick={() => setUploadOpen(false)}>Cancel</Button></>}>
        <div className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div><Label required>Document Type</Label><select value={docType} onChange={(e) => { setDocType(e.target.value); setDocTitle(e.target.value.replaceAll("_", " ")); }} className="inputField">{DOC_TYPES.map((dt) => <option key={dt} value={dt}>{dt.replaceAll("_", " ")}</option>)}</select></div>
            <div><Label required>Document Title</Label><Input value={docTitle} onChange={(e) => setDocTitle(e.target.value)} /></div>
          </div>
          <div><Label>Document Number (Optional / Masked)</Label><Input value={docNumber} onChange={(e) => setDocNumber(e.target.value)} placeholder="Optional masked reference" /></div>
          <div><Label required>Attach File (PDF / JPG / PNG)</Label><input type="file" accept=".pdf,image/*" onChange={(e) => setDocFile(e.target.files?.[0] ?? null)} className="text-xs w-full" /></div>
          <div><Label>Notes / Reason</Label><Textarea value={docReason} onChange={(e) => setDocReason(e.target.value)} placeholder="Optional note for HR / Admin..." /></div>
        </div>
      </AppPopup>

      <AppPopup visible={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} title={`Request Document Deletion — ${deleteTarget?.title || ""}`} subtitle="Document removal requires Admin approval and is recorded in your profile audit history." size="sm" footer={<><Button variant="danger" onClick={() => submitDeleteReqMut.mutate()} isLoading={submitDeleteReqMut.isPending} disabled={deleteReason.trim().length < 3}><Trash2 size={14} /> Submit Delete Request</Button><Button variant="secondary" onClick={() => setDeleteTarget(null)}>Cancel</Button></>}>
        <div className="space-y-2 text-xs"><Label required>Reason for Deletion</Label><Textarea value={deleteReason} onChange={(e) => setDeleteReason(e.target.value)} placeholder="e.g. Uploaded wrong scan / expired document" /></div>
      </AppPopup>
      <AppPopup
        visible={avatarOpen}
        onClose={() => { setAvatarOpen(false); setAvatarFile(null); }}
        title="Set Profile Picture or Icon"
        subtitle="Upload your photo or pick a custom icon & color — updates across Topbar, Sidebar, Leads & Tasks immediately."
        size="md"
        footer={
          <>
            <Button onClick={() => saveAvatarMut.mutate({})} isLoading={saveAvatarMut.isPending} disabled={avatarMode === "photo" && !avatarFile}>
              <Sparkles size={13} /> Save Avatar
            </Button>
            {user.avatarUrl && (
              <Button variant="secondary" onClick={() => saveAvatarMut.mutate({ clear: true })} isLoading={saveAvatarMut.isPending}>
                Reset to Initials
              </Button>
            )}
            <Button variant="secondary" onClick={() => { setAvatarOpen(false); setAvatarFile(null); }}>Cancel</Button>
          </>
        }
      >
        <div className="space-y-4 text-xs">
          <div className="flex gap-2">
            <button type="button" onClick={() => setAvatarMode("photo")} className={`flex-1 py-2 rounded-lg font-bold border inline-flex items-center justify-center gap-1.5 cursor-pointer ${avatarMode === "photo" ? "bg-primary text-white border-primary" : "bg-surface border-border text-muted-foreground"}`}>
              <Camera size={13} /> Upload Picture
            </button>
            <button type="button" onClick={() => setAvatarMode("icon")} className={`flex-1 py-2 rounded-lg font-bold border inline-flex items-center justify-center gap-1.5 cursor-pointer ${avatarMode === "icon" ? "bg-primary text-white border-primary" : "bg-surface border-border text-muted-foreground"}`}>
              <Sparkles size={13} /> Choose Preset Icon
            </button>
          </div>

          {avatarMode === "photo" ? (
            <div className="p-4 rounded-xl border border-dashed border-border bg-muted/20 space-y-3 text-center">
              <div className="flex justify-center">
                {avatarFile ? (
                  <img src={URL.createObjectURL(avatarFile)} alt="Preview" className="w-20 h-20 rounded-full object-cover border-2 border-primary shadow-sm" />
                ) : (
                  <UserAvatar name={user.fullName} avatarUrl={user.avatarUrl} size="xl" showName={false} />
                )}
              </div>
              <div>
                <Label>Select Image (JPG / PNG / WebP)</Label>
                <input type="file" accept="image/*" onChange={(e) => setAvatarFile(e.target.files?.[0] ?? null)} className="text-xs mx-auto" />
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-center py-2">
                <UserAvatar name={user.fullName} avatarUrl={`icon:${selectedIconId}:${selectedIconColor}`} size="xl" showName={false} />
              </div>
              <div>
                <Label>Pick Icon</Label>
                <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 mt-1">
                  {PRESET_AVATAR_ICONS.map((item) => {
                    const IconComp = item.icon;
                    const active = selectedIconId === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setSelectedIconId(item.id)}
                        className={`p-2.5 rounded-xl border flex flex-col items-center gap-1 cursor-pointer transition-all ${active ? "border-primary bg-primary/10 text-primary ring-2 ring-primary/30" : "border-border bg-surface text-muted-foreground hover:text-foreground"}`}
                      >
                        <IconComp size={18} />
                        <span className="text-[10px] font-semibold">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
              <div>
                <Label>Pick Accent Color</Label>
                <div className="flex flex-wrap gap-2 mt-1">
                  {PRESET_AVATAR_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setSelectedIconColor(hex)}
                      style={{ backgroundColor: hex }}
                      className={`w-7 h-7 rounded-full cursor-pointer border-2 transition-transform ${selectedIconColor === hex ? "border-foreground scale-110 ring-2 ring-primary/40" : "border-white/50"}`}
                      title={hex}
                    />
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </AppPopup>
    </div>
  );
}
