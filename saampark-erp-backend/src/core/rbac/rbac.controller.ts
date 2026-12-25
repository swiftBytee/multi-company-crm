import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { parsePagination, sendPaginated } from "../../shared/pagination";
import { MODULE_CODES } from "../../config/constants";
import { env } from "../../config/env";
import { AppError } from "../../shared/errors";
import crypto from "crypto";
import { DocVerificationStatus, EmployeeCategory, EmployeeDocType, EmploymentType, KycStatus, Prisma, TeamProfileStatus, WorkMode } from "@prisma/client";
import { encryptSecret, generatePortalPassword } from "../../shared/crypto";
import { assertBranchAccess } from "../../shared/middleware/branchScope";
import { toPublicUploadUrl } from "../../shared/middleware/upload";
import { getPresetCatalog, getPresetMatrixForRole } from "./rolePresets";
import { USER_CREATE_ACTION_CODE, ensureUserCreateApprovalRule, formatMaskedAadhaar, generateEmployeeCodeForBranch, maskAccountNo, notifySuperAdminsOfUserRequest, provisionUserInGroupControlPlane, sendUserWelcomeEmail, syncUsersFromGroupControlPlane, type UserOnboardingPayloadSnapshot } from "./userOnboarding.service";

// Live active roles for this company (GLOBAL + COMPANY_SPECIFIC) from Group Control Plane
export const listRoles = asyncHandler(async (req, res) => {
  const companyId = req.tenantInfo?.id;
  if (!companyId || companyId === "dev-local-tech") {
    return sendSuccess(res, [], "Group API not connected in offline fallback");
  }
  const resp = await fetch(`${env.GROUP_API_URL}/api/roles/internal/by-company/${encodeURIComponent(companyId)}`, {
    headers: { "x-internal-sso-secret": env.INTERNAL_SSO_SECRET },
  });
  const json = (await resp.json().catch(() => null)) as { success?: boolean; data?: unknown; message?: string } | null;
  if (!resp.ok || !json?.success) {
    throw new AppError(resp.status || 502, json?.message || "Failed to fetch roles from Group Control Plane", "ROLE_SYNC_FAILED");
  }
  return sendSuccess(res, json.data, "Active company roles fetched");
});

export const listModules = asyncHandler(async (_req, res) => sendSuccess(res, MODULE_CODES));

export const listPresets = asyncHandler(async (_req, res) => {
  return sendSuccess(res, getPresetCatalog(), "Role permission presets fetched");
});

export const createPermissionsApplyPreset = asyncHandler(async (req, res) => {
  const masterRoleId = req.params.masterRoleId;
  const presetMatrix = getPresetMatrixForRole(req.body.roleSlug);
  const saved = await req.tenantDb.$transaction(
    presetMatrix.map((p) =>
      req.tenantDb.tenantRolePermission.upsert({
        where: { masterRoleId_moduleCode: { masterRoleId, moduleCode: p.moduleCode } },
        update: {
          canView: p.canView,
          canCreate: p.canCreate,
          canEdit: p.canEdit,
          canDelete: p.canDelete,
          canApprove: p.canApprove,
        },
        create: { masterRoleId, ...p },
      })
    )
  );
  return sendSuccess(res, saved, `Applied '${req.body.roleSlug}' preset across ${saved.length} modules`);
});

export const getPermissionsById = asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.tenantRolePermission.findMany({ where: { masterRoleId: req.params.masterRoleId } }));
});

export const upsertPermissions = asyncHandler(async (req, res) => {
  const masterRoleId = req.params.masterRoleId;
  const saved = await req.tenantDb.$transaction(
    req.body.permissions.map((p: { moduleCode: string; canView: boolean; canCreate: boolean; canEdit: boolean; canDelete: boolean; canApprove: boolean }) =>
      req.tenantDb.tenantRolePermission.upsert({
        where: { masterRoleId_moduleCode: { masterRoleId, moduleCode: p.moduleCode } },
        update: p,
        create: { masterRoleId, ...p },
      })
    )
  );
  return sendSuccess(res, saved, "Role permissions updated");
});

