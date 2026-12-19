import { Router } from "express";
import { z } from "zod";
import {
  AttendanceStatus, EmployeeCategory, EmploymentStatus, EmploymentType,
  GeofenceVerifyStatus, PayBasis, PayrollStatus, PunchSource, PunchType,
  PunchWorkContext, VerifiableDocType, WorkMode,
} from "@prisma/client";
import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { AppError } from "../../shared/errors";
import { haversineDistanceMeters } from "../../shared/geo";
import { nextDocumentNumber, round2 } from "../../shared/finance";
import { getFinancialYear, startOfDayUtc } from "../../shared/date";
import { buildVerifyUrl, generateQrDataUrl, registerPublicQrDocument } from "../../shared/qr";
import { requireAuth, requireAdminOrSuperAdmin, requireSuperAdmin } from "../../shared/middleware/auth";
import { validateBody } from "../../shared/middleware/validate";
import { createUploader, toPublicUploadUrl } from "../../shared/middleware/upload";

const router = Router();
const selfieUploader = createUploader("attendance");

// --- Biometric ADMS HTTP Push Protocol (/iclock/cdata) ---
router.get("/iclock/cdata", (_req, res) => res.status(200).send("OK"));
router.post("/iclock/cdata", asyncHandler(async (req, res) => {
  const sn = String(req.query.SN || "");
  const bodyText = typeof req.body === "string" ? req.body : JSON.stringify(req.body || "");
  if (sn) {
    await req.tenantDb.biometricDevice.updateMany({ where: { serialNumber: sn }, data: { lastSyncAt: new Date() } });
  }
  const lines = bodyText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (const line of lines) {
    const parts = line.split("\t");
    if (parts.length >= 2) {
      const pin = parts[0];
      const ts = new Date(parts[1]);
      if (!isNaN(ts.getTime())) {
        const emp = await req.tenantDb.employeeProfile.findUnique({ where: { biometricDevicePin: pin } });
        await req.tenantDb.attendancePunchLog.create({
          data: {
            employeeId: emp?.id ?? null,
            biometricDevicePin: pin,
            deviceSerial: sn || null,
            punchSource: PunchSource.BIOMETRIC,
            platform: "BIOMETRIC_TERMINAL",
            punchTime: ts,
            geofenceStatus: GeofenceVerifyStatus.NOT_REQUIRED,
            rawPayload: line.slice(0, 500),
          },
        });
        if (emp) {
          const day = startOfDayUtc(ts);
          await req.tenantDb.dailyAttendance.upsert({
            where: { employeeId_attendanceDate: { employeeId: emp.id, attendanceDate: day } },
            update: { lastOutTime: ts, status: AttendanceStatus.PRESENT },
            create: { employeeId: emp.id, attendanceDate: day, firstInTime: ts, lastOutTime: ts, status: AttendanceStatus.PRESENT },
          });
        }
      }
    }
  }
  return res.status(200).send("OK");
}));

router.use(requireAuth);

// --- Org Masters ---
router.get("/departments", asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.department.findMany({ include: { designations: true }, orderBy: { name: "asc" } }));
}));

router.post("/departments", requireAdminOrSuperAdmin, validateBody(z.object({
  name: z.string().min(2),
  code: z.string().min(2).transform((v) => v.toUpperCase()),
})), asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.department.create({ data: req.body }), "Department created", 201);
}));

router.post("/designations", requireAdminOrSuperAdmin, validateBody(z.object({
  departmentId: z.string().uuid(),
  title: z.string().min(2),
})), asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.designation.create({ data: req.body }), "Designation created", 201);
}));

router.get("/shifts", asyncHandler(async (req, res) => sendSuccess(res, await req.tenantDb.shiftMaster.findMany())));
router.post("/shifts", requireAdminOrSuperAdmin, validateBody(z.object({
  name: z.string().min(2),
  startTime: z.string().min(4),
  endTime: z.string().min(4),
  graceMinutes: z.coerce.number().int().min(0).default(15),
  halfDayMinutes: z.coerce.number().int().positive().default(240),
  fullDayMinutes: z.coerce.number().int().positive().default(480),
  weeklyOffDaysJson: z.array(z.string()).default(["SUNDAY"]),
})), asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.shiftMaster.create({ data: req.body }), "Shift created", 201);
}));

