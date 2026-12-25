"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { formatDateDMY, formatDateTimeDMY } from "@/common/utility/dateFormat";
import { UserAvatar } from "@/common/components/UserAvatar";
import {
  ArrowLeft,
  Briefcase,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Edit3,
  Clock,
  DollarSign,
  FolderKanban,
  IdCard,
  Laptop,
  Mail,
  MapPin,
  Phone,
  Printer,
  ShieldCheck,
  Target,
  Ticket,
  Trash2,
  Upload,
  Wallet,
  X,
} from "lucide-react";
import { apiClient, resolveUploadUrl } from "@/common/utility/apiClient";
import { KpiCard } from "@/common/components/KpiCard";
import { DetailPageSkeleton } from "@/common/components/Skeleton";
import { ProfileNotesSection, type ProfileNoteItem } from "@/common/components/ProfileNotesSection";
import { UserKycDocumentsPanel } from "./components/UserKycDocumentsPanel";
import { Tabs } from "@/common/components/Tabs";
import { StatusBadge } from "@/common/components/StatusBadge";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { AppPopup } from "@/common/components/AppPopup";
import { Card, CardContent, CardHeader, CardTitle } from "@/common/components/ui/card";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";
import { Textarea } from "@/common/components/ui/textarea";
import { useTenantStore } from "@/store/useTenantStore";

interface UserProfileData {
  user: {
    id: string; fullName: string; email: string; phone?: string | null; avatarUrl?: string | null;
    isSuperAdmin?: boolean; isActive?: boolean;
    branchAccess?: Array<{ id: string; branch: { name: string } }>;
    teamMemberships?: Array<{ id: string; team: { name: string } }>;
    employeeProfile?: {
      employeeCode: string; employeeCategory: string; employmentType: string; workMode: string;
      employmentStatus: string; dateOfJoining?: string | null; biometricDevicePin?: string | null;
      panNumber?: string | null; aadhaarMasked?: string | null; uanNumber?: string | null; esicNumber?: string | null;
      bankName?: string | null; bankAccountNo?: string | null; bankIfsc?: string | null;
      dateOfBirth?: string | null; bloodGroup?: string | null; personalEmail?: string | null;
      emergencyContact?: string | null; emergencyRelation?: string | null;
      currentAddress?: string | null; permanentAddress?: string | null;
      branch?: { name: string; branchCode: string } | null;
      department?: { name: string } | null;
      designation?: { title: string } | null;
      shift?: { name: string; startTime: string; endTime: string } | null;
      idCards?: Array<{ id: string; cardNumber: string; versionNo: number; status: string; publicVerifyToken: string }>;
    } | null;
    partnerProfile?: { partnerCode: string; partnerType: string; defaultRateValue: number | string } | null;
  };
  earningSummary: { totalProjected: number; awaitingClientPayment: number; eligible: number; paid: number; forfeitedUnassigned: number };
  analytics?: {
    tasksDone: number; tasksTotal: number; deliverablesDone: number; deliverablesTarget: number;
    attendancePresent: number; attendanceHalf: number; attendanceAbsent: number; attendanceLeave: number;
    activeProjects: number; openTickets: number;
  };
  projectAssignments: Array<{ id: string; roleInProj: string | null; isActive: boolean; unassignedReason: string | null; project: { id: string; projectCode: string; title: string; status: string } }>;
  tasks?: Array<{ id: string; title: string; priority: string; status: string; dueDate: string | null }>;
  digitalMarketing?: {
    deliverables: Array<{ id: string; title: string; targetCount: number; completedCount: number; unitLabel: string; status: string; dueDate: string | null }>;
    logs: Array<{ id: string; quantityAdded: number; remarks: string | null; loggedAt: string }>;
  };
  sales?: {
    leads: Array<{ id: string; leadCode: string; businessName: string; status: string }>;
    fieldSessions: Array<{ id: string; shiftDate: string; totalDistanceKm: number | string; estimatedAllowance: number | string; status: string }>;
    clientVisits: Array<{ id: string; visitCode: string; visitPurpose: string; outcome: string | null; status: string }>;
  };
  referrals?: {
    referredInvoices: Array<{ id: string; invoiceNo: string; grandTotal: number | string; referralCommissionAmount: number | string | null; referralCommissionStatus: string }>;
  };
  hrm?: {
    attendance: Array<{ id: string; attendanceDate: string; firstInTime: string | null; lastOutTime: string | null; status: string }>;
    leaveRequests?: Array<{ id: string; fromDate: string; toDate: string; totalDays: number | string; status: string; leaveType: { name: string; isPaid: boolean } }>;
    payslips: Array<{ id: string; payslipNo: string; grossEarnings: number | string; totalDeductions: number | string; netPayable: number | string; paymentStatus: string; publicVerifyToken: string }>;
    documents: Array<{ id: string; docType: string; title: string; docNumberMasked?: string | null; fileUrl: string; verificationStatus: string; expiryDate?: string | null; rejectionReason?: string | null }>;
    assets: Array<{ id: string; allocatedAt: string; returnedAt: string | null; asset: { assetCode: string; name: string; category: string } }>;
    reimbursements: Array<{ id: string; claimNo: string; title: string; amount: number | string; status: string }>;
  };
  tickets?: Array<{ id: string; ticketNo: string; subject: string; priority: string; status: string; client: { companyName: string } }>;
  earnings: Array<{ id: string; sourceType: string; roleLabel: string; earnedAmount: number; status: string }>;
  notes?: ProfileNoteItem[];
}