export const listUsers = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 15 });
  const where = p.search ? { OR: [{ fullName: { contains: p.search } }, { email: { contains: p.search } }] } : {};
  const [rows, total] = await Promise.all([
    req.tenantDb.tenantUserRef.findMany({
      where,
      include: {
        branchAccess: { include: { branch: { select: { id: true, branchCode: true, name: true } }, subBranch: { select: { id: true, subBranchCode: true, name: true } } }, orderBy: [{ isDefault: "desc" }] },
        employeeProfile: { select: { id: true, employeeCode: true, employeeCategory: true, workMode: true, branchId: true, subBranchId: true, dateOfBirth: true, kycStatus: true, kycRejectionReason: true, panNumber: true, aadhaarMasked: true, bankName: true, bankBranchName: true, bankAccountHolderName: true, bankIfsc: true, employmentType: true, departmentId: true, designationId: true, shiftId: true, dateOfJoining: true, documents: { select: { id: true, docType: true, title: true, fileUrl: true, verificationStatus: true } } } },
        partnerProfile: { select: { id: true, partnerCode: true } },
        _count: { select: { permissionOverrides: true } },
      },
      orderBy: { fullName: "asc" },
      skip: p.skip,
      take: p.take,
    }),
    req.tenantDb.tenantUserRef.count({ where }),
  ]);
  return sendPaginated(res, rows, total, p);
});

export const getUsersBranchAccess = asyncHandler(async (req, res) => {
  const rows = await req.tenantDb.userBranchAccess.findMany({
    where: { userId: req.params.userId },
    include: {
      branch: { select: { id: true, branchCode: true, name: true } },
      subBranch: { select: { id: true, subBranchCode: true, name: true } },
    },
    orderBy: [{ isDefault: "desc" }],
  });
  return sendSuccess(res, rows, "User branch access fetched");
});

export const upsertUsersBranchAccess = asyncHandler(async (req, res) => {
  const userId = req.params.userId;
  const user = await req.tenantDb.tenantUserRef.findUnique({ where: { id: userId } });
  if (!user) throw new AppError(404, "Tenant user not found");

  const dedupedMap = new Map<string, { branchId: string; subBranchId: string | null; isDefault: boolean }>();
  for (const raw of req.body.access as Array<{ branchId: string; subBranchId?: string | null; isDefault?: boolean }>) {
    const subId = raw.subBranchId || null;
    if (subId) {
      const sb = await req.tenantDb.subBranch.findUnique({ where: { id: subId }, select: { branchId: true } });
      if (!sb || sb.branchId !== raw.branchId) {
        throw new AppError(400, "Selected sub-branch does not belong to the chosen branch", "INVALID_SUB_BRANCH_SCOPE");
      }
    }
    const key = `${raw.branchId}:${subId ?? "ALL"}`;
    dedupedMap.set(key, { branchId: raw.branchId, subBranchId: subId, isDefault: Boolean(raw.isDefault) });
  }

  const normalized = Array.from(dedupedMap.values());
  if (normalized.length > 0) {
    let defaultSeen = false;
    for (const item of normalized) {
      if (item.isDefault && !defaultSeen) {
        defaultSeen = true;
      } else {
        item.isDefault = false;
      }
    }
    if (!defaultSeen) normalized[0].isDefault = true;
  }

  const saved = await req.tenantDb.$transaction(async (tx) => {
    await tx.userBranchAccess.deleteMany({ where: { userId } });
    for (const a of normalized) {
      await tx.userBranchAccess.create({
        data: {
          userId,
          branchId: a.branchId,
          subBranchId: a.subBranchId,
          scopeKey: `${a.branchId}:${a.subBranchId ?? "ALL"}`,
          isDefault: a.isDefault,
        },
      });
    }
    return tx.userBranchAccess.findMany({
      where: { userId },
      include: {
        branch: { select: { id: true, branchCode: true, name: true } },
        subBranch: { select: { id: true, subBranchCode: true, name: true } },
      },
      orderBy: [{ isDefault: "desc" }],
    });
  });
  return sendSuccess(res, saved, normalized.length === 0 ? "Cleared branch restrictions (Company-Wide access)" : `Saved ${normalized.length} branch access scope(s)`);
});

// Per-User Custom Permission Overrides (Tri-State: null = Inherit from Role, true = Grant, false = Revoke)
export const getUsersPermissionOverrides = asyncHandler(async (req, res) => {
  const rows = await req.tenantDb.tenantUserPermissionOverride.findMany({
    where: { userId: req.params.userId },
    orderBy: { moduleCode: "asc" },
  });
  return sendSuccess(res, rows, "User custom permission overrides fetched");
});