router.get("/holidays", asyncHandler(async (req, res) => sendSuccess(res, await req.tenantDb.holidayCalendar.findMany({ orderBy: { holidayDate: "asc" } }))));
router.post("/holidays", requireAdminOrSuperAdmin, validateBody(z.object({
  branchId: z.string().uuid().optional().nullable(),
  title: z.string().min(2),
  holidayDate: z.string().min(8),
  isOptional: z.boolean().default(false),
})), asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.holidayCalendar.create({
    data: { ...req.body, holidayDate: new Date(req.body.holidayDate) },
  }), "Holiday added", 201);
}));

// --- Employees (3 categories: FIXED_SALARY, COMMISSION_BASED, SALES_FIELD) ---
router.get("/employees", asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.employeeProfile.findMany({
    where: {
      ...(req.query.branchId ? { branchId: String(req.query.branchId) } : {}),
      ...(req.query.employeeCategory ? { employeeCategory: String(req.query.employeeCategory) as EmployeeCategory } : {}),
    },
    include: {
      user: { select: { id: true, fullName: true, email: true, phone: true, avatarUrl: true } },
      branch: { select: { id: true, name: true } },
      department: { select: { id: true, name: true } },
      designation: { select: { id: true, title: true } },
      shift: true,
    },
    orderBy: { createdAt: "desc" },
  }));
}));

router.post("/employees", requireAdminOrSuperAdmin, validateBody(z.object({
  userId: z.string().uuid(),
  branchId: z.string().uuid(),
  subBranchId: z.string().uuid().optional().nullable(),
  departmentId: z.string().uuid().optional().nullable(),
  designationId: z.string().uuid().optional().nullable(),
  shiftId: z.string().uuid().optional().nullable(),
  employmentType: z.nativeEnum(EmploymentType).default(EmploymentType.FULL_TIME),
  employeeCategory: z.nativeEnum(EmployeeCategory).default(EmployeeCategory.FIXED_SALARY),
  workMode: z.nativeEnum(WorkMode).default(WorkMode.OFFICE),
  hasFixedSalary: z.boolean().optional(),
  hasCommission: z.boolean().optional(),
  requireSelfieAttendance: z.boolean().optional(),
  requireOfficeGeofence: z.boolean().optional(),
  allowFieldStartPunch: z.boolean().optional(),
  enableRouteTracking: z.boolean().optional(),
  customGeofenceRadiusM: z.coerce.number().int().positive().optional().nullable(),
  fuelAllowancePerKm: z.coerce.number().min(0).optional().nullable(),
  biometricDevicePin: z.string().optional().nullable(),
  dateOfJoining: z.string(),
  panNumber: z.string().optional(),
  bankName: z.string().optional(),
  bankAccountNo: z.string().optional(),
  bankIfsc: z.string().optional(),
})), asyncHandler(async (req, res) => {
  const b = req.body;
  const employeeCode = await nextDocumentNumber(req.tenantDb, { docType: "EMPLOYEE", prefix: "EMP", financialYear: getFinancialYear(), branchId: b.branchId });

  const defaults = {
    hasFixedSalary: b.hasFixedSalary ?? (b.employeeCategory === "FIXED_SALARY"),
    hasCommission: b.hasCommission ?? (b.employeeCategory !== "FIXED_SALARY"),
    requireSelfieAttendance: b.requireSelfieAttendance ?? (b.workMode !== "WORK_FROM_HOME"),
    requireOfficeGeofence: b.requireOfficeGeofence ?? (b.employeeCategory === "FIXED_SALARY" && b.workMode === "OFFICE"),
    allowFieldStartPunch: b.allowFieldStartPunch ?? (b.employeeCategory === "SALES_FIELD"),
    enableRouteTracking: b.enableRouteTracking ?? (b.employeeCategory === "SALES_FIELD"),
  };

  const emp = await req.tenantDb.employeeProfile.create({
    data: { ...b, ...defaults, employeeCode, dateOfJoining: new Date(b.dateOfJoining) },
  });

  // Auto-spawn onboarding checklist from matching OnboardingTemplate
  const tpl =
    (await req.tenantDb.onboardingTemplate.findFirst({
      where: { employeeCategory: b.employeeCategory, isActive: true },
      include: { items: true },
    })) ??
    (await req.tenantDb.onboardingTemplate.findFirst({ where: { isDefault: true, isActive: true }, include: { items: true } }));

  if (tpl?.items.length) {
    for (const item of tpl.items) {
      const due = new Date(emp.dateOfJoining.getTime() + item.dueOffsetDays * 86400000);
      await req.tenantDb.employeeOnboardingTask.create({
        data: {
          employeeId: emp.id,
          title: item.title,
          description: item.description,
          ownerRoleLabel: item.ownerRoleLabel,
          isMandatory: item.isMandatory,
          dueDate: due,
        },
      });
    }
  }

  return sendSuccess(res, emp, "Employee profile & onboarding tasks created", 201);
}));

