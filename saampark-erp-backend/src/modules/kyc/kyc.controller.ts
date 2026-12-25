import { z } from "zod";
import { DocVerificationStatus, EmailPurpose, EmployeeDocType, KycStatus, ReminderChannel, ReminderType } from "@prisma/client";
import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { buildPaginationMeta, paginateArray, parsePagination } from "../../shared/pagination";
import { AppError } from "../../shared/errors";
import { env } from "../../config/env";
import { generateNumericOtp, sha256Hex } from "../../shared/crypto";
import { dispatchTenantEmail } from "../../shared/mailer";
import { dispatchMultiChannelMessage } from "../../shared/comms";
import { normalizeIndianPhoneE164, sendStartMessagingOtp, verifyStartMessagingAuthOtp } from "../../shared/sms";
import { toPublicUploadUrl } from "../../shared/middleware/upload";
import { upsertReminderTracker } from "../../core/reminders/reminder.service";
import { logActivity } from "../../core/audit-files/activity.service";
import { isKycReviewer, maskGovIdNumber, ensureKycEmployeeProfile, computeKycChecklist } from "./kyc.service";

// ==============================================================================
// 1. LIVE IFSC LOOKUP (Auto-fill Bank Name & Branch via Razorpay Public IFSC API)
// ==============================================================================
export const getIfscById = asyncHandler(async (req, res) => {
  const code = req.params.code.trim().toUpperCase();
  if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(code)) {
    throw new AppError(400, "Invalid IFSC format (expected 11 characters, e.g. SBIN0001234)");
  }
  const resp = await fetch(`https://ifsc.razorpay.com/${code}`);
  if (!resp.ok) throw new AppError(404, "IFSC code not found");
  const json = (await resp.json()) as { BANK?: string; BRANCH?: string; CITY?: string; STATE?: string; ADDRESS?: string };
  return sendSuccess(res, {
    ifsc: code,
    bankName: json.BANK || "",
    branchName: json.BRANCH || "",
    city: json.CITY || "",
    state: json.STATE || "",
    address: json.ADDRESS || "",
  });
});

// ==============================================================================
// 2. USER KYC STATUS & CHECKLIST
// ==============================================================================
export const getUsersStatus = asyncHandler(async (req, res) => {
  const userId = req.params.userId;
  const reviewer = isKycReviewer(req);
  if (!reviewer && req.user!.sub !== userId) throw new AppError(403, "Access denied");

  const [user, settings, activePolicies] = await Promise.all([
    req.tenantDb.tenantUserRef.findUnique({
      where: { id: userId },
      include: {
        employeeProfile: {
          include: {
            kycVerifiedBy: { select: { id: true, fullName: true } },
            documents: { include: { verifiedBy: { select: { id: true, fullName: true } } }, orderBy: { createdAt: "desc" } },
            policyAcknowledgments: { select: { policyId: true, acknowledgedAt: true } },
          },
        },
      },
    }),
    req.tenantDb.companyGeneralSetting.findFirst({ select: { kycPayoutPolicy: true } }),
    req.tenantDb.hrPolicy.findMany({ where: { isActive: true, requiresAcknowledgment: true }, select: { id: true } }),
  ]);
  if (!user) throw new AppError(404, "User not found");

  const emp = user.employeeProfile;
  const ackIds = new Set((emp?.policyAcknowledgments ?? []).map((p) => p.policyId));
  const pendingPoliciesCount = activePolicies.filter((p) => !ackIds.has(p.id)).length;
  const pendingLettersCount = await req.tenantDb.officialLetter.count({
    where: { recipientId: { in: [userId, ...(emp ? [emp.id] : [])] }, status: "ACTIVE", acceptedAt: null },
  });

  const checklist = computeKycChecklist({
    user: { emailVerifiedAt: user.emailVerifiedAt, phoneVerifiedAt: user.phoneVerifiedAt },
    emp,
    documents: emp?.documents ?? [],
    pendingPoliciesCount,
    pendingLettersCount,
  });

  return sendSuccess(res, {
    userId: user.id,
    fullName: user.fullName,
    email: user.email,
    phone: user.phone,
    emailVerifiedAt: user.emailVerifiedAt,
    phoneVerifiedAt: user.phoneVerifiedAt,
    kycStatus: emp?.kycStatus ?? KycStatus.NOT_STARTED,
    kycSubmittedAt: emp?.kycSubmittedAt ?? null,
    kycVerifiedAt: emp?.kycVerifiedAt ?? null,
    kycVerifiedBy: emp?.kycVerifiedBy ?? null,
    kycRejectionReason: emp?.kycRejectionReason ?? null,
    kycSelfieUrl: emp?.kycSelfieUrl ?? null,
    kycConsentAcceptedAt: emp?.kycConsentAcceptedAt ?? null,
    kycConsentVersion: emp?.kycConsentVersion ?? null,
    bankVerified: emp?.bankVerified ?? false,
    bankVerifiedAt: emp?.bankVerifiedAt ?? null,
    bgvStatus: emp?.bgvStatus ?? "PENDING",
    bgvNotes: reviewer ? emp?.bgvNotes ?? null : null,
    kycPayoutPolicy: settings?.kycPayoutPolicy ?? "HARD_BLOCK",
    smsProviderMode: env.STARTMESSAGING_ROUTE_MODE,
    smsConfigured: Boolean(env.STARTMESSAGING_API_KEY),
    profile: emp
      ? {
          employeeCode: emp.employeeCode,
          panNumber: emp.panNumber,
          aadhaarMasked: emp.aadhaarMasked,
          uanNumber: emp.uanNumber,
          esicNumber: emp.esicNumber,
          bankName: emp.bankName,
          bankBranchName: emp.bankBranchName,
          bankAccountHolderName: emp.bankAccountHolderName,
          bankAccountNo: emp.bankAccountNo,
          bankIfsc: emp.bankIfsc,
          dateOfBirth: emp.dateOfBirth,
          gender: emp.gender,
          bloodGroup: emp.bloodGroup,
          maritalStatus: emp.maritalStatus,
          fatherOrSpouseName: emp.fatherOrSpouseName,
          personalEmail: emp.personalEmail,
          emergencyContact: emp.emergencyContact,
          emergencyRelation: emp.emergencyRelation,
          currentAddress: emp.currentAddress,
          permanentAddress: emp.permanentAddress,
          nomineeName: emp.nomineeName,
          nomineeRelation: emp.nomineeRelation,
          nomineePhone: emp.nomineePhone,
          highestQualification: emp.highestQualification,
          previousEmployerName: emp.previousEmployerName,
          previousHrContact: emp.previousHrContact,
        }
      : null,
    documents: emp?.documents ?? [],
    checklist,
  });
});