export const upsertUsersPermissionOverrides = asyncHandler(async (req, res) => {
  const userId = req.params.userId;
  const user = await req.tenantDb.tenantUserRef.findUnique({ where: { id: userId } });
  if (!user) throw new AppError(404, "Tenant user not found");

  const activeOverrides = (req.body.overrides as Array<{
    moduleCode: string;
    canView?: boolean | null;
    canCreate?: boolean | null;
    canEdit?: boolean | null;
    canDelete?: boolean | null;
    canApprove?: boolean | null;
  }>).filter(
    (o) =>
      o.canView !== null && o.canView !== undefined ||
      o.canCreate !== null && o.canCreate !== undefined ||
      o.canEdit !== null && o.canEdit !== undefined ||
      o.canDelete !== null && o.canDelete !== undefined ||
      o.canApprove !== null && o.canApprove !== undefined
  );

  const saved = await req.tenantDb.$transaction(async (tx) => {
    await tx.tenantUserPermissionOverride.deleteMany({ where: { userId } });
    for (const o of activeOverrides) {
      await tx.tenantUserPermissionOverride.create({
        data: {
          userId,
          moduleCode: o.moduleCode,
          canView: o.canView ?? null,
          canCreate: o.canCreate ?? null,
          canEdit: o.canEdit ?? null,
          canDelete: o.canDelete ?? null,
          canApprove: o.canApprove ?? null,
        },
      });
    }
    return tx.tenantUserPermissionOverride.findMany({
      where: { userId },
      orderBy: { moduleCode: "asc" },
    });
  });

  return sendSuccess(
    res,
    saved,
    saved.length === 0 ? "Cleared custom overrides (User inherits role preset)" : `Saved ${saved.length} custom module override(s)`
  );
});

export const listTeams = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 15 });
  const where = p.search ? { name: { contains: p.search } } : {};
  const [rows, total] = await Promise.all([
    req.tenantDb.team.findMany({ where, include: { members: { include: { user: { select: { id: true, fullName: true, email: true } } } } }, orderBy: { name: "asc" }, skip: p.skip, take: p.take }),
    req.tenantDb.team.count({ where }),
  ]);
  return sendPaginated(res, rows, total, p);
});

export const createTeams = asyncHandler(async (req, res) => {
  const team = await req.tenantDb.team.create({
    data: {
      branchId: req.body.branchId ?? null,
      name: req.body.name,
      description: req.body.description,
      members: req.body.memberIds?.length
        ? {
            create: req.body.memberIds.map((uid: string) => ({
              userId: uid,
              isLead: uid === req.body.leadUserId,
            })),
          }
        : undefined,
    },
    include: { members: true },
  });
  return sendSuccess(res, team, "Team created", 201);
});

const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;
type UploadedKycFields = { panDoc?: Express.Multer.File[]; aadhaarDoc?: Express.Multer.File[]; bankProofDoc?: Express.Multer.File[]; photoDoc?: Express.Multer.File[]; };

function parseEnumOrDefault<T extends Record<string, string>>(enumObj: T, raw: unknown, fallback: T[keyof T]): T[keyof T] {
  const val = String(raw || "").trim().toUpperCase();
  return (Object.values(enumObj).includes(val) ? val : fallback) as T[keyof T];
}

export const syncUsersFromGroup = asyncHandler(async (req, res) => {
  const result = await syncUsersFromGroupControlPlane(req.tenantDb, req.tenantInfo?.id);
  return sendSuccess(res, result, result.skipped ? "Group API offline" : `Synced ${result.synced} user(s) from Group Control Plane`);
});

