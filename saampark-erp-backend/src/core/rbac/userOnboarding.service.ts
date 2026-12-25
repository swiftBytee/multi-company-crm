import {
  ApprovalStatus,
  DocVerificationStatus,
  EmailPurpose,
  EmployeeCategory,
  EmployeeDocType,
  EmploymentType,
  KycStatus,
  Prisma,
  PrismaClient,
  TeamProfileStatus,
  WorkMode,
} from "@prisma/client";
import { env } from "../../config/env";
import { AppError } from "../../shared/errors";
import { decryptSecret, generatePortalPassword } from "../../shared/crypto";
import { getFinancialYear } from "../../shared/date";
import { nextDocumentNumber } from "../../shared/finance";
import { dispatchTenantEmail } from "../../shared/mailer";

export const USER_CREATE_ACTION_CODE = "USER_CREATE";

export interface UserOnboardingPayloadSnapshot {
  fullName: string;
  email: string;
  phone: string;
  dateOfBirth: string | null;
  masterRoleId: string;
  roleSlug: string;
  roleName: string;
  branchId: string;
  branchName: string;
  subBranchId: string | null;
  subBranchName: string | null;
  employeeId: string;
  employeeCode: string;
  employeeCategory: string;
  employmentType: string;
  workMode: string;
  dateOfJoining: string;
  panNumber: string;
  aadhaarMasked: string;
  bankName: string;
  bankBranchName: string | null;
  bankAccountHolderName: string;
  bankAccountNoMasked: string;
  bankIfsc: string;
  encryptedTempPassword: string;
  documents: Array<{ docType: string; title: string; fileUrl: string }>;
}

export function sanitizeOnboardingSnapshot(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const copy = { ...(raw as Record<string, unknown>) };
  delete copy.encryptedTempPassword;
  return copy;
}

export function maskAccountNo(acc: string): string {
  const clean = acc.replace(/\s+/g, "");
  if (clean.length <= 4) return clean;
  return `${"X".repeat(Math.max(4, clean.length - 4))}${clean.slice(-4)}`;
}

export function formatMaskedAadhaar(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 4) return `XXXX-XXXX-${digits}`;
  if (digits.length === 12) return `XXXX-XXXX-${digits.slice(-4)}`;
  throw new AppError(400, "Enter valid last 4 digits (or 12 digits) of Aadhaar", "INVALID_AADHAAR");
}

export function buildTenantAppUrl(tenantDomain: string, path = "/login"): string {
  const cleanDomain = (tenantDomain || env.DEFAULT_TENANT_DOMAIN).replace(/^https?:\/\//i, "").replace(/\/.*$/, "").trim();
  const isLocal = cleanDomain.startsWith("localhost") || cleanDomain.startsWith("127.0.0.1");
  return `${isLocal ? "http" : "https"}://${cleanDomain}${path.startsWith("/") ? path : `/${path}`}`;
}

export async function ensureUserCreateApprovalRule(db: PrismaClient) {
  return db.approvalRule.upsert({
    where: { actionCode: USER_CREATE_ACTION_CODE },
    update: {},
    create: { actionCode: USER_CREATE_ACTION_CODE, label: "New User Creation & KYC Onboarding", requiresSuperAdmin: true, isActive: true },
  });
}

export async function provisionUserInGroupControlPlane(input: {
  companyId: string;
  masterRoleId: string;
  roleSlug: string;
  fullName: string;
  email: string;
  phone: string;
  dateOfBirth?: string | null;
  password: string;
  canAccessGroupPanel?: boolean;
}): Promise<{
  user: { id: string; fullName: string; email: string; phone?: string | null; isSuperAdmin: boolean };
  role: { id: string; name: string; slug: string };
}> {
  if (!input.companyId || input.companyId === "dev-local-tech") {
    throw new AppError(502, "Group Control Plane API is not connected (offline dev-local-tech mode). Connect GROUP_API_URL to provision login credentials.", "GROUP_API_UNAVAILABLE");
  }

  let resp: Response;
  try {
    resp = await fetch(`${env.GROUP_API_URL}/api/users/internal/company-create`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-internal-sso-secret": env.INTERNAL_SSO_SECRET },
      body: JSON.stringify({
        companyId: input.companyId,
        masterRoleId: input.masterRoleId,
        roleSlug: input.roleSlug,
        fullName: input.fullName,
        email: input.email,
        phone: input.phone,
        dateOfBirth: input.dateOfBirth || null,
        password: input.password,
        canAccessGroupPanel: Boolean(input.canAccessGroupPanel ?? false),
      }),
    });
  } catch (err) {
    throw new AppError(502, `Unable to reach Saampark Group Control Plane (${err instanceof Error ? err.message : "network error"})`, "GROUP_API_UNREACHABLE");
  }

  const json = (await resp.json().catch(() => null)) as {
    success?: boolean;
    message?: string;
    data?: {
      user: { id: string; fullName: string; email: string; phone?: string | null; isSuperAdmin: boolean };
      role: { id: string; name: string; slug: string };
    };
  } | null;

  if (!resp.ok || !json?.success || !json.data?.user?.id) {
    throw new AppError(resp.status >= 400 && resp.status < 500 ? resp.status : 502, json?.message || "Failed to provision user credentials in Group Control Plane", "GROUP_USER_CREATE_FAILED");
  }
  return json.data;
}