// ==============================================================================
// 3. EMAIL OTP VERIFICATION (Send + Verify)
// ==============================================================================
export const sendUsersOtpEmail = asyncHandler(async (req, res) => {
  const userId = req.params.userId;
  if (!isKycReviewer(req) && req.user!.sub !== userId) throw new AppError(403, "Access denied");

  const user = await req.tenantDb.tenantUserRef.findUnique({ where: { id: userId } });
  if (!user) throw new AppError(404, "User not found");

  const targetEmail = (req.body.email || user.email).trim().toLowerCase();
  const recent = await req.tenantDb.userVerificationOtp.findFirst({
    where: { userId, channel: "EMAIL", createdAt: { gt: new Date(Date.now() - 45 * 1000) } },
    orderBy: { createdAt: "desc" },
  });
  if (recent) throw new AppError(429, "Please wait 45 seconds before requesting another email OTP");

  const otp = generateNumericOtp(6);
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

  await req.tenantDb.userVerificationOtp.create({
    data: {
      userId,
      channel: "EMAIL",
      target: targetEmail,
      otpHash: sha256Hex(otp),
      providerMode: "smtp",
      expiresAt,
    },
  });

  const mailRes = await dispatchTenantEmail(req.tenantDb, {
    purpose: EmailPurpose.DEFAULT,
    to: targetEmail,
    recipientName: user.fullName,
    subject: `Your Email Verification OTP: ${otp}`,
    html: `<p>Dear ${user.fullName},</p><p>Use the following 6-digit OTP to verify your email for Team KYC:</p><p style="font-size:24px;font-weight:900;letter-spacing:4px;color:#1d4ed8;">${otp}</p><p>Valid for 10 minutes. Never share this code with anyone.</p>`,
    templateCode: "KYC_EMAIL_OTP",
    entityType: "TenantUserRef",
    entityId: userId,
    sentByUserId: req.user!.sub,
  });

  return sendSuccess(res, {
    sentTo: targetEmail,
    emailed: mailRes.sent,
    expiresInSeconds: 600,
    ...(env.NODE_ENV !== "production" && !mailRes.sent ? { devOtpPreview: otp } : {}),
  }, mailRes.sent ? `6-digit verification OTP sent to ${targetEmail}` : "Email OTP generated (SMTP not configured — check dev preview)");
});

