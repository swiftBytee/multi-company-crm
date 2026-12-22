"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Award,
  Camera,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  FileCheck2,
  FileText,
  IdCard,
  Loader2,
  Lock,
  Mail,
  Phone,
  Receipt,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { apiClient, resolveUploadUrl } from "@/common/utility/apiClient";
import { AppPopup } from "@/common/components/AppPopup";
import { SectionHeading } from "@/common/components/SectionHeading";
import { StatusBadge } from "@/common/components/StatusBadge";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/common/components/ui/card";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";
import { Textarea } from "@/common/components/ui/textarea";
import { useTenantStore } from "@/store/useTenantStore";

interface KycStatusResponse {
  userId: string;
  fullName: string;
  email: string;
  phone: string | null;
  emailVerifiedAt: string | null;
  phoneVerifiedAt: string | null;
  kycStatus: "NOT_STARTED" | "IN_PROGRESS" | "SUBMITTED" | "VERIFIED" | "REJECTED";
  kycSubmittedAt: string | null;
  kycVerifiedAt: string | null;
  kycVerifiedBy: { id: string; fullName: string } | null;
  kycRejectionReason: string | null;
  kycSelfieUrl: string | null;
  kycConsentAcceptedAt: string | null;
  kycConsentVersion: string | null;
  bankVerified: boolean;
  bankVerifiedAt: string | null;
  bgvStatus: string;
  bgvNotes: string | null;
  kycPayoutPolicy: "SOFT_WARNING" | "HARD_BLOCK";
  smsProviderMode: string;
  smsConfigured: boolean;
  profile: {
    employeeCode: string;
    panNumber: string | null;
    aadhaarMasked: string | null;
    uanNumber: string | null;
    esicNumber: string | null;
    bankName: string | null;
    bankBranchName: string | null;
    bankAccountHolderName: string | null;
    bankAccountNo: string | null;
    bankIfsc: string | null;
    dateOfBirth: string | null;
    gender: string | null;
    bloodGroup: string | null;
    maritalStatus: string | null;
    fatherOrSpouseName: string | null;
    personalEmail: string | null;
    emergencyContact: string | null;
    emergencyRelation: string | null;
    currentAddress: string | null;
    permanentAddress: string | null;
    nomineeName: string | null;
    nomineeRelation: string | null;
    nomineePhone: string | null;
    highestQualification: string | null;
    previousEmployerName: string | null;
    previousHrContact: string | null;
  } | null;
  documents: Array<{
    id: string;
    docType: string;
    title: string;
    docNumberMasked: string | null;
    fileUrl: string;
    verificationStatus: string;
    rejectionReason: string | null;
    issueDate: string | null;
    expiryDate: string | null;
    verifiedAt: string | null;
    verifiedBy?: { fullName: string } | null;
    createdAt: string;
  }>;
  checklist: {
    score: number;
    completedCount: number;
    totalCount: number;
    items: Array<{ key: string; label: string; done: boolean; verified?: boolean; weight: number; required: boolean }>;
  };
}

interface DocumentsVaultResponse {
  totalDocumentsCount: number;
  kycDocuments: KycStatusResponse["documents"];
  idCards: Array<{ id: string; cardNumber: string; versionNo: number; designationLabel: string; status: string; issuedDate: string; validUntil: string | null; publicVerifyToken: string }>;
  officialLetters: Array<{ id: string; letterNo: string; letterType: string; subject: string; bodyHtml: string; issuedDate: string; status: string; acceptedAt: string | null; publicVerifyToken: string }>;
  certificates: Array<{ id: string; certificateNo: string; certificateTitle: string; recipientName: string; issuedDate: string; status: string; publicVerifyToken: string }>;
  policies: Array<{ id: string; policyCode: string; title: string; category: string; versionNo: number; attachmentUrl: string | null; requiresAcknowledgment: boolean; acknowledgedAt: string | null }>;
  payslips: Array<{ id: string; payslipNo: string; grossEarnings: number | string; totalDeductions: number | string; netPayable: number | string; paymentStatus: string; publicVerifyToken: string }>;
  taxDeclarations: Array<{ id: string; financialYear: string; taxRegime: string; status: string }>;
  fnfSettlements: Array<{ id: string; settlementNo: string; netSettlementAmount: number | string; status: string }>;
}

const DOC_TYPE_OPTIONS = [
  { value: "PAN", label: "PAN Card" },
  { value: "AADHAAR", label: "Masked Aadhaar Card (UIDAI Compliant)" },
  { value: "PASSPORT", label: "Passport (Alternative Gov ID)" },
  { value: "DRIVING_LICENSE", label: "Driving License" },
  { value: "VOTER_ID", label: "Voter ID" },
  { value: "CANCELLED_CHEQUE", label: "Cancelled Cheque" },
  { value: "PASSBOOK_FRONT", label: "Bank Passbook Front Page" },
  { value: "ADDRESS_PROOF", label: "Current Address Proof" },
  { value: "APPOINTMENT_LETTER", label: "Signed Appointment Letter" },
  { value: "SIGNED_OFFER_LETTER", label: "Signed Offer Letter" },
  { value: "SIGNED_NDA", label: "Signed NDA / Confidentiality Agreement" },
  { value: "TENTH_MARKSHEET", label: "10th Marksheet" },
  { value: "TWELFTH_MARKSHEET", label: "12th Marksheet" },
  { value: "GRADUATION_DEGREE", label: "Graduation Degree / Marksheet" },
  { value: "POST_GRADUATION", label: "Post-Graduation Degree" },
  { value: "EXPERIENCE_LETTER", label: "Previous Experience Letter" },
  { value: "RELIEVING_LETTER", label: "Previous Relieving Letter" },
  { value: "LAST_3_PAYSLIPS", label: "Last 3 Months Payslips" },
  { value: "FORM_16_12B", label: "Previous Employer Form 16 / 12B" },
  { value: "POLICE_VERIFICATION", label: "Police Verification Certificate (PCC)" },
  { value: "VEHICLE_RC", label: "Vehicle RC / Insurance (Field Sales)" },
  { value: "TRAINING_CERTIFICATE", label: "Training / Skill Certificate" },
  { value: "PASSPORT_PHOTO", label: "Passport Size Photo" },
  { value: "OTHER", label: "Other Document" },
];