export const createUserWithKyc = asyncHandler(async (req, res) => {
  const files = (req.files || {}) as UploadedKycFields;
  const fullName = String(req.body.fullName || "").trim();
  const email = String(req.body.email || "").trim().toLowerCase();
  const phone = String(req.body.phone || "").trim();
  const dateOfBirthRaw = String(req.body.dateOfBirth || "").trim();
  const dateOfBirth = dateOfBirthRaw ? new Date(dateOfBirthRaw) : null;
  const masterRoleId = String(req.body.masterRoleId || "").trim();
  const roleSlug = String(req.body.roleSlug || "").trim().toLowerCase();
  const roleName = String(req.body.roleName || roleSlug || "User").trim();
  const branchId = String(req.body.branchId || "").trim();
  const subBranchId = req.body.subBranchId ? String(req.body.subBranchId).trim() : null;
  const departmentId = req.body.departmentId ? String(req.body.departmentId).trim() : null;
  const designationId = req.body.designationId ? String(req.body.designationId).trim() : null;
  const shiftId = req.body.shiftId ? String(req.body.shiftId).trim() : null;
  const dateOfJoiningRaw = String(req.body.dateOfJoining || "").trim();
  const rawPassword = String(req.body.password || "").trim();

  if (fullName.length < 2) throw new AppError(400, "Full name is required (min 2 characters)");
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new AppError(400, "Valid email address is required");
  if (phone.length < 8) throw new AppError(400, "Valid phone number is required");
  if (!masterRoleId || !roleSlug) throw new AppError(400, "Role selection is required");
  if (!branchId) throw new AppError(400, "Branch selection is required");

  const isSuperAdmin = Boolean(req.user!.isSuperAdmin || req.user!.activeRoleSlug === "super-admin");
  if (!isSuperAdmin && roleSlug === "super-admin") throw new AppError(403, "Only Super Admin can assign the Super Admin role", "ROLE_ESCALATION_BLOCKED");
  await assertBranchAccess(req, branchId, subBranchId);

  const existingEmail = await req.tenantDb.tenantUserRef.findFirst({ where: { email } });
  if (existingEmail) {
    throw new AppError(409, existingEmail.masterUserId.startsWith("pending:") ? `An onboarding draft for ${email} already exists. Use Fix & Resubmit.` : `A user with email ${email} already exists in this company.`, "USER_EMAIL_EXISTS");
  }

  const panNumber = String(req.body.panNumber || "").trim().toUpperCase();
  const aadhaarRaw = String(req.body.aadhaarLast4 || req.body.aadhaarMasked || "").trim();
  const bankName = String(req.body.bankName || "").trim();
  const bankBranchName = req.body.bankBranchName ? String(req.body.bankBranchName).trim() : null;
  const bankAccountHolderName = String(req.body.bankAccountHolderName || fullName).trim();
  const bankAccountNo = String(req.body.bankAccountNo || "").trim();
  const bankIfsc = String(req.body.bankIfsc || "").trim().toUpperCase();

  if (!PAN_REGEX.test(panNumber)) throw new AppError(400, "Valid 10-character PAN number is mandatory (e.g. ABCDE1234F)", "INVALID_PAN");
  const aadhaarMasked = formatMaskedAadhaar(aadhaarRaw);
  if (bankName.length < 2) throw new AppError(400, "Bank name is mandatory for KYC", "INVALID_BANK");
  if (bankAccountNo.length < 6) throw new AppError(400, "Valid bank account number is mandatory for KYC", "INVALID_BANK_ACC");
  if (!IFSC_REGEX.test(bankIfsc)) throw new AppError(400, "Valid 11-character IFSC code is mandatory (e.g. HDFC0001234)", "INVALID_IFSC");

  const panFile = files.panDoc?.[0];
  const aadhaarFile = files.aadhaarDoc?.[0];
  const bankFile = files.bankProofDoc?.[0];
  const photoFile = files.photoDoc?.[0];
  if (!panFile) throw new AppError(400, "PAN Card proof upload is mandatory", "MISSING_PAN_DOC");
  if (!aadhaarFile) throw new AppError(400, "Aadhaar Card proof upload is mandatory", "MISSING_AADHAAR_DOC");
  if (!bankFile) throw new AppError(400, "Bank Passbook or Cancelled Cheque proof upload is mandatory", "MISSING_BANK_DOC");

  const branch = await req.tenantDb.branch.findUnique({ where: { id: branchId }, select: { id: true, name: true, branchCode: true } });
  if (!branch) throw new AppError(404, "Selected branch not found");
  const subBranch = subBranchId ? await req.tenantDb.subBranch.findUnique({ where: { id: subBranchId }, select: { id: true, name: true, subBranchCode: true } }) : null;

  const employeeCategory = parseEnumOrDefault(EmployeeCategory, req.body.employeeCategory, EmployeeCategory.FIXED_SALARY);
  const employmentType = parseEnumOrDefault(EmploymentType, req.body.employmentType, EmploymentType.FULL_TIME);
  const workMode = parseEnumOrDefault(WorkMode, req.body.workMode, WorkMode.OFFICE);
  const dateOfJoining = dateOfJoiningRaw ? new Date(dateOfJoiningRaw) : new Date();
  const tempPassword = rawPassword.length >= 6 ? rawPassword : generatePortalPassword(10);

  const panUrl = toPublicUploadUrl("hr-docs", panFile.filename);
  const aadhaarUrl = toPublicUploadUrl("hr-docs", aadhaarFile.filename);
  const bankUrl = toPublicUploadUrl("hr-docs", bankFile.filename);
  const photoUrl = photoFile ? toPublicUploadUrl("hr-docs", photoFile.filename) : null;

  const rule = await ensureUserCreateApprovalRule(req.tenantDb);
  const bypassApproval = isSuperAdmin || !rule.isActive;
  const employeeCode = await generateEmployeeCodeForBranch(req.tenantDb, branchId);
  const now = new Date();
  const companySettings = await req.tenantDb.companyGeneralSetting.findFirst({ select: { companyName: true } });
  const companyName = companySettings?.companyName || req.tenantInfo?.name || "Saampark ERP";

  const docsInput = [
    { docType: EmployeeDocType.PAN, title: "PAN Card Proof", docNumberMasked: panNumber, fileUrl: panUrl },
    { docType: EmployeeDocType.AADHAAR, title: "Aadhaar Card Proof", docNumberMasked: aadhaarMasked, fileUrl: aadhaarUrl },
    { docType: EmployeeDocType.CANCELLED_CHEQUE, title: "Bank Passbook / Cancelled Cheque", docNumberMasked: maskAccountNo(bankAccountNo), fileUrl: bankUrl },
    ...(photoUrl ? [{ docType: EmployeeDocType.PASSPORT_PHOTO, title: "Profile Photo", docNumberMasked: null, fileUrl: photoUrl }] : []),
  ];

  if (bypassApproval) {
    const provisioned = await provisionUserInGroupControlPlane({
      companyId: req.tenantInfo.id, masterRoleId, roleSlug, fullName, email, phone, dateOfBirth: dateOfBirthRaw || null, password: tempPassword, canAccessGroupPanel: false,
    });
    const created = await req.tenantDb.$transaction(async (tx) => {
      const tenantUser = await tx.tenantUserRef.create({
        data: { masterUserId: provisioned.user.id, fullName, email, phone, dateOfBirth, profileStatus: TeamProfileStatus.ACTIVE, avatarUrl: photoUrl, isSuperAdmin: roleSlug === "super-admin", isActive: true },
      });
      await tx.userBranchAccess.create({ data: { userId: tenantUser.id, branchId, subBranchId, scopeKey: `${branchId}:${subBranchId ?? "ALL"}`, isDefault: true } });
      const empProfile = await tx.employeeProfile.create({
        data: { userId: tenantUser.id, employeeCode, branchId, subBranchId, departmentId, designationId, shiftId, employeeCategory, employmentType, workMode, hasFixedSalary: employeeCategory !== EmployeeCategory.COMMISSION_BASED, hasCommission: employeeCategory !== EmployeeCategory.FIXED_SALARY, dateOfJoining, dateOfBirth, panNumber, aadhaarMasked, bankName, bankBranchName, bankAccountHolderName, bankAccountNo, bankIfsc, bankVerified: true, bankVerifiedAt: now, kycStatus: KycStatus.VERIFIED, kycSubmittedAt: now, kycVerifiedAt: now, kycVerifiedById: req.user!.sub },
      });
      await tx.employeeDocument.createMany({
        data: docsInput.map((d) => ({ employeeId: empProfile.id, docType: d.docType, title: d.title, docNumberMasked: d.docNumberMasked, fileUrl: d.fileUrl, verificationStatus: DocVerificationStatus.VERIFIED, verifiedById: req.user!.sub, verifiedAt: now })),
      });
      return { tenantUser, empProfile };
    });
    await sendUserWelcomeEmail(req.tenantDb, { tenantDomain: req.tenantDomain, companyName, branchId, subBranchId, fullName, email, roleName, employeeCode, tempPassword, entityId: created.tenantUser.id, sentByUserId: req.user!.sub });
    return sendSuccess(res, { mode: "ACTIVATED_IMMEDIATELY", user: created.tenantUser, employeeProfile: created.empProfile, temporaryPassword: tempPassword }, `User ${fullName} created, KYC verified & activated immediately (Super Admin Fast-Track).`, 201);
  }

  const pendingMasterId = `pending:${crypto.randomUUID()}`;
  const created = await req.tenantDb.$transaction(async (tx) => {
    const tenantUser = await tx.tenantUserRef.create({
      data: { masterUserId: pendingMasterId, fullName, email, phone, dateOfBirth, profileStatus: TeamProfileStatus.PENDING_APPROVAL, avatarUrl: photoUrl, isSuperAdmin: false, isActive: false },
    });
    await tx.userBranchAccess.create({ data: { userId: tenantUser.id, branchId, subBranchId, scopeKey: `${branchId}:${subBranchId ?? "ALL"}`, isDefault: true } });
    const empProfile = await tx.employeeProfile.create({
      data: { userId: tenantUser.id, employeeCode, branchId, subBranchId, departmentId, designationId, shiftId, employeeCategory, employmentType, workMode, hasFixedSalary: employeeCategory !== EmployeeCategory.COMMISSION_BASED, hasCommission: employeeCategory !== EmployeeCategory.FIXED_SALARY, dateOfJoining, dateOfBirth, panNumber, aadhaarMasked, bankName, bankBranchName, bankAccountHolderName, bankAccountNo, bankIfsc, bankVerified: false, kycStatus: KycStatus.SUBMITTED, kycSubmittedAt: now },
    });
    await tx.employeeDocument.createMany({
      data: docsInput.map((d) => ({ employeeId: empProfile.id, docType: d.docType, title: d.title, docNumberMasked: d.docNumberMasked, fileUrl: d.fileUrl, verificationStatus: DocVerificationStatus.PENDING })),
    });
    const snapshot: UserOnboardingPayloadSnapshot = {
      fullName, email, phone, dateOfBirth: dateOfBirthRaw || null, masterRoleId, roleSlug, roleName, branchId, branchName: `${branch.branchCode} — ${branch.name}`, subBranchId, subBranchName: subBranch ? `${subBranch.subBranchCode} — ${subBranch.name}` : null, employeeId: empProfile.id, employeeCode, employeeCategory, employmentType, workMode, dateOfJoining: dateOfJoining.toISOString().slice(0, 10), panNumber, aadhaarMasked, bankName, bankBranchName, bankAccountHolderName, bankAccountNoMasked: maskAccountNo(bankAccountNo), bankIfsc, encryptedTempPassword: encryptSecret(tempPassword), documents: docsInput.map((d) => ({ docType: d.docType, title: d.title, fileUrl: d.fileUrl })),
    };
    const approvalRequest = await tx.approvalRequest.create({
      data: { actionCode: USER_CREATE_ACTION_CODE, entityType: "TenantUserRef", entityId: tenantUser.id, requestedById: req.user!.sub, requestSummary: `Create user ${fullName} (${roleName}) • ${branch.branchCode} — ${branch.name} • PAN & Bank KYC attached`, payloadSnapshot: snapshot as unknown as Prisma.InputJsonValue },
    });
    return { tenantUser, empProfile, approvalRequest, snapshot };
  });

  await notifySuperAdminsOfUserRequest(req.tenantDb, { tenantDomain: req.tenantDomain, companyName, approvalRequestId: created.approvalRequest.id, requestedByName: req.user!.fullName, requestedByEmail: req.user!.email, snapshot: created.snapshot, isResubmission: false });
  return sendSuccess(res, { mode: "PENDING_SUPERADMIN_APPROVAL", user: created.tenantUser, employeeProfile: created.empProfile, approvalRequestId: created.approvalRequest.id }, "User onboarding & KYC submitted for Super Admin approval. Alert email sent.", 201);
});