export const verifyUsersOtpEmail = asyncHandler(async (req, res) => {
  const userId = req.params.userId;
  if (!isKycReviewer(req) && req.user!.sub !== userId) throw new AppError(403, "Access denied");

  const rec = await req.tenantDb.userVerificationOtp.findFirst({
    where: { userId, channel: "EMAIL", verifiedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
  });
  if (!rec) throw new AppError(400, "OTP expired or not requested. Please request a new code.");
  if (rec.attemptsCount >= 5) throw new AppError(429, "Too many failed attempts. Please request a new OTP.");

  if (rec.otpHash !== sha256Hex(req.body.otp.trim())) {
    await req.tenantDb.userVerificationOtp.update({ where: { id: rec.id }, data: { attemptsCount: { increment: 1 } } });
    throw new AppError(400, "Invalid 6-digit email OTP");
  }

  const now = new Date();
  await req.tenantDb.$transaction(async (tx) => {
    await tx.userVerificationOtp.update({ where: { id: rec.id }, data: { verifiedAt: now } });
    await tx.tenantUserRef.update({ where: { id: userId }, data: { emailVerifiedAt: now } });
  });

  return sendSuccess(res, { emailVerifiedAt: now, target: rec.target }, "Email verified successfully!");
});

// ==============================================================================
// 4. MOBILE SMS OTP VERIFICATION VIA STARTMESSAGING (Dual-Route Flag Switch!)
// ==============================================================================
export const sendUsersOtpPhone = asyncHandler(async (req, res) => {
  const userId = req.params.userId;
  if (!isKycReviewer(req) && req.user!.sub !== userId) throw new AppError(403, "Access denied");

  const user = await req.tenantDb.tenantUserRef.findUnique({ where: { id: userId } });
  if (!user) throw new AppError(404, "User not found");

  const recent = await req.tenantDb.userVerificationOtp.findFirst({
    where: { userId, channel: "PHONE", createdAt: { gt: new Date(Date.now() - 45 * 1000) } },
    orderBy: { createdAt: "desc" },
  });
  if (recent) throw new AppError(429, "Please wait 45 seconds before requesting another SMS OTP");

  const normalizedPhone = normalizeIndianPhoneE164(req.body.phone);
  const otp = generateNumericOtp(6);
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

  const smsRes = await sendStartMessagingOtp({ phone: normalizedPhone, otp });
  if (!smsRes.sent) {
    throw new AppError(502, smsRes.error || "Failed to dispatch SMS OTP via StartMessaging", "SMS_DISPATCH_FAILED");
  }

  await req.tenantDb.userVerificationOtp.create({
    data: {
      userId,
      channel: "PHONE",
      target: normalizedPhone,
      otpHash: smsRes.providerMode === "auth_api" ? "STARTMESSAGING_AUTH_MANAGED" : sha256Hex(otp),
      providerMode: smsRes.providerMode,
      providerMessageId: smsRes.messageId ?? null,
      expiresAt,
    },
  });

  return sendSuccess(res, {
    sentTo: normalizedPhone,
    providerMode: smsRes.providerMode,
    messageId: smsRes.messageId ?? null,
    expiresInSeconds: 600,
    ...(smsRes.devOtpPreview ? { devOtpPreview: smsRes.devOtpPreview } : {}),
  }, smsRes.providerMode === "dev_fallback" ? `Dev SMS OTP generated for ${normalizedPhone} (configure STARTMESSAGING_API_KEY for live SMS)` : `6-digit SMS OTP sent to ${normalizedPhone} via StartMessaging (${smsRes.providerMode})`);
});

export const verifyUsersOtpPhone = asyncHandler(async (req, res) => {
  const userId = req.params.userId;
  if (!isKycReviewer(req) && req.user!.sub !== userId) throw new AppError(403, "Access denied");

  const rec = await req.tenantDb.userVerificationOtp.findFirst({
    where: { userId, channel: "PHONE", verifiedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
  });
  if (!rec) throw new AppError(400, "SMS OTP expired or not requested. Please send a new code.");
  if (rec.attemptsCount >= 5) throw new AppError(429, "Too many failed attempts. Request a new SMS OTP.");

  const code = req.body.otp.trim();
  if (rec.providerMode === "auth_api") {
    const check = await verifyStartMessagingAuthOtp({ phone: rec.target, otp: code });
    if (!check.verified) {
      await req.tenantDb.userVerificationOtp.update({ where: { id: rec.id }, data: { attemptsCount: { increment: 1 } } });
      throw new AppError(400, check.error || "Invalid mobile OTP");
    }
  } else {
    if (rec.otpHash !== sha256Hex(code)) {
      await req.tenantDb.userVerificationOtp.update({ where: { id: rec.id }, data: { attemptsCount: { increment: 1 } } });
      throw new AppError(400, "Invalid 6-digit mobile OTP");
    }
  }

  const now = new Date();
  await req.tenantDb.$transaction(async (tx) => {
    await tx.userVerificationOtp.update({ where: { id: rec.id }, data: { verifiedAt: now } });
    await tx.tenantUserRef.update({ where: { id: userId }, data: { phone: rec.target, phoneVerifiedAt: now } });
  });

  return sendSuccess(res, { phone: rec.target, phoneVerifiedAt: now }, "Mobile number verified successfully!");
});

// ==============================================================================
// 5. DPDP PRIVACY CONSENT + LIVE SELFIE + FULL KYC PROFILE UPDATE
// ==============================================================================
export const createUsersConsent = asyncHandler(async (req, res) => {
  const userId = req.params.userId;
  if (!isKycReviewer(req) && req.user!.sub !== userId) throw new AppError(403, "Access denied");

  const emp = await ensureKycEmployeeProfile(req.tenantDb, userId);
  const ip = String(req.headers["x-forwarded-for"] || req.ip || "").slice(0, 80);
  const updated = await req.tenantDb.employeeProfile.update({
    where: { id: emp.id },
    data: {
      kycConsentAcceptedAt: new Date(),
      kycConsentIp: ip,
      kycConsentVersion: req.body.consentVersion,
      ...(emp.kycStatus === KycStatus.NOT_STARTED ? { kycStatus: KycStatus.IN_PROGRESS } : {}),
    },
  });
  return sendSuccess(res, { kycConsentAcceptedAt: updated.kycConsentAcceptedAt, kycConsentVersion: updated.kycConsentVersion }, "DPDP privacy & KYC consent recorded");
});

export const createUsersSelfie = asyncHandler(async (req, res) => {
  const userId = req.params.userId;
  if (!isKycReviewer(req) && req.user!.sub !== userId) throw new AppError(403, "Access denied");
  if (!req.file) throw new AppError(400, "Live selfie photo file required");

  const emp = await ensureKycEmployeeProfile(req.tenantDb, userId);
  const fileUrl = toPublicUploadUrl("hr-docs", req.file.filename);
  const autoVerify = Boolean(req.user!.isSuperAdmin);

  await req.tenantDb.$transaction(async (tx) => {
    await tx.employeeProfile.update({
      where: { id: emp.id },
      data: {
        kycSelfieUrl: fileUrl,
        ...(emp.kycStatus === KycStatus.NOT_STARTED ? { kycStatus: KycStatus.IN_PROGRESS } : {}),
      },
    });
    await tx.employeeDocument.create({
      data: {
        employeeId: emp.id,
        docType: EmployeeDocType.SELFIE_KYC,
        title: "Live KYC Onboarding Selfie",
        fileUrl,
        verificationStatus: autoVerify ? DocVerificationStatus.VERIFIED : DocVerificationStatus.PENDING,
        verifiedById: autoVerify ? req.user!.sub : null,
        verifiedAt: autoVerify ? new Date() : null,
      },
    });
  });

  return sendSuccess(res, { kycSelfieUrl: fileUrl }, "Live KYC selfie captured & saved", 201);
});

export const updateUsersProfile = asyncHandler(async (req, res) => {
  const userId = req.params.userId;
  const reviewer = isKycReviewer(req);
  if (!reviewer && req.user!.sub !== userId) throw new AppError(403, "Access denied");

  const emp = await ensureKycEmployeeProfile(req.tenantDb, userId);

  // Prevent non-admin from silently altering verified bank account details
  if (!reviewer && emp.bankVerified && (req.body.bankAccountNo && req.body.bankAccountNo !== emp.bankAccountNo || req.body.bankIfsc && req.body.bankIfsc.toUpperCase() !== emp.bankIfsc)) {
    throw new AppError(400, "Verified bank details are locked — contact Admin or Super Admin to update");
  }

  const { dateOfBirth, personalEmail, panNumber, bankIfsc, aadhaarMasked, ...rest } = req.body;
  const cleanPan = panNumber ? panNumber.trim().toUpperCase() : panNumber === "" ? null : undefined;
  if (cleanPan && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(cleanPan)) {
    throw new AppError(400, "Invalid PAN format (expected 10 chars, e.g. ABCDE1234F)");
  }

  const updated = await req.tenantDb.employeeProfile.update({
    where: { id: emp.id },
    data: {
      ...rest,
      ...(cleanPan !== undefined ? { panNumber: cleanPan } : {}),
      ...(aadhaarMasked !== undefined ? { aadhaarMasked: maskGovIdNumber(aadhaarMasked) } : {}),
      ...(bankIfsc !== undefined ? { bankIfsc: bankIfsc ? bankIfsc.trim().toUpperCase() : null } : {}),
      ...(personalEmail !== undefined ? { personalEmail: personalEmail || null } : {}),
      ...(dateOfBirth !== undefined ? { dateOfBirth: dateOfBirth ? new Date(dateOfBirth) : null } : {}),
      ...(emp.kycStatus === KycStatus.NOT_STARTED ? { kycStatus: KycStatus.IN_PROGRESS } : {}),
    },
  });
  return sendSuccess(res, updated, "KYC profile, banking & statutory details saved");
});

// ==============================================================================
// 6. UPLOAD KYC DOCUMENT (With UIDAI Masking & Automatic Expiry Reminders!)
// ==============================================================================
export const createUsersDocuments = asyncHandler(async (req, res) => {
  const userId = req.params.userId;
  const reviewer = isKycReviewer(req);
  if (!reviewer && req.user!.sub !== userId) throw new AppError(403, "Access denied");
  if (!req.file) throw new AppError(400, "Document file (PDF or image) is required");

  const parsed = z.object({
    docType: z.nativeEnum(EmployeeDocType).default(EmployeeDocType.PAN),
    title: z.string().min(2),
    docNumberMasked: z.string().optional().nullable(),
    issueDate: z.string().optional().nullable(),
    expiryDate: z.string().optional().nullable(),
  }).parse(req.body);

  const emp = await ensureKycEmployeeProfile(req.tenantDb, userId);
  const autoVerify = Boolean(req.user!.isSuperAdmin);
  const safeDocNum = parsed.docType === EmployeeDocType.AADHAAR
    ? maskGovIdNumber(parsed.docNumberMasked)
    : parsed.docNumberMasked?.trim() || null;

  const doc = await req.tenantDb.employeeDocument.create({
    data: {
      employeeId: emp.id,
      docType: parsed.docType,
      title: parsed.title.trim(),
      docNumberMasked: safeDocNum,
      fileUrl: toPublicUploadUrl("hr-docs", req.file.filename),
      issueDate: parsed.issueDate ? new Date(parsed.issueDate) : null,
      expiryDate: parsed.expiryDate ? new Date(parsed.expiryDate) : null,
      verificationStatus: autoVerify ? DocVerificationStatus.VERIFIED : DocVerificationStatus.PENDING,
      verifiedById: autoVerify ? req.user!.sub : null,
      verifiedAt: autoVerify ? new Date() : null,
    },
  });

  if (emp.kycStatus === KycStatus.NOT_STARTED || emp.kycStatus === KycStatus.REJECTED) {
    await req.tenantDb.employeeProfile.update({
      where: { id: emp.id },
      data: { kycStatus: KycStatus.IN_PROGRESS },
    });
  }

  // Schedule automated 30 / 15 / 7 / 1 / 0 day expiry alert for Passport, DL, Police Verification, etc.
  if (doc.expiryDate) {
    await upsertReminderTracker(req.tenantDb, {
      reminderType: ReminderType.CUSTOM,
      customTypeLabel: "KYC_DOCUMENT_EXPIRY",
      entityType: "EmployeeDocument",
      entityId: doc.id,
      branchId: emp.branchId,
      subBranchId: emp.subBranchId,
      ownerUserId: userId,
      title: `KYC Document Expiring: ${doc.title} (${emp.employeeCode})`,
      targetDate: doc.expiryDate,
      channels: [ReminderChannel.EMAIL, ReminderChannel.IN_APP],
      scheduleOffsets: [30, 15, 7, 1, 0],
      overdueRepeatDays: 7,
    });
  }

  return sendSuccess(res, doc, autoVerify ? "Document uploaded & verified" : "Document uploaded (pending Admin review)", 201);
});

// ==============================================================================
// 7. USER SUBMITS KYC FOR ADMIN / SUPERADMIN VERIFICATION
// ==============================================================================
export const submitUsers = asyncHandler(async (req, res) => {
  const userId = req.params.userId;
  if (!isKycReviewer(req) && req.user!.sub !== userId) throw new AppError(403, "Access denied");

  const emp = await ensureKycEmployeeProfile(req.tenantDb, userId);
  const [user, docs] = await Promise.all([
    req.tenantDb.tenantUserRef.findUnique({ where: { id: userId } }),
    req.tenantDb.employeeDocument.findMany({ where: { employeeId: emp.id } }),
  ]);

  if (!emp.kycConsentAcceptedAt) {
    throw new AppError(400, "Please accept the DPDP Privacy & KYC Consent before submitting");
  }
  if (!user?.emailVerifiedAt || !user?.phoneVerifiedAt) {
    throw new AppError(400, "Please verify both your Email OTP and Mobile SMS OTP before submitting KYC");
  }
  if (docs.filter((d) => d.verificationStatus !== "REJECTED").length === 0) {
    throw new AppError(400, "Upload at least one identity document before submitting KYC");
  }

  const updated = await req.tenantDb.employeeProfile.update({
    where: { id: emp.id },
    data: {
      kycStatus: KycStatus.SUBMITTED,
      kycSubmittedAt: new Date(),
      kycRejectionReason: null,
    },
  });

  await logActivity(req.tenantDb, {
    userId: req.user!.sub,
    moduleCode: "HR",
    action: "KYC_SUBMITTED",
    entityType: "EmployeeProfile",
    entityId: emp.id,
    description: `${user.fullName} (${emp.employeeCode}) submitted KYC for Admin/SuperAdmin verification`,
  });

  return sendSuccess(res, updated, "KYC submitted for Admin / Super Admin verification!");
});

// ==============================================================================
// 8. ADMIN & SUPERADMIN KYC VERIFICATION QUEUE + DOCUMENT & FULL-KYC REVIEW
// ==============================================================================
export const listQueue = asyncHandler(async (req, res) => {
  const [users, settings] = await Promise.all([
    req.tenantDb.tenantUserRef.findMany({
      where: { linkedClientId: null, isActive: true },
      include: {
        employeeProfile: {
          include: {
            branch: { select: { id: true, name: true, branchCode: true } },
            department: { select: { name: true } },
            designation: { select: { title: true } },
            kycVerifiedBy: { select: { id: true, fullName: true } },
            documents: { orderBy: { createdAt: "desc" } },
          },
        },
      },
      orderBy: [{ fullName: "asc" }],
    }),
    req.tenantDb.companyGeneralSetting.findFirst({ select: { kycPayoutPolicy: true } }),
  ]);

  const rows = users.map((u) => {
    const emp = u.employeeProfile;
    const docs = emp?.documents ?? [];
    const checklist = computeKycChecklist({
      user: { emailVerifiedAt: u.emailVerifiedAt, phoneVerifiedAt: u.phoneVerifiedAt },
      emp,
      documents: docs,
      pendingPoliciesCount: 0,
      pendingLettersCount: 0,
    });
    return {
      userId: u.id,
      fullName: u.fullName,
      email: u.email,
      phone: u.phone,
      avatarUrl: u.avatarUrl,
      isSuperAdmin: u.isSuperAdmin,
      emailVerifiedAt: u.emailVerifiedAt,
      phoneVerifiedAt: u.phoneVerifiedAt,
      employeeId: emp?.id ?? null,
      employeeCode: emp?.employeeCode ?? null,
      branchName: emp?.branch?.name ?? "Company Wide",
      designation: emp?.designation?.title ?? (u.isSuperAdmin ? "Super Admin" : "Team Member"),
      kycStatus: emp?.kycStatus ?? KycStatus.NOT_STARTED,
      kycSubmittedAt: emp?.kycSubmittedAt ?? null,
      kycVerifiedAt: emp?.kycVerifiedAt ?? null,
      kycVerifiedBy: emp?.kycVerifiedBy ?? null,
      kycRejectionReason: emp?.kycRejectionReason ?? null,
      kycSelfieUrl: emp?.kycSelfieUrl ?? null,
      bankVerified: emp?.bankVerified ?? false,
      bgvStatus: emp?.bgvStatus ?? "PENDING",
      panNumber: emp?.panNumber ?? null,
      aadhaarMasked: emp?.aadhaarMasked ?? null,
      bankName: emp?.bankName ?? null,
      bankAccountNo: emp?.bankAccountNo ?? null,
      bankIfsc: emp?.bankIfsc ?? null,
      score: checklist.score,
      pendingDocsCount: docs.filter((d) => d.verificationStatus === "PENDING").length,
      verifiedDocsCount: docs.filter((d) => d.verificationStatus === "VERIFIED").length,
      rejectedDocsCount: docs.filter((d) => d.verificationStatus === "REJECTED").length,
      totalDocsCount: docs.length,
      documents: docs,
    };
  });

  const p = parsePagination(req, { defaultLimit: 15 });
  const kycStatusFilter = String(req.query.kycStatus || "").toUpperCase();
  const q = p.search.toLowerCase();

  const priorityRank: Record<string, number> = { SUBMITTED: 0, REJECTED: 1, IN_PROGRESS: 2, NOT_STARTED: 3, VERIFIED: 4 };
  rows.sort((a, b) => (priorityRank[a.kycStatus] ?? 5) - (priorityRank[b.kycStatus] ?? 5));

  const filtered = rows.filter((r) => {
    if (kycStatusFilter && r.kycStatus !== kycStatusFilter) return false;
    if (q) {
      const hay = `${r.fullName} ${r.email} ${r.phone || ""} ${r.employeeCode || ""} ${r.panNumber || ""} ${r.branchName} ${r.designation}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const { items: pageRows, total } = paginateArray(filtered, p);

  return sendSuccess(
    res,
    {
      kycPayoutPolicy: settings?.kycPayoutPolicy ?? "HARD_BLOCK",
      summary: {
        total: rows.length,
        verified: rows.filter((r) => r.kycStatus === "VERIFIED").length,
        submitted: rows.filter((r) => r.kycStatus === "SUBMITTED").length,
        pendingDocs: rows.reduce((s, r) => s + r.pendingDocsCount, 0),
        incomplete: rows.filter((r) => r.kycStatus !== "VERIFIED").length,
      },
      rows: pageRows,
    },
    "Success",
    200,
    buildPaginationMeta(total, p)
  );
});

export const reviewDocuments = asyncHandler(async (req, res) => {
  if (req.body.verificationStatus === "REJECTED" && (!req.body.rejectionReason || req.body.rejectionReason.trim().length < 3)) {
    throw new AppError(400, "Please provide a clear rejection reason (min 3 characters)");
  }

  const doc = await req.tenantDb.employeeDocument.findUnique({
    where: { id: req.params.docId },
    include: { employee: { include: { user: { select: { id: true, fullName: true, email: true, phone: true } } } } },
  });
  if (!doc) throw new AppError(404, "KYC document not found");

  const updated = await req.tenantDb.employeeDocument.update({
    where: { id: doc.id },
    data: {
      verificationStatus: req.body.verificationStatus as DocVerificationStatus,
      verifiedById: req.user!.sub,
      verifiedAt: new Date(),
      rejectionReason: req.body.verificationStatus === "REJECTED" ? req.body.rejectionReason!.trim() : null,
    },
  });

  if (req.body.verificationStatus === "REJECTED") {
    void dispatchMultiChannelMessage(req.tenantDb, {
      branchId: doc.employee.branchId,
      purpose: EmailPurpose.DEFAULT,
      toEmail: doc.employee.user.email,
      toPhone: doc.employee.user.phone,
      recipientName: doc.employee.user.fullName,
      subject: `KYC Document Re-upload Needed: ${doc.title}`,
      htmlBody: `<p>Dear ${doc.employee.user.fullName},</p><p>Your KYC document <strong>${doc.title}</strong> requires re-upload.</p><p><b>Reason:</b> ${req.body.rejectionReason!.trim()}</p><p>Please upload a clear copy from your Staff 360° → Documents &amp; KYC tab.</p>`,
      textBody: `KYC Document '${doc.title}' rejected. Reason: ${req.body.rejectionReason!.trim()}. Please re-upload in your profile.`,
      templateCode: "KYC_DOC_REJECTED",
      entityType: "EmployeeDocument",
      entityId: doc.id,
      sentByUserId: req.user!.sub,
    });
  }

  return sendSuccess(res, updated, `Document marked ${req.body.verificationStatus.toLowerCase()}`);
});

export const reviewUsers = asyncHandler(async (req, res) => {
  const userId = req.params.userId;
  if (req.body.decision === "REJECTED" && (!req.body.rejectionReason || req.body.rejectionReason.trim().length < 3)) {
    throw new AppError(400, "Rejection reason is required when rejecting KYC");
  }

  const emp = await ensureKycEmployeeProfile(req.tenantDb, userId);
  const user = await req.tenantDb.tenantUserRef.findUnique({ where: { id: userId } });
  if (!user) throw new AppError(404, "User not found");

  const now = new Date();
  const isApproved = req.body.decision === "VERIFIED";

  const updated = await req.tenantDb.$transaction(async (tx) => {
    if (isApproved && req.body.verifyAllPendingDocs) {
      await tx.employeeDocument.updateMany({
        where: { employeeId: emp.id, verificationStatus: DocVerificationStatus.PENDING },
        data: { verificationStatus: DocVerificationStatus.VERIFIED, verifiedById: req.user!.sub, verifiedAt: now, rejectionReason: null },
      });
    }
    return tx.employeeProfile.update({
      where: { id: emp.id },
      data: {
        kycStatus: isApproved ? KycStatus.VERIFIED : KycStatus.REJECTED,
        kycVerifiedAt: isApproved ? now : null,
        kycVerifiedById: req.user!.sub,
        kycRejectionReason: isApproved ? null : req.body.rejectionReason!.trim(),
        ...(req.body.bankVerified !== undefined ? { bankVerified: req.body.bankVerified, bankVerifiedAt: req.body.bankVerified ? now : null } : isApproved ? { bankVerified: true, bankVerifiedAt: now } : {}),
        ...(req.body.bgvStatus ? { bgvStatus: req.body.bgvStatus } : {}),
        ...(req.body.bgvNotes !== undefined ? { bgvNotes: req.body.bgvNotes || null } : {}),
      },
    });
  });

  await logActivity(req.tenantDb, {
    userId: req.user!.sub,
    moduleCode: "HR",
    action: isApproved ? "KYC_VERIFIED" : "KYC_REJECTED",
    entityType: "EmployeeProfile",
    entityId: emp.id,
    description: `${isApproved ? "Verified" : "Rejected"} full KYC for ${user.fullName} (${emp.employeeCode})`,
  });

  void dispatchMultiChannelMessage(req.tenantDb, {
    branchId: emp.branchId,
    purpose: EmailPurpose.DEFAULT,
    toEmail: user.email,
    toPhone: user.phone,
    recipientName: user.fullName,
    subject: isApproved ? "Your Team KYC Has Been Verified!" : "Action Required: Your Team KYC Needs Revision",
    htmlBody: isApproved
      ? `<p>Dear ${user.fullName},</p><p>Congratulations! Your Team KYC (${emp.employeeCode}) has been verified by Admin. You are cleared for payroll &amp; commission payouts.</p>`
      : `<p>Dear ${user.fullName},</p><p>Your KYC submission needs updates before approval.</p><p><b>Remarks:</b> ${req.body.rejectionReason!.trim()}</p><p>Please update your documents on your Staff 360° profile.</p>`,
    textBody: isApproved
      ? `Your Team KYC (${emp.employeeCode}) is now VERIFIED!`
      : `KYC revision required: ${req.body.rejectionReason!.trim()}`,
    templateCode: isApproved ? "KYC_APPROVED" : "KYC_REJECTED",
    entityType: "EmployeeProfile",
    entityId: emp.id,
    sentByUserId: req.user!.sub,
  });

  return sendSuccess(res, updated, isApproved ? "Full Team KYC verified & approved!" : "KYC rejected & employee notified");
});

// ==============================================================================
// 9. UNIFIED USER DOCUMENTS LOCKER (ID Cards, Letters, Certificates, KYC, Policies, Payslips, Tax, F&F!)
// ==============================================================================
export const getUsersDocumentsVault = asyncHandler(async (req, res) => {
  const userId = req.params.userId;
  const reviewer = isKycReviewer(req);
  if (!reviewer && req.user!.sub !== userId) throw new AppError(403, "Access denied");

  const user = await req.tenantDb.tenantUserRef.findUnique({
    where: { id: userId },
    include: {
      employeeProfile: {
        include: {
          documents: { include: { verifiedBy: { select: { fullName: true } } }, orderBy: { createdAt: "desc" } },
          idCards: { orderBy: { versionNo: "desc" } },
          payslips: { orderBy: { payslipNo: "desc" }, take: 36 },
          policyAcknowledgments: { include: { policy: { select: { id: true, policyCode: true, title: true, category: true, versionNo: true, attachmentUrl: true } } }, orderBy: { acknowledgedAt: "desc" } },
          taxDeclarations: { orderBy: { financialYear: "desc" } },
          fnfSettlements: { orderBy: { createdAt: "desc" } },
        },
      },
    },
  });
  if (!user) throw new AppError(404, "User not found");

  const emp = user.employeeProfile;
  const recipientIds = [userId, ...(emp ? [emp.id] : [])];

  const [officialLetters, activePolicies, matchingCertificates] = await Promise.all([
    req.tenantDb.officialLetter.findMany({
      where: { recipientId: { in: recipientIds } },
      orderBy: { issuedDate: "desc" },
    }),
    req.tenantDb.hrPolicy.findMany({
      where: { isActive: true },
      orderBy: [{ requiresAcknowledgment: "desc" }, { title: "asc" }],
    }),
    req.tenantDb.clientCertificate.findMany({
      where: { recipientName: { contains: user.fullName } },
      orderBy: { issuedDate: "desc" },
      take: 25,
    }),
  ]);

  const ackMap = new Map((emp?.policyAcknowledgments ?? []).map((a) => [a.policyId, a]));
  const policies = activePolicies.map((p) => {
    const ack = ackMap.get(p.id);
    return {
      id: p.id,
      policyCode: p.policyCode,
      title: p.title,
      category: p.category,
      versionNo: p.versionNo,
      attachmentUrl: p.attachmentUrl,
      requiresAcknowledgment: p.requiresAcknowledgment,
      effectiveFrom: p.effectiveFrom,
      acknowledgedAt: ack?.acknowledgedAt ?? null,
    };
  });

  const kycDocs = emp?.documents ?? [];
  const totalDocumentsCount =
    kycDocs.length +
    (emp?.idCards.length ?? 0) +
    officialLetters.length +
    matchingCertificates.length +
    (emp?.payslips.length ?? 0) +
    (emp?.taxDeclarations.length ?? 0) +
    (emp?.fnfSettlements.length ?? 0);

  return sendSuccess(res, {
    totalDocumentsCount,
    kycDocuments: kycDocs,
    idCards: emp?.idCards ?? [],
    officialLetters,
    certificates: matchingCertificates,
    policies,
    payslips: emp?.payslips ?? [],
    taxDeclarations: emp?.taxDeclarations ?? [],
    fnfSettlements: emp?.fnfSettlements ?? [],
  });
});

// Digital Click-to-Sign Acceptance of Appointment Letter / Offer Letter / Official Letter
export const acceptLetters = asyncHandler(async (req, res) => {
  const letter = await req.tenantDb.officialLetter.findUnique({ where: { id: req.params.letterId } });
  if (!letter) throw new AppError(404, "Official letter not found");

  const emp = await req.tenantDb.employeeProfile.findUnique({ where: { userId: req.user!.sub }, select: { id: true } });
  const allowedIds = [req.user!.sub, ...(emp ? [emp.id] : [])];
  if (!isKycReviewer(req) && !allowedIds.includes(letter.recipientId)) {
    throw new AppError(403, "You can only sign your own official letters");
  }

  const ip = String(req.headers["x-forwarded-for"] || req.ip || "").slice(0, 80);
  const updated = await req.tenantDb.officialLetter.update({
    where: { id: letter.id },
    data: { acceptedAt: new Date(), acceptedIp: ip },
  });
  return sendSuccess(res, updated, `${letter.letterType.replaceAll("_", " ")} digitally accepted & timestamped`);
});

// Digital Click-to-Sign Acceptance of NDA / POSH / IT Policy
export const acknowledgePolicies = asyncHandler(async (req, res) => {
  const emp = await ensureKycEmployeeProfile(req.tenantDb, req.user!.sub);
  const ip = String(req.headers["x-forwarded-for"] || req.ip || "").slice(0, 80);
  const ua = String(req.headers["user-agent"] || "").slice(0, 180);

  const ack = await req.tenantDb.policyAcknowledgment.upsert({
    where: { policyId_employeeId: { policyId: req.params.policyId, employeeId: emp.id } },
    update: { acknowledgedAt: new Date(), ipAddress: ip, deviceInfo: ua },
    create: { policyId: req.params.policyId, employeeId: emp.id, ipAddress: ip, deviceInfo: ua },
  });
  return sendSuccess(res, ack, "Policy acknowledged & signed");
});