// --- 5m Geofence + Live Selfie Attendance Punch (Website & Mobile App) ---
router.post("/attendance/punch", selfieUploader.single("selfie"), asyncHandler(async (req, res) => {
  const emp = await req.tenantDb.employeeProfile.findUnique({
    where: { userId: req.user!.sub },
    include: { branch: true, subBranch: true, shift: true },
  });
  if (!emp) throw new AppError(404, "Employee profile not linked to this login");

  const punchType = (req.body.punchType as PunchType) || PunchType.CHECK_IN;
  const workContext = (req.body.workContext as PunchWorkContext) || (emp.workMode === "WORK_FROM_HOME" ? PunchWorkContext.REMOTE_WFH : PunchWorkContext.OFFICE);
  const platform = String(req.body.platform || "WEB");
  const lat = req.body.latitude !== undefined ? Number(req.body.latitude) : null;
  const lng = req.body.longitude !== undefined ? Number(req.body.longitude) : null;
  const accuracy = req.body.accuracyMeters !== undefined ? Number(req.body.accuracyMeters) : null;
  const isMockLocation = String(req.body.isMockLocation) === "true";

  if (emp.requireSelfieAttendance && !req.file) {
    throw new AppError(400, "Live camera selfie is required for attendance punch", "SELFIE_REQUIRED");
  }
  const selfieUrl = req.file ? toPublicUploadUrl("attendance", req.file.filename) : null;

  let distanceFromOfficeM: number | null = null;
  let isWithinGeofence: boolean | null = null;
  let geofenceStatus: GeofenceVerifyStatus = GeofenceVerifyStatus.NOT_REQUIRED;

  if (workContext === PunchWorkContext.OFFICE && emp.requireOfficeGeofence) {
    if (lat === null || lng === null || isNaN(lat) || isNaN(lng)) {
      throw new AppError(400, "GPS location (latitude & longitude) is required for office premise check", "GPS_REQUIRED");
    }
    const useSub = emp.subBranch && !emp.subBranch.useParentGeofence && emp.subBranch.latitude && emp.subBranch.longitude;
    const officeLat = useSub ? Number(emp.subBranch!.latitude) : emp.branch.latitude ? Number(emp.branch.latitude) : null;
    const officeLng = useSub ? Number(emp.subBranch!.longitude) : emp.branch.longitude ? Number(emp.branch.longitude) : null;
    const radius = emp.customGeofenceRadiusM ?? (useSub ? emp.subBranch!.geofenceRadiusMeters : emp.branch.geofenceRadiusMeters);
    const strict = useSub ? emp.subBranch!.enforceStrictGeofence : emp.branch.enforceStrictGeofence;

    if (officeLat !== null && officeLng !== null) {
      distanceFromOfficeM = haversineDistanceMeters(lat, lng, officeLat, officeLng);
      isWithinGeofence = !isMockLocation && distanceFromOfficeM <= radius;
      if (isWithinGeofence) {
        geofenceStatus = GeofenceVerifyStatus.VERIFIED;
      } else {
        geofenceStatus = strict ? GeofenceVerifyStatus.REJECTED_OUT_OF_RANGE : GeofenceVerifyStatus.PENDING_ADMIN_REVIEW;
      }
    }
  }

  const now = new Date();
  const punch = await req.tenantDb.attendancePunchLog.create({
    data: {
      employeeId: emp.id,
      punchType,
      workContext,
      punchSource: platform === "WEB" ? PunchSource.WEB_SELFIE : PunchSource.MOBILE_GPS,
      platform,
      punchTime: now,
      latitude: lat,
      longitude: lng,
      accuracyMeters: accuracy,
      distanceFromOfficeM,
      isWithinGeofence,
      isMockLocation,
      geofenceStatus,
      selfieUrl,
      ipAddress: req.ip ?? null,
    },
  });

  if (geofenceStatus === GeofenceVerifyStatus.REJECTED_OUT_OF_RANGE) {
    throw new AppError(
      403,
      isMockLocation
        ? "Mock GPS detected. Attendance rejected."
        : `Outside allowed office premise range (${distanceFromOfficeM}m away). Move within allowed range or ask Admin for regularization.`,
      "OUT_OF_GEOFENCE",
      { punchId: punch.id, distanceFromOfficeM, accuracyMeters: accuracy }
    );
  }

  if (geofenceStatus !== GeofenceVerifyStatus.PENDING_ADMIN_REVIEW) {
    const day = startOfDayUtc(now);
    const dailyStatus = workContext === PunchWorkContext.REMOTE_WFH ? AttendanceStatus.WORK_FROM_HOME : AttendanceStatus.PRESENT;
    await req.tenantDb.dailyAttendance.upsert({
      where: { employeeId_attendanceDate: { employeeId: emp.id, attendanceDate: day } },
      update: punchType === PunchType.CHECK_OUT ? { lastOutTime: now } : { status: dailyStatus },
      create: { employeeId: emp.id, attendanceDate: day, firstInTime: now, lastOutTime: punchType === PunchType.CHECK_OUT ? now : null, status: dailyStatus },
    });
  }

  return sendSuccess(res, punch, `Attendance punch saved (${geofenceStatus})`, 201);
}));