function MiniDonut({ segments, centerVal, centerLbl }: { segments: Array<{ value: number; color: string; label: string }>; centerVal: string; centerLbl: string }) {
  const total = Math.max(1, segments.reduce((s, x) => s + x.value, 0));
  const r = 40;
  const circ = 2 * Math.PI * r;
  let offset = 0;

  return (
    <div className="flex items-center gap-4">
      <div className="relative w-24 h-24 shrink-0">
        <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
          <circle cx="50" cy="50" r={r} fill="none" stroke="rgba(148,163,184,0.2)" strokeWidth="12" />
          {segments.map((seg, i) => {
            const len = (seg.value / total) * circ;
            const el = len > 0 ? <circle key={i} cx="50" cy="50" r={r} fill="none" stroke={seg.color} strokeWidth="12" strokeDasharray={`${len} ${circ}`} strokeDashoffset={-offset} /> : null;
            offset += len;
            return el;
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-sm font-black font-mono text-foreground">{centerVal}</span>
          <span className="text-[9px] font-bold uppercase text-muted-foreground">{centerLbl}</span>
        </div>
      </div>
      <div className="space-y-1 text-xs flex-1">
        {segments.map((seg) => (
          <div key={seg.label} className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-muted-foreground"><span style={{ backgroundColor: seg.color }} className="w-2.5 h-2.5 rounded-full shrink-0" /> {seg.label}</span>
            <strong className="font-mono text-foreground">{seg.value.toLocaleString("en-IN")}</strong>
          </div>
        ))}
      </div>
    </div>
  );
}

const KYC_DOC_TYPES = [
  { value: "PAN", label: "PAN Card" },
  { value: "AADHAAR", label: "Aadhaar Card" },
  { value: "CANCELLED_CHEQUE", label: "Bank Passbook / Cancelled Cheque" },
  { value: "PASSPORT_PHOTO", label: "Passport Size Photo" },
  { value: "ADDRESS_PROOF", label: "Address Proof" },
  { value: "PASSPORT", label: "Passport" },
  { value: "VOTER_ID", label: "Voter ID" },
  { value: "DRIVING_LICENSE", label: "Driving License" },
  { value: "GRADUATION_DEGREE", label: "Graduation Degree" },
  { value: "POST_GRADUATION", label: "Post-Graduation Degree" },
  { value: "EXPERIENCE_LETTER", label: "Experience Letter" },
  { value: "RELIEVING_LETTER", label: "Relieving Letter" },
  { value: "SIGNED_OFFER_LETTER", label: "Signed Offer Letter" },
  { value: "SIGNED_NDA", label: "Signed NDA" },
  { value: "OTHER", label: "Other KYC Document" },
];

export function UserProfile360({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const { user: currentUser, activeRole } = useTenantStore();
  const isAdmin = Boolean(currentUser?.isSuperAdmin) || ["super-admin", "admin", "hr-manager"].includes(activeRole?.slug || "");
  const canEditKyc = isAdmin || currentUser?.id === userId;

  const [tab, setTab] = useState("overview");
  const [kycUploadOpen, setKycUploadOpen] = useState(false);
  const [kycDocType, setKycDocType] = useState("PAN");
  const [kycDocTitle, setKycDocTitle] = useState("PAN Card");
  const [kycDocNumber, setKycDocNumber] = useState("");
  const [kycDocExpiry, setKycDocExpiry] = useState("");
  const [kycFile, setKycFile] = useState<File | null>(null);

  const [kycDetailsOpen, setKycDetailsOpen] = useState(false);
  const [kycForm, setKycForm] = useState({
    panNumber: "", aadhaarMasked: "", uanNumber: "", esicNumber: "",
    bankName: "", bankAccountNo: "", bankIfsc: "",
    dateOfBirth: "", bloodGroup: "", personalEmail: "",
    emergencyContact: "", emergencyRelation: "",
    currentAddress: "", permanentAddress: "",
  });

  const { data: profileReqRes } = useQuery({
    queryKey: ["user-profile-requests", userId],
    queryFn: async () => (await apiClient.get<Array<{ id: string; requestType: string; documentTitle?: string | null; documentUrl?: string | null; proposedChangesJson?: Record<string, unknown> | null; reason?: string | null; status: string; reviewerRemarks?: string | null; reviewedBy?: { fullName: string } | null; createdAt: string }>>("/api/profiles/requests", { userId, all: "true" })).data,
  });
  const profileRequests = profileReqRes ?? [];
  const updateProfileStatusMut = useMutation({
    mutationFn: async (profileStatus: string) => apiClient.patch(`/api/profiles/users/${userId}/status`, { profileStatus }),
    onSuccess: (res) => { qc.invalidateQueries({ queryKey: ["user-360", userId] }); qc.invalidateQueries({ queryKey: ["user-profile-requests", userId] }); qc.invalidateQueries({ queryKey: ["profiles-users-directory"] }); toast.success(res.message || "Profile status updated"); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed to update status"),
  });
  const reviewProfileReqMut = useMutation({
    mutationFn: async ({ requestId, decision, reviewerRemarks }: { requestId: string; decision: "APPROVED" | "REJECTED"; reviewerRemarks?: string }) => apiClient.post(`/api/profiles/requests/${requestId}/review`, { decision, reviewerRemarks }),
    onSuccess: (res) => { qc.invalidateQueries({ queryKey: ["user-360", userId] }); qc.invalidateQueries({ queryKey: ["user-profile-requests", userId] }); toast.success(res.message || "Profile request reviewed"); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Review failed"),
  });

  const { data, isLoading, error } = useQuery({
    queryKey: ["user-360", userId],
    queryFn: async () => (await apiClient.get<UserProfileData>(`/api/profiles/users/${userId}`)).data,
  });

  const uploadKycMut = useMutation({
    mutationFn: async () => {
      if (!kycFile) throw new Error("Choose a PDF or image file");
      const fd = new FormData();
      fd.append("file", kycFile);
      fd.append("docType", kycDocType);
      fd.append("title", kycDocTitle.trim() || kycDocType);
      if (kycDocNumber.trim()) fd.append("docNumberMasked", kycDocNumber.trim());
      if (kycDocExpiry) fd.append("expiryDate", kycDocExpiry);
      return apiClient.post(`/api/profiles/users/${userId}/kyc-documents`, fd);
    },
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["user-360", userId] });
      qc.invalidateQueries({ queryKey: ["lc-docs"] });
      toast.success(res.message || "KYC document uploaded");
      setKycUploadOpen(false);
      setKycFile(null);
      setKycDocNumber("");
      setKycDocExpiry("");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Upload failed"),
  });

  const saveKycDetailsMut = useMutation({
    mutationFn: async () => apiClient.patch(`/api/profiles/users/${userId}/kyc-details`, {
      panNumber: kycForm.panNumber || null,
      aadhaarMasked: kycForm.aadhaarMasked || null,
      uanNumber: kycForm.uanNumber || null,
      esicNumber: kycForm.esicNumber || null,
      bankName: kycForm.bankName || null,
      bankAccountNo: kycForm.bankAccountNo || null,
      bankIfsc: kycForm.bankIfsc || null,
      dateOfBirth: kycForm.dateOfBirth || null,
      bloodGroup: kycForm.bloodGroup || null,
      personalEmail: kycForm.personalEmail || null,
      emergencyContact: kycForm.emergencyContact || null,
      emergencyRelation: kycForm.emergencyRelation || null,
      currentAddress: kycForm.currentAddress || null,
      permanentAddress: kycForm.permanentAddress || null,
    }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["user-360", userId] });
      toast.success("KYC personal & banking details saved");
      setKycDetailsOpen(false);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Save failed"),
  });

  const verifyDocMut = useMutation({
    mutationFn: async ({ docId, status }: { docId: string; status: "VERIFIED" | "REJECTED" }) =>
      apiClient.patch(`/api/hrm-lifecycle/documents/${docId}/verify`, { verificationStatus: status }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["user-360", userId] });
      toast.success("KYC verification status updated");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Action failed"),
  });

  const deleteDocMut = useMutation({
    mutationFn: async (docId: string) => apiClient.delete(`/api/profiles/users/${userId}/kyc-documents/${docId}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["user-360", userId] });
      toast.success("KYC document removed");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Delete failed"),
  });

  if (isLoading) return <DetailPageSkeleton />;
  if (error || !data) return <p className="text-xs text-danger p-6">{error instanceof Error ? error.message : "User profile not found"}</p>;

  const emp = data.user.employeeProfile;
  const an = data.analytics;
  const tasksPct = an && an.tasksTotal > 0 ? Math.round((an.tasksDone / an.tasksTotal) * 100) : 0;
  const delPct = an && an.deliverablesTarget > 0 ? Math.round((an.deliverablesDone / an.deliverablesTarget) * 100) : 0;
  const totalAttDays = (an?.attendancePresent ?? 0) + (an?.attendanceHalf ?? 0) + (an?.attendanceLeave ?? 0) + (an?.attendanceAbsent ?? 0);
  const attPct = totalAttDays > 0 ? Math.round((((an?.attendancePresent ?? 0) + (an?.attendanceHalf ?? 0) * 0.5) / totalAttDays) * 100) : 100;

  return (
    <div className="space-y-5">
      {/* Executive Hero Header */}
      <div className="rounded-sm bg-gradient-to-r from-[#0A1128] via-[#172a5e] to-[#1d4ed8] text-white p-5 shadow-lg border border-blue-900/50 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-4 min-w-0">
            <UserAvatar name={data.user.fullName} avatarUrl={data.user.avatarUrl} size="xl" rounded="xl" showName={false} />
            <div className="min-w-0 space-y-1">
              <Link href="/users" className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-200 hover:text-white">
                <ArrowLeft size={12} /> Back to Team Profiles
              </Link>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg sm:text-xl font-black tracking-tight">{data.user.fullName}</h1>
                {emp?.designation && <span className="px-2 py-0.5 rounded-sm bg-white/15 text-[11px] font-bold">{emp.designation.title}</span>}
                {emp?.employeeCode && <span className="px-2 py-0.5 rounded-sm bg-amber-400/20 border border-amber-300/40 text-amber-100 font-mono text-[11px] font-bold">{emp.employeeCode}</span>}
                {data.user.partnerProfile && <span className="px-2 py-0.5 rounded-sm bg-purple-400/25 text-purple-100 font-mono text-[11px] font-bold">Partner {data.user.partnerProfile.partnerCode}</span>}
                <StatusBadge status={emp?.employmentStatus || (data.user.isActive ? "ACTIVE" : "INACTIVE")} />
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-blue-100/90">
                <span className="inline-flex items-center gap-1"><Mail size={12} /> {data.user.email}</span>
                {data.user.phone && <span className="inline-flex items-center gap-1"><Phone size={12} /> {data.user.phone}</span>}
                {emp?.branch && <span className="inline-flex items-center gap-1"><Building2 size={12} /> {emp.branch.name} [{emp.branch.branchCode}]</span>}
                {emp?.department && <span className="inline-flex items-center gap-1"><Briefcase size={12} /> {emp.department.name}</span>}
                {emp?.dateOfJoining && <span className="inline-flex items-center gap-1"><Calendar size={12} /> Joined {formatDateDMY(emp.dateOfJoining)}</span>}
                {(emp?.dateOfBirth || (data.user as { dateOfBirth?: string | null }).dateOfBirth) && (<span className="inline-flex items-center gap-1"><Calendar size={12} /> DOB: {formatDateDMY(emp?.dateOfBirth || (data.user as { dateOfBirth?: string | null }).dateOfBirth)}</span>)}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 no-print">
            {isAdmin && (
              <select value={(data.user as { profileStatus?: string }).profileStatus || "ACTIVE"} onChange={(e) => updateProfileStatusMut.mutate(e.target.value)} disabled={updateProfileStatusMut.isPending} title="Team Profile Status" className="h-8 px-2.5 rounded-lg bg-white/15 border border-white/30 text-white text-xs font-bold cursor-pointer">
                <option value="ACTIVE" className="text-slate-900">Profile: ACTIVE</option>
                <option value="INCOMPLETE" className="text-slate-900">Profile: INCOMPLETE</option>
                <option value="PENDING_APPROVAL" className="text-slate-900">Profile: PENDING APPROVAL</option>
                <option value="UPDATE_REQUESTED" className="text-slate-900">Profile: UPDATE REQUESTED</option>
                <option value="SUSPENDED" className="text-slate-900">Profile: SUSPENDED</option>
              </select>
            )}
            {canEditKyc && (
              <Button size="sm" variant="success" onClick={() => setTab("documents")}>
                <Upload size={13} /> Complete KYC &amp; Docs
              </Button>
            )}
            <Button size="sm" variant="secondary" onClick={() => window.print()}>
              <Printer size={13} /> Print 360° Profile
            </Button>
          </div>
        </div>

        {/* Metadata Strip */}
        <div className="pt-3 border-t border-white/15 flex flex-wrap items-center gap-3 text-[11px]">
          {emp && <span className="px-2 py-0.5 rounded-sm bg-white/10 font-semibold">{emp.employeeCategory.replaceAll("_", " ")} • {emp.employmentType.replaceAll("_", " ")} • {emp.workMode}</span>}
          {emp?.shift && <span className="px-2 py-0.5 rounded-sm bg-white/10 font-mono">Shift: {emp.shift.name} ({emp.shift.startTime}–{emp.shift.endTime})</span>}
          {emp?.biometricDevicePin && <span className="px-2 py-0.5 rounded-sm bg-white/10 font-mono">Biometric PIN: {emp.biometricDevicePin}</span>}
          {(data.user.teamMemberships?.length ?? 0) > 0 && (
            <span className="px-2 py-0.5 rounded-sm bg-white/10">Teams: {data.user.teamMemberships!.map((t) => t.team.name).join(", ")}</span>
          )}
        </div>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <KpiCard icon={DollarSign} colorClass="bg-gradient-to-br from-emerald-500 to-teal-600" value={`₹${data.earningSummary.paid.toLocaleString("en-IN")}`} label="Total Paid Out" badgeText={`${data.earnings.length} Ledger Entries`} badgeTone="emerald" />
        <KpiCard icon={ShieldCheck} colorClass="bg-gradient-to-br from-blue-600 to-indigo-600" value={`₹${data.earningSummary.eligible.toLocaleString("en-IN")}`} label="Eligible Commission" badgeText="Ready for Payout" badgeTone="blue" />
        <KpiCard icon={Wallet} colorClass="bg-gradient-to-br from-amber-500 to-orange-600" value={`₹${(data.earningSummary.awaitingClientPayment + data.earningSummary.totalProjected).toLocaleString("en-IN")}`} label="Pending / Projected" badgeText={`Awaiting Pay: ₹${data.earningSummary.awaitingClientPayment.toLocaleString("en-IN")}`} badgeTone="amber" />
        <KpiCard icon={FolderKanban} colorClass="bg-gradient-to-br from-violet-500 to-purple-600" value={an?.activeProjects ?? 0} label="Active Projects" badgeText={`${an?.openTickets ?? 0} Open Tickets`} badgeTone="purple" />
      </div>

      {/* 3 Visual Analytics Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card>
          <CardHeader><CardTitle className="text-xs font-extrabold uppercase tracking-wider">Commission Mix (₹)</CardTitle></CardHeader>
          <CardContent>
            <MiniDonut
              centerVal={`₹${Math.round((data.earningSummary.paid + data.earningSummary.eligible) / 1000)}k`}
              centerLbl="Earned"
              segments={[
                { label: "Paid Out", value: data.earningSummary.paid, color: "#10b981" },
                { label: "Eligible", value: data.earningSummary.eligible, color: "#2563eb" },
                { label: "Awaiting Client", value: data.earningSummary.awaitingClientPayment, color: "#f59e0b" },
                { label: "Projected", value: data.earningSummary.totalProjected, color: "#8b5cf6" },
              ]}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-xs font-extrabold uppercase tracking-wider">Attendance Health (Last 60 Days)</CardTitle></CardHeader>
          <CardContent>
            <MiniDonut
              centerVal={`${attPct}%`}
              centerLbl="Present"
              segments={[
                { label: "Present / WFH", value: an?.attendancePresent ?? 0, color: "#10b981" },
                { label: "Half Days", value: an?.attendanceHalf ?? 0, color: "#f59e0b" },
                { label: "On Leave", value: an?.attendanceLeave ?? 0, color: "#3b82f6" },
                { label: "Absent", value: an?.attendanceAbsent ?? 0, color: "#e11d48" },
              ]}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-xs font-extrabold uppercase tracking-wider">Execution &amp; Delivery Pulse</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="space-y-1">
              <div className="flex justify-between font-semibold"><span>Assigned Tasks Done</span><span className="font-mono text-primary">{an?.tasksDone ?? 0}/{an?.tasksTotal ?? 0} ({tasksPct}%)</span></div>
              <div className="h-2 rounded-sm bar-groove-3d overflow-hidden"><div style={{ width: `${tasksPct}%` }} className="h-full bg-blue-600" /></div>
            </div>
            <div className="space-y-1">
              <div className="flex justify-between font-semibold"><span>Monthly Deliverables</span><span className="font-mono text-emerald-600">{an?.deliverablesDone ?? 0}/{an?.deliverablesTarget ?? 0} ({delPct}%)</span></div>
              <div className="h-2 rounded-sm bar-groove-3d overflow-hidden"><div style={{ width: `${delPct}%` }} className="h-full bg-emerald-500" /></div>
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-border">
              <span className="inline-flex items-center gap-1.5 text-muted-foreground"><Ticket size={13} className="text-amber-600" /> Assigned Support Tickets</span>
              <Badge tone={(an?.openTickets ?? 0) > 0 ? "amber" : "emerald"}>{an?.openTickets ?? 0} Open</Badge>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 8 Rich 360° Tabs */}
      <Tabs
        activeTab={tab}
        onChange={setTab}
        tabs={[
          { id: "overview", label: "Overview" },
          { id: "projects", label: `Projects & Tasks (${data.projectAssignments.length})` },
          { id: "deliverables", label: `Deliverables (${data.digitalMarketing?.deliverables.length ?? 0})` },
          { id: "sales", label: `Sales & Field (${data.sales?.leads.length ?? 0})` },
          { id: "earnings", label: `Earnings & Referrals (${data.earnings.length})` },
          { id: "hrm", label: `Attendance & Payslips (${data.hrm?.payslips.length ?? 0})` },
          { id: "documents", label: `Documents & KYC (${(data.hrm?.documents.length ?? 0) + (emp?.idCards?.length ?? 0)})` },
          { id: "assets", label: `Assets & Reimb. (${data.hrm?.assets.length ?? 0})` },
          { id: "notes", label: `Notes (${data.notes?.length ?? 0})` },
        ]}
      />

      {tab === "documents" && <UserKycDocumentsPanel userId={userId} />}

      {tab === "overview" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
          <Card>
            <CardHeader><CardTitle className="text-xs uppercase font-extrabold">Branch Access &amp; Teams</CardTitle></CardHeader>
            <CardContent className="space-y-2.5">
              <div className="flex flex-wrap gap-1.5">
                {data.user.isSuperAdmin ? <Badge tone="purple">Super Admin — All Company Branches</Badge> : (data.user.branchAccess?.length ?? 0) > 0 ? data.user.branchAccess!.map((b) => <Badge key={b.id} tone="blue">{b.branch.name}</Badge>) : <Badge tone="slate">Company Default Scope</Badge>}
              </div>
              {(data.tickets?.length ?? 0) > 0 && (
                <div className="pt-2 border-t border-border space-y-1.5">
                  <p className="font-bold text-muted-foreground uppercase text-[10.5px]">Recent Support Tickets Assigned</p>
                  {data.tickets!.slice(0, 5).map((t) => (
                    <div key={t.id} className="flex justify-between items-center p-2 rounded-sm bg-muted/40">
                      <span className="truncate font-semibold">{t.ticketNo} — {t.subject} ({t.client.companyName})</span>
                      <StatusBadge status={t.status} />
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-xs uppercase font-extrabold">Recent Deliverable Logs &amp; Activity</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {!(data.digitalMarketing?.logs.length) ? (
                <p className="text-muted-foreground">No recent deliverable progress logs.</p>
              ) : (
                data.digitalMarketing.logs.slice(0, 6).map((lg) => (
                  <div key={lg.id} className="p-2 rounded-sm border border-border flex justify-between items-center">
                    <span><strong className="text-emerald-600">+{lg.quantityAdded}</strong> {lg.remarks || "Progress logged"}</span>
                    <span className="font-mono text-[10.5px] text-muted-foreground">{new Date(lg.loggedAt).toLocaleDateString()}</span>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {tab === "projects" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="space-y-2.5">
            <h3 className="text-xs font-extrabold uppercase text-muted-foreground">Project Assignments ({data.projectAssignments.length})</h3>
            {data.projectAssignments.length === 0 ? <div className="card-3d p-6 text-xs text-muted-foreground text-center">No projects assigned.</div> : data.projectAssignments.map((a) => (
              <Card key={a.id}>
                <CardHeader>
                  <Link href={`/projects/${a.project.id}`} className="font-bold text-sm text-primary hover:underline">{a.project.projectCode} — {a.project.title}</Link>
                  <StatusBadge status={a.isActive ? "ACTIVE" : "INACTIVE"} label={a.isActive ? "Assigned" : "Unassigned"} />
                </CardHeader>
                <CardContent className="text-xs text-muted-foreground">
                  Role: <strong>{a.roleInProj || "Member"}</strong> • Project Status: {a.project.status}
                  {a.unassignedReason ? ` • Unassigned: ${a.unassignedReason}` : ""}
                </CardContent>
              </Card>
            ))}
          </div>
          <div className="space-y-2.5">
            <h3 className="text-xs font-extrabold uppercase text-muted-foreground">Assigned Tasks ({data.tasks?.length ?? 0})</h3>
            {!(data.tasks?.length) ? <div className="card-3d p-6 text-xs text-muted-foreground text-center">No tasks assigned.</div> : (
              <div className="card-3d divide-y divide-border/70 text-xs">
                {data.tasks.map((t) => (
                  <div key={t.id} className="p-3 flex items-center justify-between gap-2">
                    <div><p className="font-bold">{t.title}</p><p className="text-[10.5px] text-muted-foreground font-mono">Due: {t.dueDate ? String(t.dueDate).slice(0, 10) : "—"} • {t.priority}</p></div>
                    <StatusBadge status={t.status} />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === "deliverables" && (
        <div className="card-3d overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted border-b border-border"><tr><th className="p-2.5 text-left">Deliverable</th><th className="p-2.5 text-center">Progress</th><th className="p-2.5 text-left">Due Date</th><th className="p-2.5 text-center">Status</th></tr></thead>
            <tbody className="divide-y divide-border/70">
              {!(data.digitalMarketing?.deliverables.length) ? <tr><td colSpan={4} className="p-6 text-center text-muted-foreground">No subscription deliverables assigned.</td></tr> : data.digitalMarketing.deliverables.map((d) => (
                <tr key={d.id}>
                  <td className="p-2.5 font-bold">{d.title}</td>
                  <td className="p-2.5 text-center font-mono font-bold text-primary">{d.completedCount} / {d.targetCount} {d.unitLabel}</td>
                  <td className="p-2.5 font-mono">{d.dueDate ? String(d.dueDate).slice(0, 10) : "—"}</td>
                  <td className="p-2.5 text-center"><StatusBadge status={d.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "sales" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
          <div className="card-3d overflow-hidden">
            <div className="px-4 py-2.5 border-b border-border font-extrabold flex items-center gap-1.5"><Target size={14} className="text-primary" /> Owned / Assigned Leads ({data.sales?.leads.length ?? 0})</div>
            <div className="divide-y divide-border/70 max-h-80 overflow-y-auto">
              {!(data.sales?.leads.length) ? <p className="p-6 text-center text-muted-foreground">No leads linked.</p> : data.sales.leads.map((l) => (
                <div key={l.id} className="p-3 flex justify-between items-center"><span><strong className="font-mono text-primary">{l.leadCode}</strong> — {l.businessName}</span><StatusBadge status={l.status} /></div>
              ))}
            </div>
          </div>
          <div className="card-3d overflow-hidden">
            <div className="px-4 py-2.5 border-b border-border font-extrabold flex items-center gap-1.5"><MapPin size={14} className="text-rose-500" /> Field Shifts ({data.sales?.fieldSessions.length ?? 0}) &amp; Visits ({data.sales?.clientVisits.length ?? 0})</div>
            <div className="divide-y divide-border/70 max-h-80 overflow-y-auto">
              {!(data.sales?.fieldSessions.length) ? <p className="p-6 text-center text-muted-foreground">No field tracking sessions.</p> : data.sales.fieldSessions.map((s) => (
                <div key={s.id} className="p-3 flex justify-between items-center"><span className="font-mono">{String(s.shiftDate).slice(0, 10)}</span><span className="font-mono font-bold">{Number(s.totalDistanceKm).toFixed(1)} km • ₹{Number(s.estimatedAllowance).toFixed(0)}</span><StatusBadge status={s.status} /></div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === "earnings" && (
        <div className="space-y-4">
          <div className="card-3d overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-muted border-b border-border"><tr><th className="p-2.5 text-left">Source</th><th className="p-2.5 text-left">Role</th><th className="p-2.5 text-right">Amount</th><th className="p-2.5 text-center">Status</th></tr></thead>
              <tbody className="divide-y divide-border/70">
                {data.earnings.length === 0 ? <tr><td colSpan={4} className="p-6 text-center text-muted-foreground">No commission earnings recorded.</td></tr> : data.earnings.map((e) => (
                  <tr key={e.id}><td className="p-2.5 font-semibold">{e.sourceType}</td><td className="p-2.5">{e.roleLabel}</td><td className="p-2.5 text-right font-mono font-bold text-emerald-700">₹{Number(e.earnedAmount).toLocaleString("en-IN")}</td><td className="p-2.5 text-center"><StatusBadge status={e.status} /></td></tr>
                ))}
              </tbody>
            </table>
          </div>
          {(data.referrals?.referredInvoices.length ?? 0) > 0 && (
            <div className="card-3d overflow-x-auto">
              <div className="px-4 py-2.5 border-b border-border text-xs font-extrabold">Referred Invoices ({data.referrals!.referredInvoices.length})</div>
              <table className="w-full text-xs">
                <thead className="bg-muted border-b border-border"><tr><th className="p-2.5 text-left">Invoice</th><th className="p-2.5 text-right">Bill Total</th><th className="p-2.5 text-right">Ref Comm</th><th className="p-2.5 text-center">Status</th></tr></thead>
                <tbody className="divide-y divide-border/70">
                  {data.referrals!.referredInvoices.map((ri) => (
                    <tr key={ri.id}><td className="p-2.5 font-mono font-bold"><Link href={`/invoices/${ri.id}`} className="text-primary hover:underline">{ri.invoiceNo}</Link></td><td className="p-2.5 text-right font-mono">₹{Number(ri.grandTotal).toLocaleString("en-IN")}</td><td className="p-2.5 text-right font-mono font-bold text-emerald-700">₹{Number(ri.referralCommissionAmount || 0).toLocaleString("en-IN")}</td><td className="p-2.5 text-center"><StatusBadge status={ri.referralCommissionStatus} /></td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === "hrm" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
          <div className="card-3d overflow-hidden">
            <div className="px-4 py-2.5 border-b border-border font-extrabold flex items-center gap-1.5"><Clock size={14} className="text-primary" /> Recent Attendance ({data.hrm?.attendance.length ?? 0})</div>
            <div className="max-h-72 overflow-y-auto divide-y divide-border/70">
              {!(data.hrm?.attendance.length) ? <p className="p-6 text-center text-muted-foreground">No attendance logs.</p> : data.hrm.attendance.slice(0, 30).map((a) => (
                <div key={a.id} className="p-2.5 flex justify-between items-center font-mono">
                  <span>{String(a.attendanceDate).slice(0, 10)}</span>
                  <span className="text-muted-foreground">{a.firstInTime ? new Date(a.firstInTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—"} → {a.lastOutTime ? new Date(a.lastOutTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—"}</span>
                  <StatusBadge status={a.status} />
                </div>
              ))}
            </div>
          </div>

          <div className="card-3d overflow-hidden">
            <div className="px-4 py-2.5 border-b border-border font-extrabold flex items-center gap-1.5"><CheckCircle2 size={14} className="text-emerald-600" /> Payslips ({data.hrm?.payslips.length ?? 0}) &amp; Leaves ({data.hrm?.leaveRequests?.length ?? 0})</div>
            <div className="max-h-72 overflow-y-auto divide-y divide-border/70">
              {!(data.hrm?.payslips.length) ? <p className="p-6 text-center text-muted-foreground">No payslips issued yet.</p> : data.hrm.payslips.map((ps) => (
                <div key={ps.id} className="p-2.5 flex justify-between items-center">
                  <span className="font-mono font-bold">{ps.payslipNo}</span>
                  <span className="font-mono font-extrabold text-emerald-700">₹{Number(ps.netPayable).toLocaleString("en-IN")}</span>
                  <StatusBadge status={ps.paymentStatus} />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === "assets" && (
        <div className="space-y-4 text-xs">
          {/* Personal, Tax & Banking KYC Details Card */}
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                <CardTitle className="text-xs uppercase font-extrabold inline-flex items-center gap-1.5">
                  <ShieldCheck size={15} className="text-emerald-600" /> Personal, Tax &amp; Bank KYC Details
                </CardTitle>
                {canEditKyc && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setKycForm({
                        panNumber: emp?.panNumber || "",
                        aadhaarMasked: emp?.aadhaarMasked || "",
                        uanNumber: emp?.uanNumber || "",
                        esicNumber: emp?.esicNumber || "",
                        bankName: emp?.bankName || "",
                        bankAccountNo: emp?.bankAccountNo || "",
                        bankIfsc: emp?.bankIfsc || "",
                        dateOfBirth: emp?.dateOfBirth ? String(emp.dateOfBirth).slice(0, 10) : "",
                        bloodGroup: emp?.bloodGroup || "",
                        personalEmail: emp?.personalEmail || "",
                        emergencyContact: emp?.emergencyContact || "",
                        emergencyRelation: emp?.emergencyRelation || "",
                        currentAddress: emp?.currentAddress || "",
                        permanentAddress: emp?.permanentAddress || "",
                      });
                      setKycDetailsOpen(true);
                    }}
                  >
                    <Edit3 size={12} /> Edit KYC Details
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              <div className="p-2.5 rounded-sm bg-muted/40 border border-border"><p className="text-[10px] uppercase font-bold text-muted-foreground">PAN Number</p><p className="font-mono font-bold mt-0.5">{emp?.panNumber || "—"}</p></div>
              <div className="p-2.5 rounded-sm bg-muted/40 border border-border"><p className="text-[10px] uppercase font-bold text-muted-foreground">Aadhaar (Masked)</p><p className="font-mono font-bold mt-0.5">{emp?.aadhaarMasked || "—"}</p></div>
              <div className="p-2.5 rounded-sm bg-muted/40 border border-border"><p className="text-[10px] uppercase font-bold text-muted-foreground">Bank Name</p><p className="font-semibold mt-0.5">{emp?.bankName || "—"}</p></div>
              <div className="p-2.5 rounded-sm bg-muted/40 border border-border"><p className="text-[10px] uppercase font-bold text-muted-foreground">Bank A/C &amp; IFSC</p><p className="font-mono font-bold mt-0.5">{emp?.bankAccountNo || "—"}{emp?.bankIfsc ? ` • ${emp.bankIfsc}` : ""}</p></div>
              <div className="p-2.5 rounded-sm bg-muted/40 border border-border"><p className="text-[10px] uppercase font-bold text-muted-foreground">DOB / Blood Group</p><p className="font-semibold mt-0.5">{emp?.dateOfBirth ? String(emp.dateOfBirth).slice(0, 10) : "—"}{emp?.bloodGroup ? ` • ${emp.bloodGroup}` : ""}</p></div>
              <div className="p-2.5 rounded-sm bg-muted/40 border border-border"><p className="text-[10px] uppercase font-bold text-muted-foreground">UAN / ESIC</p><p className="font-mono mt-0.5">{emp?.uanNumber || "—"} / {emp?.esicNumber || "—"}</p></div>
              <div className="p-2.5 rounded-sm bg-muted/40 border border-border"><p className="text-[10px] uppercase font-bold text-muted-foreground">Emergency Contact</p><p className="font-semibold mt-0.5">{emp?.emergencyContact || "—"}{emp?.emergencyRelation ? ` (${emp.emergencyRelation})` : ""}</p></div>
              <div className="p-2.5 rounded-sm bg-muted/40 border border-border sm:col-span-3"><p className="text-[10px] uppercase font-bold text-muted-foreground">Current / Permanent Address</p><p className="mt-0.5">{emp?.currentAddress || emp?.permanentAddress || "—"}</p></div>
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <Card className="lg:col-span-2">
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                  <CardTitle className="text-xs uppercase font-extrabold">Uploaded KYC Documents ({data.hrm?.documents.length ?? 0})</CardTitle>
                  {canEditKyc && (
                    <Button size="sm" onClick={() => setKycUploadOpen(true)}>
                      <Upload size={12} /> Upload KYC Document
                    </Button>
                  )}
                </div>
              </CardHeader>
              <CardContent className="space-y-2">
                {!(data.hrm?.documents.length) ? (
                  <p className="text-muted-foreground py-4 text-center">No KYC documents uploaded yet — click &quot;Upload KYC Document&quot; to attach PAN, Aadhaar, Bank Passbook, or Photo.</p>
                ) : (
                  data.hrm.documents.map((d) => (
                    <div key={d.id} className="p-2.5 rounded-sm border border-border flex flex-wrap justify-between items-center gap-2">
                      <div className="min-w-0">
                        <a href={resolveUploadUrl(d.fileUrl)} target="_blank" rel="noreferrer" className="font-bold text-primary hover:underline">
                          {d.docType.replaceAll("_", " ")} — {d.title}
                        </a>
                        <p className="text-[10.5px] text-muted-foreground font-mono">
                          {d.docNumberMasked ? `No: ${d.docNumberMasked}` : "Uploaded file"}
                          {d.expiryDate ? ` • Exp: ${String(d.expiryDate).slice(0, 10)}` : ""}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <StatusBadge status={d.verificationStatus} />
                        {isAdmin && d.verificationStatus === "PENDING" && (
                          <>
                            <Button size="sm" variant="success" className="h-7 px-2" onClick={() => verifyDocMut.mutate({ docId: d.id, status: "VERIFIED" })} title="Verify KYC"><Check size={12} /></Button>
                            <Button size="sm" variant="danger" className="h-7 px-2" onClick={() => verifyDocMut.mutate({ docId: d.id, status: "REJECTED" })} title="Reject KYC"><X size={12} /></Button>
                          </>
                        )}
                        {canEditKyc && (isAdmin || d.verificationStatus !== "VERIFIED") && (
                          <Button size="icon" variant="ghost" className="h-7 w-7 text-danger" title="Remove document" onClick={() => deleteDocMut.mutate(d.id)}>
                            <Trash2 size={12} />
                          </Button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <div className="space-y-4">
              <Card>
                <CardHeader><CardTitle className="text-xs uppercase font-extrabold inline-flex items-center gap-1.5"><Laptop size={14} className="text-primary" /> Allocated Assets ({data.hrm?.assets.length ?? 0})</CardTitle></CardHeader>
                <CardContent className="space-y-2">
                  {!(data.hrm?.assets.length) ? <p className="text-muted-foreground">None allocated</p> : data.hrm.assets.map((al) => (
                    <div key={al.id} className="p-2 rounded-sm border border-border flex justify-between"><span><strong>{al.asset.name}</strong> ({al.asset.assetCode})</span><Badge tone={al.returnedAt ? "slate" : "emerald"}>{al.returnedAt ? "Returned" : "Active"}</Badge></div>
                  ))}
                </CardContent>
              </Card>

              <Card>
                <CardHeader><CardTitle className="text-xs uppercase font-extrabold inline-flex items-center gap-1.5"><IdCard size={14} className="text-indigo-600" /> Employee ID Cards ({emp?.idCards?.length ?? 0})</CardTitle></CardHeader>
                <CardContent className="space-y-2">
                  {!(emp?.idCards?.length) ? <p className="text-muted-foreground">No ID card issued</p> : emp.idCards.map((c) => (
                    <div key={c.id} className="p-2 rounded-sm border border-border flex justify-between items-center">
                      <span className="font-mono font-bold">{c.cardNumber} (v{c.versionNo})</span>
                      <StatusBadge status={c.status} />
                    </div>
                  ))}
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      )}

      {profileRequests.length > 0 && (
        <div className="surface-card p-4 space-y-3 text-xs">
          <div className="flex items-center justify-between"><h3 className="text-sm font-extrabold">Team Profile Change &amp; Document Requests History ({profileRequests.length})</h3><Badge tone={profileRequests.some((r) => r.status === "PENDING") ? "amber" : "emerald"}>{profileRequests.filter((r) => r.status === "PENDING").length} Pending</Badge></div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-muted border-b border-border"><tr><th className="p-2 text-left">Date</th><th className="p-2 text-left">Type</th><th className="p-2 text-left">Changes / Document</th><th className="p-2 text-left">Reason</th><th className="p-2 text-center">Status</th><th className="p-2 text-right">Action</th></tr></thead>
              <tbody className="divide-y divide-border/70">
                {profileRequests.map((pr) => (
                  <tr key={pr.id}>
                    <td className="p-2 font-mono whitespace-nowrap">{formatDateTimeDMY(pr.createdAt)}</td>
                    <td className="p-2"><Badge tone="purple">{pr.requestType.replaceAll("_", " ")}</Badge></td>
                    <td className="p-2">{pr.documentTitle && <p className="font-bold">{pr.documentTitle}</p>}{pr.documentUrl && <a href={resolveUploadUrl(pr.documentUrl)} target="_blank" rel="noreferrer" className="text-primary hover:underline">View File</a>}{pr.proposedChangesJson && <div className="flex flex-wrap gap-1 mt-0.5">{Object.entries(pr.proposedChangesJson).map(([k, v]) => <span key={k} className="px-1.5 py-0.5 rounded bg-muted font-mono text-[10px]">{k}: {String(v)}</span>)}</div>}</td>
                    <td className="p-2 text-muted-foreground">{pr.reason || "—"}</td>
                    <td className="p-2 text-center"><StatusBadge status={pr.status} /></td>
                    <td className="p-2 text-right">{pr.status === "PENDING" && isAdmin ? <div className="inline-flex gap-1"><Button size="sm" variant="success" onClick={() => reviewProfileReqMut.mutate({ requestId: pr.id, decision: "APPROVED" })} isLoading={reviewProfileReqMut.isPending}>Approve</Button><Button size="sm" variant="danger" onClick={() => reviewProfileReqMut.mutate({ requestId: pr.id, decision: "REJECTED", reviewerRemarks: "Rejected by Admin" })} isLoading={reviewProfileReqMut.isPending}>Reject</Button></div> : <span className="text-[11px] text-muted-foreground">{pr.reviewedBy?.fullName || pr.reviewerRemarks || "—"}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "notes" && (
        <ProfileNotesSection targetType="USER" targetId={userId} queryKeyToInvalidate={["user-360", userId]} notes={data.notes ?? []} />
      )}

      {/* Upload KYC Document Modal (SuperAdmin & Self-Service User!) */}
      <AppPopup
        visible={kycUploadOpen}
        onClose={() => setKycUploadOpen(false)}
        title={`Upload KYC Document — ${data.user.fullName}`}
        subtitle="Attach PAN, Aadhaar, Cancelled Cheque, Photo, or Education/Experience proofs (PDF or Image)."
        size="md"
        footer={
          <>
            <Button size="sm" onClick={() => uploadKycMut.mutate()} isLoading={uploadKycMut.isPending} disabled={!kycFile || !kycDocTitle.trim()}>
              <Upload size={13} /> Upload Document
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setKycUploadOpen(false)}>Cancel</Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label required>Document Type</Label>
              <select
                value={kycDocType}
                onChange={(e) => {
                  setKycDocType(e.target.value);
                  const found = KYC_DOC_TYPES.find((x) => x.value === e.target.value);
                  if (found) setKycDocTitle(found.label);
                }}
                className="inputField"
              >
                {KYC_DOC_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </div>
            <div><Label required>Document Title</Label><Input value={kycDocTitle} onChange={(e) => setKycDocTitle(e.target.value)} /></div>
            <div><Label>Document No. (Optional / Masked)</Label><Input value={kycDocNumber} onChange={(e) => setKycDocNumber(e.target.value)} placeholder="e.g. XXXX-XXXX-1234" className="font-mono" /></div>
            <div><Label>Expiry Date (If Applicable)</Label><Input type="date" value={kycDocExpiry} onChange={(e) => setKycDocExpiry(e.target.value)} /></div>
          </div>
          <div>
            <Label required>Attach PDF / Image File</Label>
            <label className="flex items-center justify-center gap-2 h-11 border border-dashed border-border rounded-sm bg-muted/40 cursor-pointer text-xs font-semibold hover:border-primary/60">
              <Upload size={14} className="text-primary" /> {kycFile ? kycFile.name : "Choose PDF, JPG or PNG file..."}
              <input type="file" accept=".pdf,image/*" className="hidden" onChange={(e) => setKycFile(e.target.files?.[0] || null)} />
            </label>
          </div>
        </div>
      </AppPopup>

      {/* Edit Personal, Tax & Banking KYC Details Modal */}
      <AppPopup
        visible={kycDetailsOpen}
        onClose={() => setKycDetailsOpen(false)}
        title={`Edit KYC & Banking Details — ${data.user.fullName}`}
        size="lg"
        footer={
          <>
            <Button size="sm" onClick={() => saveKycDetailsMut.mutate()} isLoading={saveKycDetailsMut.isPending}>Save KYC Details</Button>
            <Button size="sm" variant="secondary" onClick={() => setKycDetailsOpen(false)}>Cancel</Button>
          </>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div><Label>PAN Number</Label><Input value={kycForm.panNumber} onChange={(e) => setKycForm({ ...kycForm, panNumber: e.target.value.toUpperCase() })} placeholder="ABCDE1234F" className="font-mono uppercase" /></div>
          <div><Label>Aadhaar (Masked / Last 4)</Label><Input value={kycForm.aadhaarMasked} onChange={(e) => setKycForm({ ...kycForm, aadhaarMasked: e.target.value })} placeholder="XXXX-XXXX-4321" className="font-mono" /></div>
          <div><Label>Date of Birth</Label><Input type="date" value={kycForm.dateOfBirth} onChange={(e) => setKycForm({ ...kycForm, dateOfBirth: e.target.value })} /></div>
          <div><Label>Bank Name</Label><Input value={kycForm.bankName} onChange={(e) => setKycForm({ ...kycForm, bankName: e.target.value })} placeholder="HDFC / SBI" /></div>
          <div><Label>Bank Account No.</Label><Input value={kycForm.bankAccountNo} onChange={(e) => setKycForm({ ...kycForm, bankAccountNo: e.target.value })} className="font-mono" /></div>
          <div><Label>IFSC Code</Label><Input value={kycForm.bankIfsc} onChange={(e) => setKycForm({ ...kycForm, bankIfsc: e.target.value.toUpperCase() })} className="font-mono uppercase" /></div>
          <div><Label>UAN Number</Label><Input value={kycForm.uanNumber} onChange={(e) => setKycForm({ ...kycForm, uanNumber: e.target.value })} className="font-mono" /></div>
          <div><Label>ESIC Number</Label><Input value={kycForm.esicNumber} onChange={(e) => setKycForm({ ...kycForm, esicNumber: e.target.value })} className="font-mono" /></div>
          <div><Label>Blood Group</Label><Input value={kycForm.bloodGroup} onChange={(e) => setKycForm({ ...kycForm, bloodGroup: e.target.value })} placeholder="O+ / B+" /></div>
          <div><Label>Personal Email</Label><Input type="email" value={kycForm.personalEmail} onChange={(e) => setKycForm({ ...kycForm, personalEmail: e.target.value })} /></div>
          <div><Label>Emergency Contact Phone</Label><Input value={kycForm.emergencyContact} onChange={(e) => setKycForm({ ...kycForm, emergencyContact: e.target.value })} /></div>
          <div><Label>Emergency Relation</Label><Input value={kycForm.emergencyRelation} onChange={(e) => setKycForm({ ...kycForm, emergencyRelation: e.target.value })} placeholder="Spouse / Father / Mother" /></div>
          <div className="sm:col-span-2 lg:col-span-3"><Label>Current Residential Address</Label><Textarea value={kycForm.currentAddress} onChange={(e) => setKycForm({ ...kycForm, currentAddress: e.target.value })} /></div>
          <div className="sm:col-span-2 lg:col-span-3"><Label>Permanent Address</Label><Textarea value={kycForm.permanentAddress} onChange={(e) => setKycForm({ ...kycForm, permanentAddress: e.target.value })} /></div>
        </div>
      </AppPopup>
    </div>
  );
}