export const resubmitUserWithKyc = asyncHandler(async (req, res) => {
  const userId = req.params.userId;
  const files = (req.files || {}) as UploadedKycFields;
  const existingUser = await req.tenantDb.tenantUserRef.findUnique({ where: { id: userId }, include: { employeeProfile: { include: { documents: true } }, branchAccess: true } });
  if (!existingUser) throw new AppError(404, "Pending user draft not found");
  if (!existingUser.masterUserId.startsWith("pending:")) throw new AppError(400, "This user is already approved and active.");
  if (!existingUser.employeeProfile) throw new AppError(400, "Onboarding employee profile missing for this draft");

  const prevApproval = await req.tenantDb.approvalRequest.findFirst({ where: { entityType: "TenantUserRef", entityId: userId, actionCode: USER_CREATE_ACTION_CODE }, orderBy: { requestedAt: "desc" } });
  if (prevApproval && prevApproval.status === "PENDING") throw new AppError(409, "An approval request for this user is already pending Super Admin review.");
  const prevSnap = (prevApproval?.payloadSnapshot ?? {}) as Partial<UserOnboardingPayloadSnapshot>;

  const fullName = String(req.body.fullName || existingUser.fullName).trim();
  const phone = String(req.body.phone || existingUser.phone || "").trim();
  const dateOfBirthRaw = String(req.body.dateOfBirth || (existingUser.dateOfBirth ? existingUser.dateOfBirth.toISOString().slice(0, 10) : "")).trim();
  const dateOfBirth = dateOfBirthRaw ? new Date(dateOfBirthRaw) : null;
  const masterRoleId = String(req.body.masterRoleId || prevSnap.masterRoleId || "").trim();
  const roleSlug = String(req.body.roleSlug || prevSnap.roleSlug || "").trim().toLowerCase();
  const roleName = String(req.body.roleName || prevSnap.roleName || roleSlug).trim();
  const branchId = String(req.body.branchId || existingUser.employeeProfile.branchId).trim();
  const subBranchId = req.body.subBranchId !== undefined ? (req.body.subBranchId ? String(req.body.subBranchId).trim() : null) : existingUser.employeeProfile.subBranchId;

  const isSuperAdmin = Boolean(req.user!.isSuperAdmin || req.user!.activeRoleSlug === "super-admin");
  if (!isSuperAdmin && roleSlug === "super-admin") throw new AppError(403, "Only Super Admin can assign the Super Admin role", "ROLE_ESCALATION_BLOCKED");
  await assertBranchAccess(req, branchId, subBranchId);

  const panNumber = String(req.body.panNumber || existingUser.employeeProfile.panNumber || "").trim().toUpperCase();
  const aadhaarRaw = String(req.body.aadhaarLast4 || req.body.aadhaarMasked || existingUser.employeeProfile.aadhaarMasked || "").trim();
  const bankName = String(req.body.bankName || existingUser.employeeProfile.bankName || "").trim();
  const bankBranchName = req.body.bankBranchName !== undefined ? (String(req.body.bankBranchName || "").trim() || null) : existingUser.employeeProfile.bankBranchName;
  const bankAccountHolderName = String(req.body.bankAccountHolderName || existingUser.employeeProfile.bankAccountHolderName || fullName).trim();
  const bankAccountNo = String(req.body.bankAccountNo || existingUser.employeeProfile.bankAccountNo || "").trim();
  const bankIfsc = String(req.body.bankIfsc || existingUser.employeeProfile.bankIfsc || "").trim().toUpperCase();

  if (!PAN_REGEX.test(panNumber)) throw new AppError(400, "Valid 10-character PAN number is mandatory");
  const aadhaarMasked = formatMaskedAadhaar(aadhaarRaw);
  if (bankName.length < 2 || bankAccountNo.length < 6 || !IFSC_REGEX.test(bankIfsc)) throw new AppError(400, "Complete bank details are mandatory");

  const branch = await req.tenantDb.branch.findUnique({ where: { id: branchId }, select: { id: true, name: true, branchCode: true } });
  if (!branch) throw new AppError(404, "Selected branch not found");
  const subBranch = subBranchId ? await req.tenantDb.subBranch.findUnique({ where: { id: subBranchId }, select: { id: true, name: true, subBranchCode: true } }) : null;

  const existingDocs = existingUser.employeeProfile.documents;
  const newUploads: Array<{ docType: EmployeeDocType; title: string; docNumberMasked: string | null; fileUrl: string }> = [];
  if (files.panDoc?.[0]) newUploads.push({ docType: EmployeeDocType.PAN, title: "PAN Card Proof", docNumberMasked: panNumber, fileUrl: toPublicUploadUrl("hr-docs", files.panDoc[0].filename) });
  if (files.aadhaarDoc?.[0]) newUploads.push({ docType: EmployeeDocType.AADHAAR, title: "Aadhaar Card Proof", docNumberMasked: aadhaarMasked, fileUrl: toPublicUploadUrl("hr-docs", files.aadhaarDoc[0].filename) });
  if (files.bankProofDoc?.[0]) newUploads.push({ docType: EmployeeDocType.CANCELLED_CHEQUE, title: "Bank Passbook / Cancelled Cheque", docNumberMasked: maskAccountNo(bankAccountNo), fileUrl: toPublicUploadUrl("hr-docs", files.bankProofDoc[0].filename) });
  const photoUrl = files.photoDoc?.[0] ? toPublicUploadUrl("hr-docs", files.photoDoc[0].filename) : existingUser.avatarUrl;
  if (files.photoDoc?.[0] && photoUrl) newUploads.push({ docType: EmployeeDocType.PASSPORT_PHOTO, title: "Profile Photo", docNumberMasked: null, fileUrl: photoUrl });

  const hasDoc = (dt: EmployeeDocType) => newUploads.some((d) => d.docType === dt) || existingDocs.some((d) => d.docType === dt);
  if (!hasDoc(EmployeeDocType.PAN) || !hasDoc(EmployeeDocType.AADHAAR) || !hasDoc(EmployeeDocType.CANCELLED_CHEQUE)) {
    throw new AppError(400, "PAN, Aadhaar, and Bank Proof documents are all mandatory before resubmitting.");
  }

  const rawPassword = String(req.body.password || "").trim();
  const encryptedTempPassword = rawPassword.length >= 6 ? encryptSecret(rawPassword) : (prevSnap.encryptedTempPassword || encryptSecret(generatePortalPassword(10)));
  const now = new Date();
  const companySettings = await req.tenantDb.companyGeneralSetting.findFirst({ select: { companyName: true } });
  const companyName = companySettings?.companyName || req.tenantInfo?.name || "Saampark ERP";

  const updated = await req.tenantDb.$transaction(async (tx) => {
    await tx.tenantUserRef.update({ where: { id: userId }, data: { fullName, phone, dateOfBirth, avatarUrl: photoUrl, isActive: false, profileStatus: TeamProfileStatus.PENDING_APPROVAL } });
    await tx.userBranchAccess.deleteMany({ where: { userId } });
    await tx.userBranchAccess.create({ data: { userId, branchId, subBranchId, scopeKey: `${branchId}:${subBranchId ?? "ALL"}`, isDefault: true } });
    const empProfile = await tx.employeeProfile.update({ where: { id: existingUser.employeeProfile!.id }, data: { branchId, subBranchId, dateOfBirth, panNumber, aadhaarMasked, bankName, bankBranchName, bankAccountHolderName, bankAccountNo, bankIfsc, kycStatus: KycStatus.SUBMITTED, kycSubmittedAt: now, kycRejectionReason: null } });
    for (const d of newUploads) {
      await tx.employeeDocument.deleteMany({ where: { employeeId: empProfile.id, docType: d.docType } });
      await tx.employeeDocument.create({ data: { employeeId: empProfile.id, docType: d.docType, title: d.title, docNumberMasked: d.docNumberMasked, fileUrl: d.fileUrl, verificationStatus: DocVerificationStatus.PENDING } });
    }
    const latestDocs = await tx.employeeDocument.findMany({ where: { employeeId: empProfile.id } });
    const snapshot: UserOnboardingPayloadSnapshot = {
      fullName, email: existingUser.email, phone, dateOfBirth: dateOfBirthRaw || null, masterRoleId, roleSlug, roleName, branchId, branchName: `${branch.branchCode} — ${branch.name}`, subBranchId, subBranchName: subBranch ? `${subBranch.subBranchCode} — ${subBranch.name}` : null, employeeId: empProfile.id, employeeCode: empProfile.employeeCode, employeeCategory: empProfile.employeeCategory, employmentType: empProfile.employmentType, workMode: empProfile.workMode, dateOfJoining: empProfile.dateOfJoining.toISOString().slice(0, 10), panNumber, aadhaarMasked, bankName, bankBranchName, bankAccountHolderName, bankAccountNoMasked: maskAccountNo(bankAccountNo), bankIfsc, encryptedTempPassword, documents: latestDocs.map((d) => ({ docType: d.docType, title: d.title, fileUrl: d.fileUrl })),
    };
    const approvalRequest = await tx.approvalRequest.create({
      data: { actionCode: USER_CREATE_ACTION_CODE, entityType: "TenantUserRef", entityId: userId, requestedById: req.user!.sub, requestSummary: `[Resubmitted] Create user ${fullName} (${roleName}) • ${branch.branchCode} — ${branch.name}`, payloadSnapshot: snapshot as unknown as Prisma.InputJsonValue },
    });
    return { approvalRequest, snapshot };
  });

  await notifySuperAdminsOfUserRequest(req.tenantDb, { tenantDomain: req.tenantDomain, companyName, approvalRequestId: updated.approvalRequest.id, requestedByName: req.user!.fullName, requestedByEmail: req.user!.email, snapshot: updated.snapshot, isResubmission: true });
  return sendSuccess(res, { mode: "PENDING_SUPERADMIN_APPROVAL", approvalRequestId: updated.approvalRequest.id }, "Updated details & KYC resubmitted for Super Admin approval.");
});