router.get("/attendance/daily", asyncHandler(async (req, res) => {
  const emp = await req.tenantDb.employeeProfile.findUnique({ where: { userId: req.user!.sub } });
  const isAdmin = req.user!.isSuperAdmin || ["super-admin", "admin", "hr-manager"].includes(req.user!.activeRoleSlug);
  return sendSuccess(res, await req.tenantDb.dailyAttendance.findMany({
    where: isAdmin ? (req.query.employeeId ? { employeeId: String(req.query.employeeId) } : {}) : { employeeId: emp?.id ?? "none" },
    include: { employee: { include: { user: { select: { fullName: true } } } } },
    orderBy: { attendanceDate: "desc" },
    take: 100,
  }));
}));

// --- Leaves ---
router.get("/leave-types", asyncHandler(async (req, res) => sendSuccess(res, await req.tenantDb.leaveTypeMaster.findMany())));
router.get("/leaves", asyncHandler(async (req, res) => {
  const emp = await req.tenantDb.employeeProfile.findUnique({ where: { userId: req.user!.sub } });
  const isAdmin = req.user!.isSuperAdmin || ["super-admin", "admin", "hr-manager"].includes(req.user!.activeRoleSlug);
  return sendSuccess(res, await req.tenantDb.leaveRequest.findMany({
    where: isAdmin ? {} : { employeeId: emp?.id ?? "none" },
    include: { employee: { include: { user: { select: { fullName: true } } } }, leaveType: true },
    orderBy: { createdAt: "desc" },
  }));
}));

router.get("/payroll/runs", requireAdminOrSuperAdmin, asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.payrollRun.findMany({
    include: { branch: { select: { name: true } }, _count: { select: { payslips: true } } },
    orderBy: [{ year: "desc" }, { month: "desc" }],
  }));
}));