export async function syncUsersFromGroupControlPlane(db: PrismaClient, companyId?: string) {
  if (!companyId || companyId === "dev-local-tech") return { synced: 0, skipped: true };
  const resp = await fetch(`${env.GROUP_API_URL}/api/users/internal/by-company/${encodeURIComponent(companyId)}`, {
    headers: { "x-internal-sso-secret": env.INTERNAL_SSO_SECRET },
  }).catch(() => null);
  if (!resp || !resp.ok) return { synced: 0, skipped: true };
  const json = (await resp.json().catch(() => null)) as {
    success?: boolean;
    data?: Array<{ id: string; fullName: string; email: string; phone?: string | null; dateOfBirth?: string | null; avatarUrl?: string | null; isSuperAdmin: boolean; isActive: boolean }>;
  } | null;
  let synced = 0;
  for (const u of json?.data ?? []) {
    if (!u.id || !u.email) continue;
    await db.tenantUserRef.upsert({
      where: { masterUserId: u.id },
      update: {
        fullName: u.fullName,
        email: u.email.toLowerCase(),
        phone: u.phone ?? null,
        ...(u.dateOfBirth ? { dateOfBirth: new Date(u.dateOfBirth) } : {}),
        ...(u.avatarUrl ? { avatarUrl: u.avatarUrl } : {}),
        isSuperAdmin: Boolean(u.isSuperAdmin),
        isActive: Boolean(u.isActive),
      },
      create: {
        masterUserId: u.id,
        fullName: u.fullName,
        email: u.email.toLowerCase(),
        phone: u.phone ?? null,
        dateOfBirth: u.dateOfBirth ? new Date(u.dateOfBirth) : null,
        avatarUrl: u.avatarUrl ?? null,
        isSuperAdmin: Boolean(u.isSuperAdmin),
        isActive: Boolean(u.isActive),
      },
    });
    synced += 1;
  }
  return { synced, skipped: false };
}

