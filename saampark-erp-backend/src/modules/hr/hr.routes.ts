import { Router } from "express";
import { z } from "zod";
import { EmployeeCategory, EmploymentStatus, EmploymentType, PayBasis, WorkMode } from "@prisma/client";
import { requireAuth, requireAdminOrSuperAdmin, requireSuperAdmin } from "../../shared/middleware/auth";
import { validateBody } from "../../shared/middleware/validate";
import { createUploader } from "../../shared/middleware/upload";
import * as hrController from "./hr.controller";

const router = Router();

const selfieUploader = createUploader("attendance");

// --- Biometric ADMS HTTP Push Protocol (/iclock/cdata) ---
router.get("/iclock/cdata", hrController.listIclockCdata);

router.post("/iclock/cdata", hrController.createIclockCdata);

router.use(requireAuth);

// --- Org Masters ---
router.get("/departments", hrController.listDepartments);

router.post("/departments", requireAdminOrSuperAdmin, validateBody(z.object({
  name: z.string().min(2),
  code: z.string().min(2).transform((v) => v.toUpperCase()),
})), hrController.createDepartments);

router.post("/designations", requireAdminOrSuperAdmin, validateBody(z.object({
  departmentId: z.string().uuid(),
  title: z.string().min(2),
})), hrController.createDesignations);

router.get("/shifts", hrController.listShifts);

router.post("/shifts", requireAdminOrSuperAdmin, validateBody(z.object({
  name: z.string().min(2),
  startTime: z.string().min(4),
  endTime: z.string().min(4),
  graceMinutes: z.coerce.number().int().min(0).default(15),
  halfDayMinutes: z.coerce.number().int().positive().default(240),
  fullDayMinutes: z.coerce.number().int().positive().default(480),
  weeklyOffDaysJson: z.array(z.string()).default(["SUNDAY"]),
})), hrController.createShifts);

router.get("/holidays", hrController.listHolidays);

router.post("/holidays", requireAdminOrSuperAdmin, validateBody(z.object({
  branchId: z.string().uuid().optional().nullable(),
  title: z.string().min(2),
  holidayDate: z.string().min(8),
  isOptional: z.boolean().default(false),
})), hrController.createHolidays);

// --- Employees (3 categories: FIXED_SALARY, COMMISSION_BASED, SALES_FIELD) ---
router.get("/employees", hrController.listEmployees);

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
  syncBranchAccess: z.boolean().default(false),
})), hrController.createEmployees);

// --- 5m Geofence + Live Selfie Attendance Punch (Website & Mobile App) ---
router.post("/attendance/punch", selfieUploader.single("selfie"), hrController.punchAttendance);

router.get("/attendance/daily", hrController.listAttendanceDaily);

// --- Leaves ---
router.patch("/employees/:id", requireAdminOrSuperAdmin, validateBody(z.object({
  branchId: z.string().uuid().optional(),
  subBranchId: z.string().uuid().optional().nullable(),
  departmentId: z.string().uuid().optional().nullable(),
  designationId: z.string().uuid().optional().nullable(),
  shiftId: z.string().uuid().optional().nullable(),
  employeeCategory: z.nativeEnum(EmployeeCategory).optional(),
  employmentType: z.nativeEnum(EmploymentType).optional(),
  workMode: z.nativeEnum(WorkMode).optional(),
  employmentStatus: z.nativeEnum(EmploymentStatus).optional(),
  biometricDevicePin: z.string().optional().nullable(),
  hasFixedSalary: z.boolean().optional(),
  hasCommission: z.boolean().optional(),
  requireOfficeGeofence: z.boolean().optional(),
  enableRouteTracking: z.boolean().optional(),
})), hrController.updateEmployees);

router.get("/attendance/regularizations", hrController.listAttendanceRegularizations);

router.post("/attendance/regularize", validateBody(z.object({
  attendanceDate: z.string().min(8),
  requestedInTime: z.string().optional().nullable(),
  requestedOutTime: z.string().optional().nullable(),
  reason: z.string().min(3),
})), hrController.regularizeAttendance);

router.post("/attendance/regularize/:id/review", requireAdminOrSuperAdmin, validateBody(z.object({
  status: z.enum(["APPROVED", "REJECTED"]),
})), hrController.reviewAttendanceRegularize);

router.get("/leave-types", hrController.listLeaveTypes);

router.get("/leaves", hrController.listLeaves);

router.get("/payroll/runs", requireAdminOrSuperAdmin, hrController.listPayrollRuns);

router.post("/leaves/apply", validateBody(z.object({
  leaveTypeId: z.string().uuid(),
  fromDate: z.string(),
  toDate: z.string(),
  totalDays: z.coerce.number().positive(),
  isHalfDay: z.boolean().default(false),
  reason: z.string().min(3),
})), hrController.applyLeaves);

router.post("/leaves/:id/review", requireAdminOrSuperAdmin, validateBody(z.object({
  status: z.enum(["APPROVED", "REJECTED"]),
})), hrController.reviewLeaves);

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
})), hrController.createSalaryStructures);

router.get("/advances", hrController.listAdvances);

router.get("/payroll/runs/:id/payslips", requireAdminOrSuperAdmin, hrController.getPayrollRunsPayslips);

router.post("/advances", validateBody(z.object({
  employeeId: z.string().uuid(),
  principalAmount: z.coerce.number().positive(),
  monthlyEmiDeduction: z.coerce.number().positive(),
  reason: z.string().optional(),
})), hrController.createAdvances);

router.post("/advances/:id/review", requireAdminOrSuperAdmin, validateBody(z.object({
  status: z.enum(["ACTIVE", "REJECTED"]),
  remarks: z.string().optional(),
})), hrController.reviewAdvances);

// --- Monthly Payroll Run (Filters hasFixedSalary = true + generates QR-verified Payslips!) ---
router.post("/payroll/run", requireAdminOrSuperAdmin, validateBody(z.object({
  month: z.coerce.number().int().min(1).max(12),
  year: z.coerce.number().int().min(2024).max(2100),
  branchId: z.string().uuid().optional().nullable(),
})), hrController.runPayroll);

router.post("/payroll/:id/disburse", requireSuperAdmin, hrController.disbursePayroll);

export default router;