router.post("/leaves/apply", validateBody(z.object({
  leaveTypeId: z.string().uuid(),
  fromDate: z.string(),
  toDate: z.string(),
  totalDays: z.coerce.number().positive(),
  isHalfDay: z.boolean().default(false),
  reason: z.string().min(3),
})), asyncHandler(async (req, res) => {
  const emp = await req.tenantDb.employeeProfile.findUnique({ where: { userId: req.user!.sub } });
  if (!emp) throw new AppError(404, "Employee profile not found");
  const lr = await req.tenantDb.leaveRequest.create({
    data: { employeeId: emp.id, ...req.body, fromDate: new Date(req.body.fromDate), toDate: new Date(req.body.toDate) },
  });
  return sendSuccess(res, lr, "Leave request submitted", 201);
}));

router.post("/leaves/:id/review", requireAdminOrSuperAdmin, validateBody(z.object({
  status: z.enum(["APPROVED", "REJECTED"]),
})), asyncHandler(async (req, res) => {
  const lr = await req.tenantDb.leaveRequest.update({
    where: { id: req.params.id },
    data: { status: req.body.status, reviewedById: req.user!.sub, reviewedAt: new Date() },
  });
  if (req.body.status === "APPROVED") {
    const year = lr.fromDate.getFullYear();
    await req.tenantDb.employeeLeaveBalance.updateMany({
      where: { employeeId: lr.employeeId, leaveTypeId: lr.leaveTypeId, year },
      data: { used: { increment: lr.totalDays }, balance: { decrement: lr.totalDays } },
    });
  }
  return sendSuccess(res, lr, `Leave ${req.body.status.toLowerCase()}`);
}));

// --- Salary Structures & Advance Loans ---
router.post("/salary-structures", requireAdminOrSuperAdmin, validateBody(z.object({
  employeeId: z.string().uuid(),
  effectiveFrom: z.string(),
  payBasis: z.nativeEnum(PayBasis).default(PayBasis.MONTHLY),
  basicPay: z.coerce.number().min(0),
  hra: z.coerce.number().min(0).default(0),
  conveyance: z.coerce.number().min(0).default(0),
  medicalAllowance: z.coerce.number().min(0).default(0),
  specialAllowance: z.coerce.number().min(0).default(0),
  pfEmployee: z.coerce.number().min(0).default(0),
  pfEmployer: z.coerce.number().min(0).default(0),
  esicEmployee: z.coerce.number().min(0).default(0),
  esicEmployer: z.coerce.number().min(0).default(0),
  professionalTax: z.coerce.number().min(0).default(0),
  tdsMonthly: z.coerce.number().min(0).default(0),
  overtimeHourlyRate: z.coerce.number().min(0).default(0),
})), asyncHandler(async (req, res) => {
  const saved = await req.tenantDb.$transaction(async (tx) => {
    await tx.salaryStructure.updateMany({ where: { employeeId: req.body.employeeId, isCurrent: true }, data: { isCurrent: false } });
    return tx.salaryStructure.create({ data: { ...req.body, effectiveFrom: new Date(req.body.effectiveFrom), isCurrent: true } });
  });
  return sendSuccess(res, saved, "Salary structure saved", 201);
}));

router.get("/advances", asyncHandler(async (req, res) => {
  const isAdmin = req.user!.isSuperAdmin || ["super-admin", "admin", "hr-manager"].includes(req.user!.activeRoleSlug);
  const emp = await req.tenantDb.employeeProfile.findUnique({ where: { userId: req.user!.sub } });
  return sendSuccess(res, await req.tenantDb.employeeAdvanceLoan.findMany({
    where: isAdmin ? {} : { employeeId: emp?.id ?? "none" },
    include: { employee: { include: { user: { select: { fullName: true } } } } },
    orderBy: { issuedDate: "desc" },
  }));
}));

router.get("/payroll/runs/:id/payslips", requireAdminOrSuperAdmin, asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.payslip.findMany({
    where: { payrollRunId: req.params.id },
    include: { employee: { include: { user: { select: { fullName: true, email: true } } } } },
    orderBy: { payslipNo: "asc" },
  }));
}));