export async function notifySuperAdminsOfUserRequest(
  db: PrismaClient,
  input: {
    tenantDomain: string;
    companyName: string;
    approvalRequestId: string;
    requestedByName: string;
    requestedByEmail: string;
    snapshot: UserOnboardingPayloadSnapshot;
    isResubmission?: boolean;
  }
) {
  const superAdmins = await db.tenantUserRef.findMany({ where: { isSuperAdmin: true, isActive: true }, select: { email: true, fullName: true } });
  const recipients = new Map<string, string>();
  for (const sa of superAdmins) if (sa.email) recipients.set(sa.email.toLowerCase(), sa.fullName);
  if (recipients.size === 0) {
    const settings = await db.companyGeneralSetting.findFirst({ select: { primaryEmail: true, companyName: true } });
    if (settings?.primaryEmail) recipients.set(settings.primaryEmail.toLowerCase(), settings.companyName || "Super Admin");
  }
  const approvalsUrl = buildTenantAppUrl(input.tenantDomain, "/approvals");
  const s = input.snapshot;
  const tag = input.isResubmission ? "Resubmitted" : "New";
  const html = `
    <div style="font-family:Segoe UI,Arial,sans-serif;max-width:620px;margin:0 auto;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;">
      <div style="background:#0A1128;color:#ffffff;padding:18px 22px;">
        <div style="font-size:11px;letter-spacing:1px;text-transform:uppercase;color:#93c5fd;font-weight:700;">Super Admin Approval Alert</div>
        <h2 style="margin:6px 0 0;font-size:18px;">${tag} User Creation &amp; KYC Approval Required</h2>
      </div>
      <div style="padding:20px 22px;font-size:13px;color:#1e293b;line-height:1.55;">
        <p style="margin-top:0;"><strong>${input.requestedByName}</strong> (${input.requestedByEmail}) has ${input.isResubmission ? "resubmitted" : "submitted"} a new user onboarding request in <strong>${input.companyName}</strong> with mandatory KYC documents attached.</p>
        <table style="width:100%;border-collapse:collapse;margin:14px 0;font-size:12.5px;">
          <tr><td style="padding:6px 8px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:700;width:36%;">Full Name</td><td style="padding:6px 8px;border:1px solid #e2e8f0;">${s.fullName}</td></tr>
          <tr><td style="padding:6px 8px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:700;">Email / Phone / DOB</td><td style="padding:6px 8px;border:1px solid #e2e8f0;">${s.email} • ${s.phone}${s.dateOfBirth ? ` • DOB: ${s.dateOfBirth}` : ""}</td></tr>
          <tr><td style="padding:6px 8px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:700;">Requested Role</td><td style="padding:6px 8px;border:1px solid #e2e8f0;"><strong>${s.roleName}</strong> (${s.roleSlug})</td></tr>
          <tr><td style="padding:6px 8px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:700;">Branch Scope</td><td style="padding:6px 8px;border:1px solid #e2e8f0;">${s.branchName}${s.subBranchName ? ` → ${s.subBranchName}` : ""}</td></tr>
          <tr><td style="padding:6px 8px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:700;">KYC IDs</td><td style="padding:6px 8px;border:1px solid #e2e8f0;">PAN: <strong>${s.panNumber}</strong> • Aadhaar: <strong>${s.aadhaarMasked}</strong></td></tr>
          <tr><td style="padding:6px 8px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:700;">Bank Details</td><td style="padding:6px 8px;border:1px solid #e2e8f0;">${s.bankName} (${s.bankIfsc}) • A/c ${s.bankAccountNoMasked}</td></tr>
          <tr><td style="padding:6px 8px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:700;">KYC Proofs</td><td style="padding:6px 8px;border:1px solid #e2e8f0;">${s.documents.map((d) => d.docType).join(", ")}</td></tr>
        </table>
        <a href="${approvalsUrl}" style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:6px;font-weight:700;">Review KYC &amp; Approve in ERP</a>
      </div>
    </div>`;
  for (const [to, recipientName] of recipients.entries()) {
    await dispatchTenantEmail(db, {
      branchId: s.branchId,
      subBranchId: s.subBranchId,
      purpose: EmailPurpose.HR_PAYROLL,
      to,
      recipientName,
      subject: `[Action Required] ${tag} User Approval: ${s.fullName} (${s.roleName}) — ${input.companyName}`,
      html,
      templateCode: "USER_CREATE_SUPERADMIN_ALERT",
      entityType: "ApprovalRequest",
      entityId: input.approvalRequestId,
    }).catch(() => null);
  }
}