export function UserKycDocumentsPanel({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const { user: currentUser, activeRole } = useTenantStore();
  const isReviewer = Boolean(currentUser?.isSuperAdmin || ["super-admin", "admin", "hr-manager"].includes(activeRole?.slug || ""));
  const isSelf = currentUser?.id === userId;
  const canEdit = isReviewer || isSelf;

  const { data: kyc, isLoading: loadingKyc } = useQuery({
    queryKey: ["user-kyc-status", userId],
    queryFn: async () => (await apiClient.get<KycStatusResponse>(`/api/kyc/users/${userId}/status`)).data,
  });

  const { data: vault } = useQuery({
    queryKey: ["user-documents-vault", userId],
    queryFn: async () => (await apiClient.get<DocumentsVaultResponse>(`/api/kyc/users/${userId}/documents-vault`)).data,
  });

  const invalidateAll = () => {
    qc.invalidateQueries({ queryKey: ["user-kyc-status", userId] });
    qc.invalidateQueries({ queryKey: ["user-documents-vault", userId] });
    qc.invalidateQueries({ queryKey: ["user-360", userId] });
    qc.invalidateQueries({ queryKey: ["kyc-review-queue"] });
  };

  // OTP state
  const [emailOtpSent, setEmailOtpSent] = useState(false);
  const [emailOtpCode, setEmailOtpCode] = useState("");
  const [phoneInput, setPhoneInput] = useState("");
  const [phoneOtpSent, setPhoneOtpSent] = useState(false);
  const [phoneOtpCode, setPhoneOtpCode] = useState("");

  useEffect(() => {
    if (kyc?.phone && !phoneInput) setPhoneInput(kyc.phone);
  }, [kyc?.phone, phoneInput]);

  // Selfie camera state
  const [selfieOpen, setSelfieOpen] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);

  const openCamera = async () => {
    setSelfieOpen(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: 480, height: 360 } });
      streamRef.current = stream;
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      }, 80);
    } catch {
      toast.error("Camera permission denied — you can upload a selfie image below instead.");
    }
  };

  // KYC Details Modal state
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [ifscLoading, setIfscLoading] = useState(false);
  const [form, setForm] = useState({
    panNumber: "", aadhaarMasked: "", uanNumber: "", esicNumber: "",
    bankAccountHolderName: "", bankName: "", bankBranchName: "", bankAccountNo: "", confirmBankAccountNo: "", bankIfsc: "",
    dateOfBirth: "", gender: "", bloodGroup: "", maritalStatus: "", fatherOrSpouseName: "",
    personalEmail: "", emergencyContact: "", emergencyRelation: "",
    currentAddress: "", permanentAddress: "",
    nomineeName: "", nomineeRelation: "", nomineePhone: "",
    highestQualification: "", previousEmployerName: "", previousHrContact: "",
  });

  // Upload Document Modal state
  const [uploadOpen, setUploadOpen] = useState(false);
  const [docType, setDocType] = useState("PAN");
  const [docTitle, setDocTitle] = useState("PAN Card");
  const [docNumber, setDocNumber] = useState("");
  const [docIssue, setDocIssue] = useState("");
  const [docExpiry, setDocExpiry] = useState("");
  const [docFile, setDocFile] = useState<File | null>(null);

  // Document Vault Sub-tab + Letter preview
  const [vaultSection, setVaultSection] = useState<"all" | "kyc" | "idcards" | "letters" | "certs" | "policies" | "payroll">("all");
  const [previewLetter, setPreviewLetter] = useState<DocumentsVaultResponse["officialLetters"][number] | null>(null);

  // Admin Review Modal state
  const [rejectDocTarget, setRejectDocTarget] = useState<{ id: string; title: string } | null>(null);
  const [rejectDocReason, setRejectDocReason] = useState("");
  const [fullReviewOpen, setFullReviewOpen] = useState(false);
  const [fullDecision, setFullDecision] = useState<"VERIFIED" | "REJECTED">("VERIFIED");
  const [fullBankVerified, setFullBankVerified] = useState(true);
  const [fullBgvStatus, setFullBgvStatus] = useState<"PENDING" | "IN_PROGRESS" | "CLEARED" | "FLAGGED">("CLEARED");
  const [fullBgvNotes, setFullBgvNotes] = useState("");
  const [fullRejectReason, setFullRejectReason] = useState("");
  const [verifyAllPending, setVerifyAllPending] = useState(true);

  const sendEmailOtpMut = useMutation({
    mutationFn: async () => (await apiClient.post<{ sentTo: string; devOtpPreview?: string }>(`/api/kyc/users/${userId}/otp/email/send`, {})).data,
    onSuccess: (res) => {
      setEmailOtpSent(true);
      toast.success(res.devOtpPreview ? `Dev Email OTP: ${res.devOtpPreview} (configure SMTP for live mail)` : `6-digit OTP emailed to ${res.sentTo}`);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed to send email OTP"),
  });

  const verifyEmailOtpMut = useMutation({
    mutationFn: async () => apiClient.post(`/api/kyc/users/${userId}/otp/email/verify`, { otp: emailOtpCode.trim() }),
    onSuccess: () => {
      setEmailOtpSent(false);
      setEmailOtpCode("");
      invalidateAll();
      toast.success("Email verified via OTP!");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Invalid OTP"),
  });

  const sendPhoneOtpMut = useMutation({
    mutationFn: async () => (await apiClient.post<{ sentTo: string; providerMode: string; devOtpPreview?: string }>(`/api/kyc/users/${userId}/otp/phone/send`, { phone: phoneInput.trim() })).data,
    onSuccess: (res) => {
      setPhoneOtpSent(true);
      toast.success(res.devOtpPreview ? `Dev SMS OTP: ${res.devOtpPreview} (configure STARTMESSAGING_API_KEY for live SMS)` : `6-digit SMS OTP sent to ${res.sentTo} (${res.providerMode})`);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed to send mobile OTP"),
  });

  const verifyPhoneOtpMut = useMutation({
    mutationFn: async () => apiClient.post(`/api/kyc/users/${userId}/otp/phone/verify`, { otp: phoneOtpCode.trim() }),
    onSuccess: () => {
      setPhoneOtpSent(false);
      setPhoneOtpCode("");
      invalidateAll();
      toast.success("Mobile number verified via StartMessaging OTP!");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Invalid mobile OTP"),
  });

  const consentMut = useMutation({
    mutationFn: async () => apiClient.post(`/api/kyc/users/${userId}/consent`, { consentVersion: "DPDP-2026-v1" }),
    onSuccess: () => { invalidateAll(); toast.success("DPDP Privacy & BGV consent recorded!"); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Consent failed"),
  });

  const selfieMut = useMutation({
    mutationFn: async (file: File) => {
      const fd = new FormData();
      fd.append("file", file);
      return apiClient.post(`/api/kyc/users/${userId}/selfie`, fd);
    },
    onSuccess: () => {
      stopCamera();
      setSelfieOpen(false);
      invalidateAll();
      toast.success("Live KYC selfie captured!");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Selfie upload failed"),
  });

  const saveProfileMut = useMutation({
    mutationFn: async () => {
      if (form.bankAccountNo && form.confirmBankAccountNo && form.bankAccountNo.trim() !== form.confirmBankAccountNo.trim()) {
        throw new Error("Bank Account Number and Confirm Account Number do not match");
      }
      const { confirmBankAccountNo: _c, ...rest } = form;
      return apiClient.patch(`/api/kyc/users/${userId}/profile`, {
        ...rest,
        dateOfBirth: rest.dateOfBirth || null,
        personalEmail: rest.personalEmail || null,
      });
    },
    onSuccess: () => {
      setDetailsOpen(false);
      invalidateAll();
      toast.success("KYC personal, bank & statutory details saved!");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed to save KYC profile"),
  });

  const uploadDocMut = useMutation({
    mutationFn: async () => {
      if (!docFile) throw new Error("Choose a PDF or image file");
      const fd = new FormData();
      fd.append("file", docFile);
      fd.append("docType", docType);
      fd.append("title", docTitle.trim() || docType);
      if (docNumber.trim()) fd.append("docNumberMasked", docNumber.trim());
      if (docIssue) fd.append("issueDate", docIssue);
      if (docExpiry) fd.append("expiryDate", docExpiry);
      return apiClient.post(`/api/kyc/users/${userId}/documents`, fd);
    },
    onSuccess: (res) => {
      setUploadOpen(false);
      setDocFile(null);
      setDocNumber("");
      setDocIssue("");
      setDocExpiry("");
      invalidateAll();
      toast.success(res.message || "Document uploaded");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Upload failed"),
  });

  const submitKycMut = useMutation({
    mutationFn: async () => apiClient.post(`/api/kyc/users/${userId}/submit`, {}),
    onSuccess: () => { invalidateAll(); toast.success("KYC submitted to Admin / Super Admin for verification!"); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Cannot submit yet"),
  });

  const docReviewMut = useMutation({
    mutationFn: async ({ docId, status, reason }: { docId: string; status: "VERIFIED" | "REJECTED"; reason?: string }) =>
      apiClient.post(`/api/kyc/documents/${docId}/review`, { verificationStatus: status, rejectionReason: reason || null }),
    onSuccess: () => {
      setRejectDocTarget(null);
      setRejectDocReason("");
      invalidateAll();
      toast.success("Document review saved");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Review failed"),
  });

  const fullReviewMut = useMutation({
    mutationFn: async () =>
      apiClient.post(`/api/kyc/users/${userId}/review`, {
        decision: fullDecision,
        bankVerified: fullBankVerified,
        bgvStatus: fullBgvStatus,
        bgvNotes: fullBgvNotes.trim() || null,
        rejectionReason: fullDecision === "REJECTED" ? fullRejectReason.trim() : null,
        verifyAllPendingDocs: verifyAllPending,
      }),
    onSuccess: (res) => {
      setFullReviewOpen(false);
      invalidateAll();
      toast.success(res.message || "KYC decision recorded");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Review failed"),
  });

  const deleteDocMut = useMutation({
    mutationFn: async (docId: string) => apiClient.delete(`/api/profiles/users/${userId}/kyc-documents/${docId}`),
    onSuccess: () => { invalidateAll(); toast.success("Document removed"); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Delete failed"),
  });

  const acceptLetterMut = useMutation({
    mutationFn: async (letterId: string) => apiClient.post(`/api/kyc/letters/${letterId}/accept`, {}),
    onSuccess: () => { invalidateAll(); toast.success("Official letter digitally signed & accepted!"); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const ackPolicyMut = useMutation({
    mutationFn: async (policyId: string) => apiClient.post(`/api/kyc/policies/${policyId}/acknowledge`, {}),
    onSuccess: () => { invalidateAll(); toast.success("Policy acknowledged & signed!"); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const captureSelfieFrame = () => {
    const vid = videoRef.current;
    if (!vid) return;
    const canvas = document.createElement("canvas");
    canvas.width = vid.videoWidth || 480;
    canvas.height = vid.videoHeight || 360;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (!blob) return;
      const f = new File([blob], `kyc-selfie-${Date.now()}.jpg`, { type: "image/jpeg" });
      selfieMut.mutate(f);
    }, "image/jpeg", 0.88);
  };

  const lookupIfsc = async () => {
    const code = form.bankIfsc.trim().toUpperCase();
    if (code.length !== 11) return toast.error("Enter a valid 11-character IFSC code");
    setIfscLoading(true);
    try {
      const res = (await apiClient.get<{ bankName: string; branchName: string; city: string }>(`/api/kyc/ifsc/${code}`)).data;
      setForm((p) => ({ ...p, bankIfsc: code, bankName: res.bankName || p.bankName, bankBranchName: `${res.branchName}${res.city ? `, ${res.city}` : ""}` }));
      toast.success(`IFSC Verified: ${res.bankName} — ${res.branchName}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "IFSC lookup failed");
    } finally {
      setIfscLoading(false);
    }
  };

  const openDetailsEditor = () => {
    const p = kyc?.profile;
    setForm({
      panNumber: p?.panNumber || "",
      aadhaarMasked: p?.aadhaarMasked || "",
      uanNumber: p?.uanNumber || "",
      esicNumber: p?.esicNumber || "",
      bankAccountHolderName: p?.bankAccountHolderName || kyc?.fullName || "",
      bankName: p?.bankName || "",
      bankBranchName: p?.bankBranchName || "",
      bankAccountNo: p?.bankAccountNo || "",
      confirmBankAccountNo: p?.bankAccountNo || "",
      bankIfsc: p?.bankIfsc || "",
      dateOfBirth: p?.dateOfBirth ? String(p.dateOfBirth).slice(0, 10) : "",
      gender: p?.gender || "",
      bloodGroup: p?.bloodGroup || "",
      maritalStatus: p?.maritalStatus || "",
      fatherOrSpouseName: p?.fatherOrSpouseName || "",
      personalEmail: p?.personalEmail || "",
      emergencyContact: p?.emergencyContact || "",
      emergencyRelation: p?.emergencyRelation || "",
      currentAddress: p?.currentAddress || "",
      permanentAddress: p?.permanentAddress || "",
      nomineeName: p?.nomineeName || "",
      nomineeRelation: p?.nomineeRelation || "",
      nomineePhone: p?.nomineePhone || "",
      highestQualification: p?.highestQualification || "",
      previousEmployerName: p?.previousEmployerName || "",
      previousHrContact: p?.previousHrContact || "",
    });
    setDetailsOpen(true);
  };

  if (loadingKyc || !kyc) {
    return <div className="p-8 text-center text-xs text-muted-foreground">Loading KYC &amp; Document Vault...</div>;
  }

  const score = kyc.checklist.score;

  return (
    <div className="space-y-4 text-xs">
      {/* 1. KYC Completion Score & Action Banner */}
      <div className={`card-3d p-4 space-y-3 border-l-4 ${kyc.kycStatus === "VERIFIED" ? "border-l-emerald-500" : kyc.kycStatus === "REJECTED" ? "border-l-rose-500" : "border-l-blue-600"}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-black text-foreground inline-flex items-center gap-1.5">
                <ShieldCheck size={16} className={kyc.kycStatus === "VERIFIED" ? "text-emerald-600" : "text-primary"} />
                Team KYC &amp; Compliance Readiness ({score}%)
              </h2>
              <StatusBadge status={kyc.kycStatus} />
              {kyc.bankVerified && <Badge tone="emerald">Bank Verified</Badge>}
              <Badge tone={kyc.bgvStatus === "CLEARED" ? "emerald" : kyc.bgvStatus === "FLAGGED" ? "rose" : "slate"}>BGV: {kyc.bgvStatus}</Badge>
            </div>
            <p className="text-[11px] text-muted-foreground">
              {kyc.kycStatus === "VERIFIED"
                ? `Verified by ${kyc.kycVerifiedBy?.fullName || "Admin"} on ${kyc.kycVerifiedAt ? new Date(kyc.kycVerifiedAt).toLocaleDateString("en-IN") : "—"}. Cleared for Payroll & Commission payouts.`
                : kyc.kycPayoutPolicy === "HARD_BLOCK"
                  ? "Company Payout Policy is HARD BLOCK — complete Email/Mobile OTP, upload PAN & Gov ID, and get Admin verification to unlock salary & commission payouts."
                  : "Complete Email/Mobile OTP, DPDP consent, selfie & KYC uploads so Admin can verify your profile."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canEdit && (
              <>
                <Button size="sm" variant="secondary" onClick={openDetailsEditor}>
                  <CreditCard size={13} /> Edit KYC &amp; Bank
                </Button>
                <Button size="sm" variant="secondary" onClick={() => setUploadOpen(true)}>
                  <Upload size={13} /> Upload Document
                </Button>
                {kyc.kycStatus !== "VERIFIED" && (
                  <Button size="sm" variant="success" isLoading={submitKycMut.isPending} onClick={() => submitKycMut.mutate()}>
                    <Send size={13} /> Submit KYC for Review
                  </Button>
                )}
              </>
            )}
            {isReviewer && (
              <Button
                size="sm"
                onClick={() => {
                  setFullDecision(kyc.kycStatus === "VERIFIED" ? "VERIFIED" : "VERIFIED");
                  setFullBankVerified(true);
                  setFullBgvStatus((kyc.bgvStatus as "PENDING" | "IN_PROGRESS" | "CLEARED" | "FLAGGED") || "CLEARED");
                  setFullBgvNotes(kyc.bgvNotes || "");
                  setFullRejectReason("");
                  setFullReviewOpen(true);
                }}
              >
                <ShieldCheck size={13} /> Admin Verify / Reject KYC
              </Button>
            )}
          </div>
        </div>

        {/* Progress Bar */}
        <div className="h-2.5 rounded-sm bar-groove-3d overflow-hidden">
          <div
            style={{ width: `${score}%` }}
            className={`h-full transition-all ${score >= 90 ? "bg-emerald-500" : score >= 50 ? "bg-blue-600" : "bg-amber-500"}`}
          />
        </div>

        {kyc.kycRejectionReason && (
          <div className="p-2.5 rounded-sm border border-rose-300 bg-rose-50/80 dark:bg-rose-950/30 text-rose-800 dark:text-rose-200 flex items-center gap-2 font-semibold">
            <ShieldAlert size={15} className="shrink-0" />
            <span>KYC Revision Required: {kyc.kycRejectionReason}</span>
          </div>
        )}

        {/* Checklist Pills */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 pt-1">
          {kyc.checklist.items.map((it) => (
            <div key={it.key} className={`px-2.5 py-1.5 rounded-sm border flex items-center justify-between gap-2 ${it.done ? "border-emerald-200 bg-emerald-50/40 dark:bg-emerald-950/15" : "border-border bg-muted/20"}`}>
              <span className="inline-flex items-center gap-1.5 truncate font-semibold">
                {it.done ? <CheckCircle2 size={13} className="text-emerald-600 shrink-0" /> : <AlertTriangle size={13} className="text-amber-500 shrink-0" />}
                <span className="truncate">{it.label}</span>
              </span>
              <span className="font-mono text-[10px] text-muted-foreground shrink-0">{it.weight}%</span>
            </div>
          ))}
        </div>
      </div>

      {/* 2. Contact OTPs (Email + StartMessaging Mobile) + Live Selfie + DPDP Consent */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Email OTP Card */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between w-full">
              <CardTitle className="text-xs font-extrabold uppercase inline-flex items-center gap-1.5">
                <Mail size={14} className="text-blue-600" /> Email Verification (OTP)
              </CardTitle>
              {kyc.emailVerifiedAt ? <Badge tone="emerald">Verified</Badge> : <Badge tone="amber">Unverified</Badge>}
            </div>
          </CardHeader>
          <CardContent className="space-y-2.5">
            <p className="font-mono font-bold text-foreground truncate">{kyc.email}</p>
            {kyc.emailVerifiedAt ? (
              <p className="text-[11px] text-emerald-700 font-semibold">Verified on {new Date(kyc.emailVerifiedAt).toLocaleString("en-IN")}</p>
            ) : canEdit ? (
              <div className="space-y-2">
                <Button size="sm" variant="secondary" className="w-full" isLoading={sendEmailOtpMut.isPending} onClick={() => sendEmailOtpMut.mutate()}>
                  Send 6-Digit Email OTP
                </Button>
                {emailOtpSent && (
                  <div className="flex gap-1.5">
                    <Input value={emailOtpCode} onChange={(e) => setEmailOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="6-digit OTP" className="font-mono tracking-widest" maxLength={6} />
                    <Button size="sm" variant="success" disabled={emailOtpCode.length !== 6} isLoading={verifyEmailOtpMut.isPending} onClick={() => verifyEmailOtpMut.mutate()}>Verify</Button>
                  </div>
                )}
              </div>
            ) : null}
          </CardContent>
        </Card>

        {/* Mobile SMS OTP via StartMessaging */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between w-full">
              <CardTitle className="text-xs font-extrabold uppercase inline-flex items-center gap-1.5">
                <Phone size={14} className="text-emerald-600" /> Mobile SMS OTP
              </CardTitle>
              {kyc.phoneVerifiedAt ? <Badge tone="emerald">Verified</Badge> : <Badge tone="amber">Unverified</Badge>}
            </div>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {kyc.phoneVerifiedAt ? (
              <>
                <p className="font-mono font-bold text-foreground">{kyc.phone}</p>
                <p className="text-[11px] text-emerald-700 font-semibold">Verified on {new Date(kyc.phoneVerifiedAt).toLocaleString("en-IN")}</p>
              </>
            ) : canEdit ? (
              <div className="space-y-2">
                <div className="flex gap-1.5">
                  <Input value={phoneInput} onChange={(e) => setPhoneInput(e.target.value)} placeholder="+91 9830012345" className="font-mono" />
                  <Button size="sm" variant="secondary" disabled={phoneInput.trim().length < 8} isLoading={sendPhoneOtpMut.isPending} onClick={() => sendPhoneOtpMut.mutate()}>
                    Send OTP
                  </Button>
                </div>
                {phoneOtpSent && (
                  <div className="flex gap-1.5">
                    <Input value={phoneOtpCode} onChange={(e) => setPhoneOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="6-digit SMS OTP" className="font-mono tracking-widest" maxLength={6} />
                    <Button size="sm" variant="success" disabled={phoneOtpCode.length !== 6} isLoading={verifyPhoneOtpMut.isPending} onClick={() => verifyPhoneOtpMut.mutate()}>Verify</Button>
                  </div>
                )}
                <p className="text-[10px] text-muted-foreground">Powered by StartMessaging ({kyc.smsProviderMode})</p>
              </div>
            ) : (
              <p className="font-mono text-muted-foreground">{kyc.phone || "Not provided"}</p>
            )}
          </CardContent>
        </Card>

        {/* Live Selfie & DPDP Consent Card */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between w-full">
              <CardTitle className="text-xs font-extrabold uppercase inline-flex items-center gap-1.5">
                <Camera size={14} className="text-purple-600" /> Selfie &amp; DPDP Consent
              </CardTitle>
              {kyc.kycConsentAcceptedAt ? <Badge tone="emerald">Consented</Badge> : <Badge tone="rose">Required</Badge>}
            </div>
          </CardHeader>
          <CardContent className="space-y-2.5">
            <div className="flex items-center gap-3">
              {kyc.kycSelfieUrl ? (
                <img src={resolveUploadUrl(kyc.kycSelfieUrl)} alt="KYC Selfie" className="w-12 h-12 rounded-sm object-cover border border-border shrink-0" />
              ) : (
                <div className="w-12 h-12 rounded-sm bg-muted border border-border flex items-center justify-center shrink-0"><Camera size={18} className="text-muted-foreground" /></div>
              )}
              <div className="space-y-1 flex-1 min-w-0">
                {canEdit && (
                  <Button size="sm" variant="secondary" className="h-7 px-2 text-[11px] w-full" onClick={() => void openCamera()}>
                    <Camera size={11} /> {kyc.kycSelfieUrl ? "Retake Live Selfie" : "Capture Live Selfie"}
                  </Button>
                )}
                {!kyc.kycConsentAcceptedAt && canEdit ? (
                  <Button size="sm" variant="success" className="h-7 px-2 text-[11px] w-full" isLoading={consentMut.isPending} onClick={() => consentMut.mutate()}>
                    <Lock size={11} /> Accept DPDP KYC Consent
                  </Button>
                ) : kyc.kycConsentAcceptedAt ? (
                  <p className="text-[10px] text-emerald-700 font-semibold truncate">DPDP v1 signed {new Date(kyc.kycConsentAcceptedAt).toLocaleDateString("en-IN")}</p>
                ) : null}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 3. KYC Identity, Bank & Statutory Summary Strip */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between w-full">
            <CardTitle className="text-xs font-extrabold uppercase">Verified Identity, Banking, Statutory &amp; BGV Details</CardTitle>
            {canEdit && <Button size="sm" variant="secondary" onClick={openDetailsEditor}>Edit Details</Button>}
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5">
            <div className="p-2 rounded-sm bg-muted/40 border border-border"><p className="text-[10px] uppercase font-bold text-muted-foreground">PAN</p><p className="font-mono font-bold mt-0.5">{kyc.profile?.panNumber || "—"}</p></div>
            <div className="p-2 rounded-sm bg-muted/40 border border-border"><p className="text-[10px] uppercase font-bold text-muted-foreground">Masked Gov ID</p><p className="font-mono font-bold mt-0.5">{kyc.profile?.aadhaarMasked || "—"}</p></div>
            <div className="p-2 rounded-sm bg-muted/40 border border-border"><p className="text-[10px] uppercase font-bold text-muted-foreground">Bank &amp; IFSC</p><p className="font-semibold truncate mt-0.5">{kyc.profile?.bankName || "—"}</p><p className="font-mono text-[10px] text-muted-foreground">{kyc.profile?.bankIfsc || ""}</p></div>
            <div className="p-2 rounded-sm bg-muted/40 border border-border"><p className="text-[10px] uppercase font-bold text-muted-foreground">Account No</p><p className="font-mono font-bold mt-0.5">{kyc.profile?.bankAccountNo || "—"}</p></div>
            <div className="p-2 rounded-sm bg-muted/40 border border-border"><p className="text-[10px] uppercase font-bold text-muted-foreground">UAN / ESIC</p><p className="font-mono text-[11px] mt-0.5">{kyc.profile?.uanNumber || "—"} / {kyc.profile?.esicNumber || "—"}</p></div>
            <div className="p-2 rounded-sm bg-muted/40 border border-border"><p className="text-[10px] uppercase font-bold text-muted-foreground">Emergency &amp; Nominee</p><p className="font-semibold truncate mt-0.5">{kyc.profile?.emergencyContact || "—"}</p><p className="text-[10px] text-muted-foreground truncate">{kyc.profile?.nomineeName ? `Nom: ${kyc.profile.nomineeName}` : ""}</p></div>
          </div>
        </CardContent>
      </Card>

      {/* 4. UNIFIED USER DOCUMENTS LOCKER (ALL Documents Related to This User!) */}
      <div className="card-3d p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-black text-foreground inline-flex items-center gap-1.5">
              <FileText size={15} className="text-primary" /> Complete User Document Locker ({vault?.totalDocumentsCount ?? 0} Documents)
            </h3>
            <p className="text-[11px] text-muted-foreground">
              Every document belonging to {kyc.fullName}: KYC uploads, ID cards, appointment &amp; HR letters, certificates, signed policies, and payslips.
            </p>
          </div>
          <div className="flex flex-wrap gap-1">
            {[
              { id: "all", label: `All (${vault?.totalDocumentsCount ?? 0})` },
              { id: "kyc", label: `KYC (${vault?.kycDocuments.length ?? 0})` },
              { id: "idcards", label: `ID Cards (${vault?.idCards.length ?? 0})` },
              { id: "letters", label: `HR Letters (${vault?.officialLetters.length ?? 0})` },
              { id: "certs", label: `Certificates (${vault?.certificates.length ?? 0})` },
              { id: "policies", label: `Policies (${vault?.policies.length ?? 0})` },
              { id: "payroll", label: `Payslips & Tax (${(vault?.payslips.length ?? 0) + (vault?.taxDeclarations.length ?? 0)})` },
            ].map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setVaultSection(pill.id as typeof vaultSection)}
                className={`px-2.5 py-1 rounded-sm text-[11px] font-bold cursor-pointer transition-colors ${
                  vaultSection === pill.id ? "bg-primary text-white" : "bg-muted text-muted-foreground hover:text-foreground"
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>
        </div>

        {/* Section A: KYC & Identity Uploads */}
        {(vaultSection === "all" || vaultSection === "kyc") && (
          <div className="space-y-2">
            <SectionHeading
              title={`KYC & Identity Documents (${vault?.kycDocuments.length ?? 0})`}
              right={canEdit ? <Button size="sm" variant="secondary" className="h-7 px-2 text-[11px]" onClick={() => setUploadOpen(true)}><Upload size={11} /> Upload</Button> : undefined}
            />
            {!(vault?.kycDocuments.length) ? (
              <p className="text-muted-foreground py-3 text-center border border-dashed border-border rounded-sm">No KYC documents uploaded yet.</p>
            ) : (
              <div className="divide-y divide-border/70 border border-border rounded-sm">
                {vault.kycDocuments.map((d) => (
                  <div key={d.id} className="p-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <a href={resolveUploadUrl(d.fileUrl)} target="_blank" rel="noreferrer" className="font-bold text-primary hover:underline inline-flex items-center gap-1">
                          {d.title} <ExternalLink size={11} />
                        </a>
                        <Badge tone="slate">{d.docType.replaceAll("_", " ")}</Badge>
                        {d.docNumberMasked && <span className="font-mono text-[10.5px] text-muted-foreground">({d.docNumberMasked})</span>}
                        {d.expiryDate && <span className="font-mono text-[10px] text-amber-700">Exp: {String(d.expiryDate).slice(0, 10)}</span>}
                      </div>
                      {d.rejectionReason && <p className="text-[11px] text-rose-600 font-semibold">Rejected: {d.rejectionReason}</p>}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <StatusBadge status={d.verificationStatus} />
                      {isReviewer && d.verificationStatus !== "VERIFIED" && (
                        <Button size="sm" variant="success" className="h-7 px-2 text-[10.5px]" onClick={() => docReviewMut.mutate({ docId: d.id, status: "VERIFIED" })}>
                          <CheckCircle2 size={11} /> Verify
                        </Button>
                      )}
                      {isReviewer && d.verificationStatus !== "REJECTED" && (
                        <Button size="sm" variant="danger" className="h-7 px-2 text-[10.5px]" onClick={() => { setRejectDocTarget({ id: d.id, title: d.title }); setRejectDocReason(""); }}>
                          <XCircle size={11} /> Reject
                        </Button>
                      )}
                      {(isReviewer || d.verificationStatus !== "VERIFIED") && canEdit && (
                        <Button size="icon" variant="ghost" className="h-7 w-7 text-danger" onClick={() => deleteDocMut.mutate(d.id)}>
                          <Trash2 size={12} />
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Section B: Company ID Cards */}
        {(vaultSection === "all" || vaultSection === "idcards") && (
          <div className="space-y-2">
            <SectionHeading title={`Employee ID Cards (${vault?.idCards.length ?? 0})`} />
            {!(vault?.idCards.length) ? (
              <p className="text-muted-foreground py-2 text-[11px]">No ID cards issued yet (issue from ID Cards &amp; Certs module).</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {vault.idCards.map((c) => (
                  <div key={c.id} className="p-2.5 rounded-sm border border-border bg-muted/20 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-mono font-bold text-primary inline-flex items-center gap-1"><IdCard size={12} /> {c.cardNumber} (v{c.versionNo})</p>
                      <p className="text-[10.5px] text-muted-foreground">{c.designationLabel} • Issued {String(c.issuedDate).slice(0, 10)}</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <StatusBadge status={c.status} />
                      <a href={`/public/verify?type=EMPLOYEE_ID_CARD&id=${encodeURIComponent(c.cardNumber)}&token=${encodeURIComponent(c.publicVerifyToken)}`} target="_blank" rel="noreferrer" className="text-primary hover:underline font-bold">
                        QR
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Section C: Official HR Letters (Appointment, Offer, Confirmation, Increment, Relieving) */}
        {(vaultSection === "all" || vaultSection === "letters") && (
          <div className="space-y-2">
            <SectionHeading title={`Official HR Letters — Appointment, Offer, Appraisal & Relieving (${vault?.officialLetters.length ?? 0})`} />
            {!(vault?.officialLetters.length) ? (
              <p className="text-muted-foreground py-2 text-[11px]">No official HR letters issued yet.</p>
            ) : (
              <div className="divide-y divide-border/70 border border-border rounded-sm">
                {vault.officialLetters.map((ltr) => (
                  <div key={ltr.id} className="p-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-bold text-primary">{ltr.letterNo}</span>
                        <Badge tone="purple">{ltr.letterType.replaceAll("_", " ")}</Badge>
                        {ltr.acceptedAt ? <Badge tone="emerald">Signed {new Date(ltr.acceptedAt).toLocaleDateString("en-IN")}</Badge> : <Badge tone="amber">Awaiting Signature</Badge>}
                      </div>
                      <p className="font-semibold text-foreground mt-0.5">{ltr.subject}</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button size="sm" variant="secondary" className="h-7 px-2 text-[11px]" onClick={() => setPreviewLetter(ltr)}>
                        View Letter
                      </Button>
                      {!ltr.acceptedAt && (isSelf || isReviewer) && (
                        <Button size="sm" variant="success" className="h-7 px-2 text-[11px]" isLoading={acceptLetterMut.isPending} onClick={() => acceptLetterMut.mutate(ltr.id)}>
                          <FileCheck2 size={11} /> Accept &amp; Sign
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Section D: Certificates & Awards */}
        {(vaultSection === "all" || vaultSection === "certs") && (vault?.certificates.length ?? 0) > 0 && (
          <div className="space-y-2">
            <SectionHeading title={`Certificates & Awards (${vault?.certificates.length ?? 0})`} />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {vault!.certificates.map((ct) => (
                <div key={ct.id} className="p-2.5 rounded-sm border border-border flex items-center justify-between gap-2">
                  <div>
                    <p className="font-bold inline-flex items-center gap-1"><Award size={12} className="text-amber-600" /> {ct.certificateTitle}</p>
                    <p className="font-mono text-[10.5px] text-muted-foreground">{ct.certificateNo} • {String(ct.issuedDate).slice(0, 10)}</p>
                  </div>
                  <a href={`/public/verify?type=CLIENT_CERTIFICATE&id=${encodeURIComponent(ct.certificateNo)}&token=${encodeURIComponent(ct.publicVerifyToken)}`} target="_blank" rel="noreferrer" className="text-primary font-bold hover:underline">
                    Verify QR
                  </a>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Section E: Company Policies & Agreements (NDA / POSH / IT Policy) */}
        {(vaultSection === "all" || vaultSection === "policies") && (vault?.policies.length ?? 0) > 0 && (
          <div className="space-y-2">
            <SectionHeading title={`Company Policies & Agreements (${vault?.policies.length ?? 0})`} />
            <div className="divide-y divide-border/70 border border-border rounded-sm">
              {vault!.policies.map((pol) => (
                <div key={pol.id} className="p-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-bold">{pol.title} <span className="font-mono text-[10.5px] text-muted-foreground">({pol.policyCode} v{pol.versionNo})</span></p>
                    <p className="text-[10.5px] text-muted-foreground">{pol.category}</p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {pol.attachmentUrl && (
                      <a href={resolveUploadUrl(pol.attachmentUrl)} target="_blank" rel="noreferrer" className="text-primary font-semibold hover:underline mr-1">PDF</a>
                    )}
                    {pol.acknowledgedAt ? (
                      <Badge tone="emerald">Signed {new Date(pol.acknowledgedAt).toLocaleDateString("en-IN")}</Badge>
                    ) : isSelf ? (
                      <Button size="sm" variant="success" className="h-7 px-2 text-[11px]" isLoading={ackPolicyMut.isPending} onClick={() => ackPolicyMut.mutate(pol.id)}>
                        Acknowledge &amp; Sign
                      </Button>
                    ) : (
                      <Badge tone="amber">Pending</Badge>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Section F: Payslips, Tax & F&F */}
        {(vaultSection === "all" || vaultSection === "payroll") && (
          <div className="space-y-2">
            <SectionHeading title={`Payslips & Tax Statements (${vault?.payslips.length ?? 0})`} />
            {!(vault?.payslips.length) ? (
              <p className="text-muted-foreground py-2 text-[11px]">No payslips generated yet.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {vault.payslips.slice(0, 12).map((ps) => (
                  <div key={ps.id} className="p-2.5 rounded-sm border border-border flex items-center justify-between gap-2">
                    <div>
                      <p className="font-mono font-bold text-primary inline-flex items-center gap-1"><Receipt size={12} /> {ps.payslipNo}</p>
                      <p className="font-mono text-[11px] font-extrabold text-emerald-600">Net: ₹{Number(ps.netPayable).toLocaleString("en-IN")}</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <StatusBadge status={ps.paymentStatus} />
                      <a href={`/public/verify?type=PAYSLIP&id=${encodeURIComponent(ps.payslipNo)}&token=${encodeURIComponent(ps.publicVerifyToken)}`} target="_blank" rel="noreferrer" className="text-primary font-bold hover:underline">QR</a>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* MODALS */}
      {/* 1. Live Selfie Capture Popup */}
      <AppPopup
        visible={selfieOpen}
        onClose={() => { stopCamera(); setSelfieOpen(false); }}
        title="Capture Live Onboarding Selfie"
        subtitle="Used for Admin face-to-ID comparison and attendance verification."
        size="sm"
        footer={
          <>
            <Button size="sm" variant="success" isLoading={selfieMut.isPending} onClick={captureSelfieFrame}><Camera size={13} /> Snap &amp; Save Selfie</Button>
            <label className="inline-flex items-center gap-1 h-8 px-2.5 rounded-sm border border-border bg-surface text-xs font-semibold cursor-pointer">
              <Upload size={12} /> Or Upload Photo
              <input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) selfieMut.mutate(f); }} />
            </label>
          </>
        }
      >
        <div className="rounded-sm overflow-hidden bg-black border border-border">
          <video ref={videoRef} playsInline muted className="w-full h-56 object-cover" />
        </div>
      </AppPopup>

      {/* 2. Edit KYC Profile, Banking (with IFSC lookup), Statutory & BGV Details */}
      <AppPopup
        visible={detailsOpen}
        onClose={() => setDetailsOpen(false)}
        title="KYC Identity, Banking, Statutory & Nominee Details"
        subtitle="Government ID numbers are automatically stored masked (last 4 digits only) for UIDAI & DPDP compliance."
        size="xl"
        footer={
          <>
            <Button size="sm" variant="success" isLoading={saveProfileMut.isPending} onClick={() => saveProfileMut.mutate()}>Save KYC Details</Button>
            <Button size="sm" variant="secondary" onClick={() => setDetailsOpen(false)}>Cancel</Button>
          </>
        }
      >
        <div className="space-y-4">
          <SectionHeading title="1. Government Identity & Statutory (India)" />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div><Label>PAN Number</Label><Input value={form.panNumber} onChange={(e) => setForm({ ...form, panNumber: e.target.value.toUpperCase() })} maxLength={10} placeholder="ABCDE1234F" className="font-mono uppercase" /></div>
            <div><Label>Masked Aadhaar (Last 4 Digits Only)</Label><Input value={form.aadhaarMasked} onChange={(e) => setForm({ ...form, aadhaarMasked: e.target.value })} placeholder="XXXX-XXXX-NNNN" className="font-mono" /></div>
            <div><Label>EPFO UAN Number</Label><Input value={form.uanNumber} onChange={(e) => setForm({ ...form, uanNumber: e.target.value })} className="font-mono" /></div>
            <div><Label>ESIC Number</Label><Input value={form.esicNumber} onChange={(e) => setForm({ ...form, esicNumber: e.target.value })} className="font-mono" /></div>
          </div>

          <SectionHeading title="2. Payroll & Commission Bank Account (Live IFSC Lookup)" />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div><Label>Account Holder Name</Label><Input value={form.bankAccountHolderName} onChange={(e) => setForm({ ...form, bankAccountHolderName: e.target.value })} /></div>
            <div>
              <Label>IFSC Code</Label>
              <div className="flex gap-1.5">
                <Input value={form.bankIfsc} onChange={(e) => setForm({ ...form, bankIfsc: e.target.value.toUpperCase() })} maxLength={11} placeholder="SBIN0001234" className="font-mono uppercase" />
                <Button size="icon" variant="secondary" disabled={ifscLoading} onClick={() => void lookupIfsc()} title="Auto-fill Bank & Branch">
                  {ifscLoading ? <Loader2 size={13} className="animate-spin" /> : <Search size={13} />}
                </Button>
              </div>
            </div>
            <div><Label>Bank Name</Label><Input value={form.bankName} onChange={(e) => setForm({ ...form, bankName: e.target.value })} /></div>
            <div><Label>Branch Name</Label><Input value={form.bankBranchName} onChange={(e) => setForm({ ...form, bankBranchName: e.target.value })} /></div>
            <div><Label>Account Number</Label><Input value={form.bankAccountNo} onChange={(e) => setForm({ ...form, bankAccountNo: e.target.value })} className="font-mono" /></div>
            <div><Label>Confirm Account Number</Label><Input value={form.confirmBankAccountNo} onChange={(e) => setForm({ ...form, confirmBankAccountNo: e.target.value })} className="font-mono" /></div>
          </div>

          <SectionHeading title="3. Personal, Emergency Contact, Nominee & BGV History" />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div><Label>Date of Birth</Label><Input type="date" value={form.dateOfBirth} onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })} /></div>
            <div><Label>Blood Group</Label><Input value={form.bloodGroup} onChange={(e) => setForm({ ...form, bloodGroup: e.target.value })} placeholder="O+, A+, B+..." /></div>
            <div><Label>Father / Spouse Name</Label><Input value={form.fatherOrSpouseName} onChange={(e) => setForm({ ...form, fatherOrSpouseName: e.target.value })} /></div>
            <div><Label>Personal Email</Label><Input type="email" value={form.personalEmail} onChange={(e) => setForm({ ...form, personalEmail: e.target.value })} /></div>
            <div><Label>Emergency Contact Phone</Label><Input value={form.emergencyContact} onChange={(e) => setForm({ ...form, emergencyContact: e.target.value })} /></div>
            <div><Label>Emergency Relation</Label><Input value={form.emergencyRelation} onChange={(e) => setForm({ ...form, emergencyRelation: e.target.value })} placeholder="Father / Spouse / Sibling" /></div>
            <div><Label>PF / Gratuity Nominee Name</Label><Input value={form.nomineeName} onChange={(e) => setForm({ ...form, nomineeName: e.target.value })} /></div>
            <div><Label>Nominee Relation &amp; Phone</Label><Input value={form.nomineePhone} onChange={(e) => setForm({ ...form, nomineePhone: e.target.value })} placeholder="Relation / Phone" /></div>
            <div><Label>Highest Qualification</Label><Input value={form.highestQualification} onChange={(e) => setForm({ ...form, highestQualification: e.target.value })} placeholder="B.Tech / MBA / BCA..." /></div>
            <div><Label>Previous Employer (BGV)</Label><Input value={form.previousEmployerName} onChange={(e) => setForm({ ...form, previousEmployerName: e.target.value })} /></div>
            <div className="sm:col-span-2"><Label>Previous HR / Manager Reference</Label><Input value={form.previousHrContact} onChange={(e) => setForm({ ...form, previousHrContact: e.target.value })} placeholder="HR email or phone for reference check" /></div>
            <div className="sm:col-span-2"><Label>Current Address</Label><Textarea value={form.currentAddress} onChange={(e) => setForm({ ...form, currentAddress: e.target.value })} className="min-h-[55px]" /></div>
            <div className="sm:col-span-2"><Label>Permanent Address</Label><Textarea value={form.permanentAddress} onChange={(e) => setForm({ ...form, permanentAddress: e.target.value })} className="min-h-[55px]" /></div>
          </div>
        </div>
      </AppPopup>

      {/* 3. Upload KYC Document Modal */}
      <AppPopup
        visible={uploadOpen}
        onClose={() => setUploadOpen(false)}
        title="Upload KYC / Supporting Document"
        subtitle="For Aadhaar cards, upload a UIDAI Masked copy (only last 4 digits visible)."
        size="md"
        footer={
          <>
            <Button size="sm" variant="success" isLoading={uploadDocMut.isPending} disabled={!docFile} onClick={() => uploadDocMut.mutate()}><Upload size={13} /> Upload Document</Button>
            <Button size="sm" variant="secondary" onClick={() => setUploadOpen(false)}>Cancel</Button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <Label required>Document Category</Label>
            <select
              value={docType}
              onChange={(e) => {
                const v = e.target.value;
                setDocType(v);
                const found = DOC_TYPE_OPTIONS.find((x) => x.value === v);
                if (found) setDocTitle(found.label);
              }}
              className="inputField"
            >
              {DOC_TYPE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
          <div><Label required>Document Title</Label><Input value={docTitle} onChange={(e) => setDocTitle(e.target.value)} /></div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div><Label>Masked Doc No</Label><Input value={docNumber} onChange={(e) => setDocNumber(e.target.value)} placeholder="Optional" className="font-mono" /></div>
            <div><Label>Issue Date</Label><Input type="date" value={docIssue} onChange={(e) => setDocIssue(e.target.value)} /></div>
            <div><Label>Expiry Date (Alerts)</Label><Input type="date" value={docExpiry} onChange={(e) => setDocExpiry(e.target.value)} /></div>
          </div>
          <div>
            <Label required>Attach PDF or Image (Max 15MB)</Label>
            <input type="file" accept=".pdf,image/*" onChange={(e) => setDocFile(e.target.files?.[0] ?? null)} className="inputField py-1.5" />
          </div>
        </div>
      </AppPopup>

      {/* 4. Reject Single Document Popup */}
      <AppPopup
        visible={Boolean(rejectDocTarget)}
        onClose={() => setRejectDocTarget(null)}
        title={`Reject Document — ${rejectDocTarget?.title || ""}`}
        size="sm"
        footer={
          <>
            <Button
              size="sm"
              variant="danger"
              disabled={rejectDocReason.trim().length < 3}
              isLoading={docReviewMut.isPending}
              onClick={() => rejectDocTarget && docReviewMut.mutate({ docId: rejectDocTarget.id, status: "REJECTED", reason: rejectDocReason })}
            >
              Reject &amp; Notify User
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setRejectDocTarget(null)}>Cancel</Button>
          </>
        }
      >
        <div>
          <Label required>Rejection Reason</Label>
          <Textarea value={rejectDocReason} onChange={(e) => setRejectDocReason(e.target.value)} placeholder="e.g. Blurry scan / please upload UIDAI masked copy..." />
        </div>
      </AppPopup>

      {/* 5. Admin / SuperAdmin Full KYC Verification Modal */}
      <AppPopup
        visible={fullReviewOpen}
        onClose={() => setFullReviewOpen(false)}
        title={`Admin / SuperAdmin Full KYC Review — ${kyc.fullName}`}
        subtitle="Compare live selfie, verified OTPs, PAN/Gov ID & bank details before approving payouts."
        size="md"
        footer={
          <>
            <Button
              size="sm"
              variant={fullDecision === "VERIFIED" ? "success" : "danger"}
              isLoading={fullReviewMut.isPending}
              disabled={fullDecision === "REJECTED" && fullRejectReason.trim().length < 3}
              onClick={() => fullReviewMut.mutate()}
            >
              {fullDecision === "VERIFIED" ? "Approve Full KYC" : "Reject KYC & Notify"}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setFullReviewOpen(false)}>Cancel</Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setFullDecision("VERIFIED")} className={`p-2.5 rounded-sm border font-bold cursor-pointer ${fullDecision === "VERIFIED" ? "border-emerald-500 bg-emerald-50 text-emerald-800" : "border-border"}`}>
              Approve Full KYC
            </button>
            <button type="button" onClick={() => setFullDecision("REJECTED")} className={`p-2.5 rounded-sm border font-bold cursor-pointer ${fullDecision === "REJECTED" ? "border-rose-500 bg-rose-50 text-rose-800" : "border-border"}`}>
              Reject / Request Revision
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>BGV Status</Label>
              <select value={fullBgvStatus} onChange={(e) => setFullBgvStatus(e.target.value as typeof fullBgvStatus)} className="inputField">
                <option value="PENDING">PENDING</option>
                <option value="IN_PROGRESS">IN PROGRESS</option>
                <option value="CLEARED">CLEARED</option>
                <option value="FLAGGED">FLAGGED</option>
              </select>
            </div>
            <div className="flex flex-col justify-end gap-1.5">
              <label className="inline-flex items-center gap-2 font-semibold cursor-pointer"><input type="checkbox" checked={fullBankVerified} onChange={(e) => setFullBankVerified(e.target.checked)} className="accent-primary" /> Mark Bank Account Verified</label>
              {fullDecision === "VERIFIED" && (
                <label className="inline-flex items-center gap-2 font-semibold cursor-pointer"><input type="checkbox" checked={verifyAllPending} onChange={(e) => setVerifyAllPending(e.target.checked)} className="accent-primary" /> Verify all PENDING docs</label>
              )}
            </div>
          </div>
          {fullDecision === "REJECTED" && (
            <div><Label required>Rejection Reason (Sent to Employee)</Label><Textarea value={fullRejectReason} onChange={(e) => setFullRejectReason(e.target.value)} placeholder="Explain what is missing or needs re-upload..." /></div>
          )}
          <div><Label>Internal BGV / Audit Notes (Admin Only)</Label><Textarea value={fullBgvNotes} onChange={(e) => setFullBgvNotes(e.target.value)} placeholder="Reference check summary, face-to-ID check passed..." /></div>
        </div>
      </AppPopup>

      {/* 6. Official Letter Viewer */}
      <AppPopup
        visible={Boolean(previewLetter)}
        onClose={() => setPreviewLetter(null)}
        title={previewLetter ? `${previewLetter.letterNo} — ${previewLetter.subject}` : "Official Letter"}
        size="lg"
        footer={
          previewLetter ? (
            <>
              {!previewLetter.acceptedAt && (isSelf || isReviewer) && (
                <Button size="sm" variant="success" isLoading={acceptLetterMut.isPending} onClick={() => { acceptLetterMut.mutate(previewLetter.id); setPreviewLetter(null); }}>
                  <FileCheck2 size={13} /> Digitally Accept &amp; Sign
                </Button>
              )}
              <Button size="sm" variant="secondary" onClick={() => setPreviewLetter(null)}>Close</Button>
            </>
          ) : undefined
        }
      >
        {previewLetter && (
          <div className="prose prose-sm max-w-none p-4 rounded-sm border border-border bg-white text-slate-900" dangerouslySetInnerHTML={{ __html: previewLetter.bodyHtml }} />
        )}
      </AppPopup>
    </div>
  );
}