router.post("/advances", validateBody(z.object({
  employeeId: z.string().uuid(),
  principalAmount: z.coerce.number().positive(),
  monthlyEmiDeduction: z.coerce.number().positive(),
  reason: z.string().optional(),
})), asyncHandler(async (req, res) => {
  const loan = await req.tenantDb.employeeAdvanceLoan.create({
    data: {
      employeeId: req.body.employeeId,
      principalAmount: req.body.principalAmount,
      monthlyEmiDeduction: req.body.monthlyEmiDeduction,
      remainingBalance: req.body.principalAmount,
      issuedDate: new Date(),
      reason: req.body.reason,
      status: "PENDING_APPROVAL",
    },
  });
  return sendSuccess(res, loan, "Salary advance request submitted", 201);
}));

// --- Monthly Payroll Run (Filters hasFixedSalary = true + generates QR-verified Payslips!) ---
router.post("/payroll/run", requireAdminOrSuperAdmin, validateBody(z.object({
  month: z.coerce.number().int().min(1).max(12),
  year: z.coerce.number().int().min(2024).max(2100),
  branchId: z.string().uuid().optional().nullable(),
})), asyncHandler(async (req, res) => {
  const scopeKey = req.body.branchId ? `BRANCH:${req.body.branchId}` : "COMPANY";
  const employees = await req.tenantDb.employeeProfile.findMany({
    where: {
      hasFixedSalary: true,
      employmentStatus: EmploymentStatus.ACTIVE,
      ...(req.body.branchId ? { branchId: req.body.branchId } : {}),
    },
    include: {
      user: { select: { fullName: true } },
      salaryStructures: { where: { isCurrent: true }, take: 1 },
      advancesLoans: { where: { status: "ACTIVE" } },
      reimbursementClaims: { where: { status: "APPROVED", payoutPreference: "ADD_TO_PAYSLIP", linkedPayslipId: null } },
    },
  });

  const run = await req.tenantDb.payrollRun.upsert({
    where: { scopeKey_month_year: { scopeKey, month: req.body.month, year: req.body.year } },
    update: {},
    create: { scopeKey, month: req.body.month, year: req.body.year, branchId: req.body.branchId ?? null, status: PayrollStatus.DRAFT },
  });

  let totalGross = 0, totalDeduction = 0, totalNet = 0;
  const payslips = [];
  for (const emp of employees) {
    const sal = emp.salaryStructures[0];
    if (!sal) continue;

    const reimbTotal = emp.reimbursementClaims.reduce((s, r) => s + Number(r.amount), 0);
    const gross = round2(Number(sal.basicPay) + Number(sal.hra) + Number(sal.conveyance) + Number(sal.medicalAllowance) + Number(sal.specialAllowance) + reimbTotal);
    const emi = emp.advancesLoans.reduce((s, l) => s + Math.min(Number(l.monthlyEmiDeduction), Number(l.remainingBalance)), 0);
    const ded = round2(Number(sal.pfEmployee) + Number(sal.esicEmployee) + Number(sal.professionalTax) + Number(sal.tdsMonthly) + emi);
    const net = round2(Math.max(0, gross - ded));

    const payslipNo = await nextDocumentNumber(req.tenantDb, { docType: "PAYSLIP", prefix: "PSL", financialYear: `${req.body.year}-${String(req.body.month).padStart(2, "0")}`, branchId: emp.branchId });
    const slip = await req.tenantDb.payslip.upsert({
      where: { payrollRunId_employeeId: { payrollRunId: run.id, employeeId: emp.id } },
      update: { grossEarnings: gross, totalDeductions: ded, netPayable: net },
      create: {
        payslipNo,
        payrollRunId: run.id,
        employeeId: emp.id,
        workingDays: 30,
        presentDays: 30,
        paidLeaveDays: 0,
        unpaidLeaveDays: 0,
        earningsBreakdown: { basic: Number(sal.basicPay), hra: Number(sal.hra), conveyance: Number(sal.conveyance), medical: Number(sal.medicalAllowance), special: Number(sal.specialAllowance), reimbursements: reimbTotal },
        deductionsBreakdown: { pf: Number(sal.pfEmployee), esic: Number(sal.esicEmployee), pt: Number(sal.professionalTax), tds: Number(sal.tdsMonthly), loanEmi: emi },
        grossEarnings: gross,
        totalDeductions: ded,
        netPayable: net,
      },
    });
    if (emp.reimbursementClaims.length > 0) {
      await req.tenantDb.reimbursementClaim.updateMany({
        where: { id: { in: emp.reimbursementClaims.map((r) => r.id) } },
        data: { linkedPayslipId: slip.id, status: "BUNDLED_IN_PAYSLIP" },
      });
    }
    await registerPublicQrDocument(req.tenantDb, {
      docType: VerifiableDocType.PAYSLIP,
      documentNumber: slip.payslipNo,
      verifyToken: slip.publicVerifyToken,
      entityId: slip.id,
      branchId: emp.branchId,
      holderName: emp.user.fullName,
      issuedDate: new Date(),
      isValid: true,
      statusLabel: `ISSUED ${req.body.month}/${req.body.year}`,
      metaSummaryJson: { netPayable: net, month: req.body.month, year: req.body.year },
    });
    totalGross = round2(totalGross + gross);
    totalDeduction = round2(totalDeduction + ded);
    totalNet = round2(totalNet + net);
    payslips.push(slip);
  }

  const updatedRun = await req.tenantDb.payrollRun.update({
    where: { id: run.id },
    data: { totalGross, totalDeduction, totalNetPay: totalNet, status: PayrollStatus.PENDING_APPROVAL },
  });

  await req.tenantDb.approvalRequest.create({
    data: {
      actionCode: "PAYROLL_RUN",
      entityType: "PayrollRun",
      entityId: updatedRun.id,
      requestedById: req.user!.sub,
      requestSummary: `Payroll ${req.body.month}/${req.body.year}: ${payslips.length} staff, Net ₹${totalNet}`,
    },
  });

  const sampleVerify = payslips[0] ? await buildVerifyUrl(req.tenantDb, "PAYSLIP", payslips[0].payslipNo, payslips[0].publicVerifyToken) : null;
  const qrPreview = sampleVerify ? await generateQrDataUrl(sampleVerify) : null;
  return sendSuccess(res, { run: updatedRun, payslipCount: payslips.length, qrPreview }, "Payroll run drafted & queued for Super Admin approval");
}));