export async function sendUserWelcomeEmail(
  db: PrismaClient,
  input: {
    tenantDomain: string;
    companyName: string;
    branchId: string;
    subBranchId: string | null;
    fullName: string;
    email: string;
    roleName: string;
    employeeCode: string;
    tempPassword: string;
    entityId: string;
    sentByUserId: string;
  }
) {
  const loginUrl = buildTenantAppUrl(input.tenantDomain, "/login");
  const html = `
    <div style="font-family:Segoe UI,Arial,sans-serif;max-width:600px;margin:0 auto;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;">
      <div style="background:#0A1128;color:#ffffff;padding:18px 22px;">
        <div style="font-size:11px;letter-spacing:1px;text-transform:uppercase;color:#34d399;font-weight:700;">Account Activated</div>
        <h2 style="margin:6px 0 0;font-size:18px;">Welcome to ${input.companyName} ERP</h2>
      </div>
      <div style="padding:20px 22px;font-size:13px;color:#1e293b;line-height:1.55;">
        <p style="margin-top:0;">Hi <strong>${input.fullName}</strong>,</p>
        <p>Your account and KYC onboarding for <strong>${input.companyName}</strong> have been approved and activated.</p>
        <table style="width:100%;border-collapse:collapse;margin:14px 0;font-size:12.5px;">
          <tr><td style="padding:6px 8px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:700;width:36%;">Direct Login URL</td><td style="padding:6px 8px;border:1px solid #e2e8f0;"><a href="${loginUrl}">${loginUrl}</a></td></tr>
          <tr><td style="padding:6px 8px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:700;">Login Email</td><td style="padding:6px 8px;border:1px solid #e2e8f0;"><strong>${input.email}</strong></td></tr>
          <tr><td style="padding:6px 8px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:700;">Temporary Password</td><td style="padding:6px 8px;border:1px solid #e2e8f0;"><code style="font-size:14px;font-weight:700;background:#f1f5f9;padding:2px 6px;border-radius:3px;">${input.tempPassword}</code></td></tr>
          <tr><td style="padding:6px 8px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:700;">Role &amp; Employee Code</td><td style="padding:6px 8px;border:1px solid #e2e8f0;">${input.roleName} • ${input.employeeCode}</td></tr>
        </table>
        <a href="${loginUrl}" style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:6px;font-weight:700;">Sign In Directly to ${input.companyName}</a>
      </div>
    </div>`;
  return dispatchTenantEmail(db, {
    branchId: input.branchId,
    subBranchId: input.subBranchId,
    purpose: EmailPurpose.HR_PAYROLL,
    to: input.email,
    recipientName: input.fullName,
    subject: `Welcome to ${input.companyName} ERP — Your Login Credentials (${input.roleName})`,
    html,
    templateCode: "USER_ONBOARDING_WELCOME",
    entityType: "TenantUserRef",
    entityId: input.entityId,
    sentByUserId: input.sentByUserId,
  }).catch(() => null);
}

