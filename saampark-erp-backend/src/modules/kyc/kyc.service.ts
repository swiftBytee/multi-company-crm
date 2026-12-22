import { DocVerificationStatus, EmployeeDocType, EmploymentType, KycStatus, PrismaClient } from "@prisma/client";
import { AppError } from "../../shared/errors";
import { nextDocumentNumber } from "../../shared/finance";
import { getFinancialYear } from "../../shared/date";

export function isKycReviewer(req: { user?: { isSuperAdmin?: boolean; activeRoleSlug?: string } }): boolean {
  return Boolean(req.user?.isSuperAdmin || ["super-admin", "admin", "hr-manager"].includes(req.user?.activeRoleSlug || ""));
}

/**
 * UIDAI compliance helper: never retain unmasked 12-digit numbers; keep only last 4 digits masked.
 */
export function maskGovIdNumber(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length >= 4) {
    return `XXXX-XXXX-${digits.slice(-4)}`;
  }
  return trimmed;
}

export async function ensureKycEmployeeProfile(db: PrismaClient, userId: string) {
  const existing = await db.employeeProfile.findUnique({ where: { userId } });
  if (existing) return existing;

  const user = await db.tenantUserRef.findUnique({
    where: { id: userId },
    include: { branchAccess: { orderBy: { isDefault: "desc" }, take: 1 } },
  });
  if (!user) throw new AppError(404, "User not found");

  let branchId: string | undefined = user.branchAccess[0]?.branchId;
  if (!branchId) {
    const hq = await db.branch.findFirst({
      where: { isActive: true },
      orderBy: [{ isHeadOffice: "desc" }, { createdAt: "asc" }],
      select: { id: true },
    });
    branchId = hq?.id;
  }
  if (!branchId) throw new AppError(400, "Create at least one company branch before completing KYC");

  const employeeCode = await nextDocumentNumber(db, {
    docType: "EMPLOYEE",
    prefix: user.isSuperAdmin ? "ADM" : "EMP",
    financialYear: getFinancialYear(),
    branchId,
  });

  return db.employeeProfile.create({
    data: {
      userId: user.id,
      employeeCode,
      branchId,
      employmentType: EmploymentType.FULL_TIME,
      dateOfJoining: new Date(),
      hasFixedSalary: !user.isSuperAdmin,
      kycStatus: KycStatus.IN_PROGRESS,
    },
  });
}

export function computeKycChecklist(params: {
  user: { emailVerifiedAt: Date | null; phoneVerifiedAt: Date | null };
  emp: {
    kycConsentAcceptedAt: Date | null;
    kycSelfieUrl: string | null;
    panNumber: string | null;
    aadhaarMasked: string | null;
    bankAccountNo: string | null;
    bankIfsc: string | null;
    bankVerified: boolean;
    currentAddress: string | null;
    emergencyContact: string | null;
    nomineeName: string | null;
  } | null;
  documents: Array<{ docType: EmployeeDocType; verificationStatus: DocVerificationStatus }>;
  pendingPoliciesCount: number;
  pendingLettersCount: number;
}) {
  const docs = params.documents;
  const hasDoc = (types: EmployeeDocType[]) => docs.some((d) => types.includes(d.docType) && d.verificationStatus !== "REJECTED");
  const hasVerifiedDoc = (types: EmployeeDocType[]) => docs.some((d) => types.includes(d.docType) && d.verificationStatus === "VERIFIED");

  const items = [
    { key: "email_otp", label: "Email Verified via OTP", done: Boolean(params.user.emailVerifiedAt), weight: 12, required: true },
    { key: "phone_otp", label: "Mobile Verified via SMS OTP", done: Boolean(params.user.phoneVerifiedAt), weight: 12, required: true },
    { key: "dpdp_consent", label: "DPDP Privacy & BGV Consent", done: Boolean(params.emp?.kycConsentAcceptedAt), weight: 8, required: true },
    { key: "selfie", label: "Live Onboarding Selfie", done: Boolean(params.emp?.kycSelfieUrl || hasDoc([EmployeeDocType.SELFIE_KYC, EmployeeDocType.PASSPORT_PHOTO])), weight: 10, required: true },
    { key: "pan", label: "PAN Card Details & Upload", done: Boolean(params.emp?.panNumber && hasDoc([EmployeeDocType.PAN])), verified: hasVerifiedDoc([EmployeeDocType.PAN]), weight: 14, required: true },
    { key: "gov_id", label: "Government ID (Masked Aadhaar / Passport / DL / Voter ID)", done: Boolean(hasDoc([EmployeeDocType.AADHAAR, EmployeeDocType.PASSPORT, EmployeeDocType.DRIVING_LICENSE, EmployeeDocType.VOTER_ID])), verified: hasVerifiedDoc([EmployeeDocType.AADHAAR, EmployeeDocType.PASSPORT, EmployeeDocType.DRIVING_LICENSE, EmployeeDocType.VOTER_ID]), weight: 14, required: true },
    { key: "bank", label: "Bank Account, IFSC & Cheque/Passbook", done: Boolean(params.emp?.bankAccountNo && params.emp?.bankIfsc && hasDoc([EmployeeDocType.CANCELLED_CHEQUE, EmployeeDocType.PASSBOOK_FRONT])), verified: Boolean(params.emp?.bankVerified), weight: 12, required: true },
    { key: "address_emergency", label: "Address, Emergency Contact & Nominee", done: Boolean(params.emp?.currentAddress && params.emp?.emergencyContact), weight: 10, required: true },
    { key: "agreements", label: "Signed Policies & Letters", done: params.pendingPoliciesCount === 0 && params.pendingLettersCount === 0, weight: 8, required: false },
  ];

  const score = items.reduce((s, it) => s + (it.done ? it.weight : 0), 0);
  const completedCount = items.filter((i) => i.done).length;
  return { score, completedCount, totalCount: items.length, items };
}