router.post("/payroll/:id/disburse", requireSuperAdmin, asyncHandler(async (req, res) => {
  const existing = await req.tenantDb.payrollRun.findUnique({ where: { id: req.params.id }, include: { payslips: true } });
  if (!existing) throw new AppError(404, "Payroll run not found");
  if (existing.status === PayrollStatus.DISBURSED) throw new AppError(400, "Payroll already disbursed");

  const updated = await req.tenantDb.$transaction(async (tx) => {
    const run = await tx.payrollRun.update({ where: { id: existing.id }, data: { status: PayrollStatus.DISBURSED } });
    await tx.payslip.updateMany({ where: { payrollRunId: existing.id }, data: { paymentStatus: "PAID", paidAt: new Date() } });

    for (const slip of existing.payslips) {
      const ded = (slip.deductionsBreakdown ?? {}) as Record<string, number>;
      let emiToApply = Number(ded.loanEmi || 0);
      if (emiToApply <= 0) continue;
      const loans = await tx.employeeAdvanceLoan.findMany({
        where: { employeeId: slip.employeeId, status: "ACTIVE" },
        orderBy: { issuedDate: "asc" },
      });
      for (const loan of loans) {
        if (emiToApply <= 0) break;
        const rem = Number(loan.remainingBalance);
        const deduct = Math.min(rem, Number(loan.monthlyEmiDeduction), emiToApply);
        const nextRem = round2(rem - deduct);
        emiToApply = round2(emiToApply - deduct);
        await tx.employeeAdvanceLoan.update({
          where: { id: loan.id },
          data: { remainingBalance: nextRem, status: nextRem <= 0 ? "CLOSED" : "ACTIVE" },
        });
      }
    }
    return run;
  });
  return sendSuccess(res, updated, "Payroll marked disbursed & loan balances updated");
}));

export default router;