export async function finalizeUserCreationApproval(
  db: PrismaClient,
  input: {
    approvalRequest: { id: string; entityId: string; requestedById: string; payloadSnapshot: Prisma.JsonValue };
    decision: "APPROVED" | "REJECTED";
    reviewerUserId: string;
    reviewerRemarks?: string | null;
    companyId: string;
    companyName: string;
    tenantDomain: string;
  }
) {
  const snapshot = input.approvalRequest.payloadSnapshot as unknown as UserOnboardingPayloadSnapshot | null;
  const tenantUser = await db.tenantUserRef.findUnique({ where: { id: input.approvalRequest.entityId }, include: { employeeProfile: true } });
  if (!tenantUser) throw new AppError(404, "Pending user draft not found");
  const requester = await db.tenantUserRef.findUnique({ where: { id: input.approvalRequest.requestedById }, select: { fullName: true, email: true } });

  if (input.decision === "REJECTED") {
    await db.tenantUserRef.update({ where: { id: tenantUser.id }, data: { isActive: false, profileStatus: TeamProfileStatus.INCOMPLETE } });
    if (tenantUser.employeeProfile) {
      await db.employeeProfile.update({
        where: { id: tenantUser.employeeProfile.id },
        data: { kycStatus: KycStatus.REJECTED, kycRejectionReason: input.reviewerRemarks || "Rejected by Super Admin during onboarding approval" },
      });
    }
    if (requester?.email && snapshot) {
      const rbacUrl = buildTenantAppUrl(input.tenantDomain, "/rbac");
      await dispatchTenantEmail(db, {
        branchId: snapshot.branchId,
        subBranchId: snapshot.subBranchId,
        purpose: EmailPurpose.HR_PAYROLL,
        to: requester.email,
        recipientName: requester.fullName,
        subject: `User Onboarding Rejected: ${snapshot.fullName} (${snapshot.roleName})`,
        html: `<p>Hi ${requester.fullName},</p><p>Your user creation request for <strong>${snapshot.fullName}</strong> (${snapshot.email}) was <strong>rejected</strong> by Super Admin.</p><p><strong>Remarks:</strong> ${input.reviewerRemarks || "No remarks provided."}</p><p>You can update their details or KYC documents and resubmit from <a href="${rbacUrl}">RBAC → Tenant Users</a>.</p>`,
        templateCode: "USER_CREATE_REJECTED",
        entityType: "ApprovalRequest",
        entityId: input.approvalRequest.id,
        sentByUserId: input.reviewerUserId,
      }).catch(() => null);
    }
    return { activated: false, userId: tenantUser.id };
  }

  if (!snapshot) throw new AppError(400, "Approval payload snapshot is missing required onboarding data");
  let tempPassword = generatePortalPassword(10);
  if (snapshot.encryptedTempPassword) {
    try { tempPassword = decryptSecret(snapshot.encryptedTempPassword); } catch { tempPassword = generatePortalPassword(10); }
  }

  const provisioned = await provisionUserInGroupControlPlane({
    companyId: input.companyId,
    masterRoleId: snapshot.masterRoleId,
    roleSlug: snapshot.roleSlug,
    fullName: snapshot.fullName,
    email: snapshot.email,
    phone: snapshot.phone,
    dateOfBirth: snapshot.dateOfBirth,
    password: tempPassword,
    canAccessGroupPanel: false,
  });

  const now = new Date();
  await db.tenantUserRef.update({
    where: { id: tenantUser.id },
    data: { masterUserId: provisioned.user.id, isActive: true, profileStatus: TeamProfileStatus.ACTIVE },
  });

  if (tenantUser.employeeProfile) {
    await db.employeeProfile.update({
      where: { id: tenantUser.employeeProfile.id },
      data: { kycStatus: KycStatus.VERIFIED, kycVerifiedAt: now, kycVerifiedById: input.reviewerUserId, kycRejectionReason: null, bankVerified: true, bankVerifiedAt: now },
    });
    await db.employeeDocument.updateMany({
      where: { employeeId: tenantUser.employeeProfile.id, verificationStatus: DocVerificationStatus.PENDING },
      data: { verificationStatus: DocVerificationStatus.VERIFIED, verifiedById: input.reviewerUserId, verifiedAt: now },
    });
  }

  await sendUserWelcomeEmail(db, {
    tenantDomain: input.tenantDomain,
    companyName: input.companyName,
    branchId: snapshot.branchId,
    subBranchId: snapshot.subBranchId,
    fullName: snapshot.fullName,
    email: snapshot.email,
    roleName: snapshot.roleName,
    employeeCode: snapshot.employeeCode,
    tempPassword,
    entityId: tenantUser.id,
    sentByUserId: input.reviewerUserId,
  });

  if (requester?.email) {
    await dispatchTenantEmail(db, {
      branchId: snapshot.branchId,
      subBranchId: snapshot.subBranchId,
      purpose: EmailPurpose.HR_PAYROLL,
      to: requester.email,
      recipientName: requester.fullName,
      subject: `User Approved & Activated: ${snapshot.fullName} (${snapshot.roleName})`,
      html: `<p>Hi ${requester.fullName},</p><p>Super Admin has <strong>approved</strong> your onboarding request for <strong>${snapshot.fullName}</strong> (${snapshot.email} • ${snapshot.roleName}).</p><p>Their KYC documents are verified and direct login credentials have been emailed to them.</p>`,
      templateCode: "USER_CREATE_APPROVED_ADMIN_NOTICE",
      entityType: "ApprovalRequest",
      entityId: input.approvalRequest.id,
      sentByUserId: input.reviewerUserId,
    }).catch(() => null);
  }
  return { activated: true, userId: tenantUser.id, masterUserId: provisioned.user.id };
}

export async function generateEmployeeCodeForBranch(db: PrismaClient, branchId: string): Promise<string> {
  return nextDocumentNumber(db, { docType: "EMPLOYEE", prefix: "EMP", financialYear: getFinancialYear(), branchId });
}

export const ALLOWED_ENUMS = { EmployeeCategory, EmploymentType, WorkMode, ApprovalStatus };
