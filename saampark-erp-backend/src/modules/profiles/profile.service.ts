import { EmployeeCategory, EmploymentStatus, EmploymentType, PrismaClient, WorkMode } from "@prisma/client";
import { AppError } from "../../shared/errors";
import { nextDocumentNumber } from "../../shared/finance";
import { getFinancialYear } from "../../shared/date";

export async function ensureUserEmployeeProfile(db: PrismaClient, userId: string) {
  const existing = await db.employeeProfile.findUnique({ where: { userId } });
  if (existing) return existing;

  const user = await db.tenantUserRef.findUnique({
    where: { id: userId },
    include: { branchAccess: { orderBy: { isDefault: "desc" }, take: 1 } },
  });
  if (!user) throw new AppError(404, "User not found");

  let branchId: string | undefined = user.branchAccess[0]?.branchId;
  if (!branchId) {
    const hq = await db.branch.findFirst({ where: { isActive: true }, orderBy: [{ isHeadOffice: "desc" }, { createdAt: "asc" }], select: { id: true } });
    branchId = hq?.id;
  }
  if (!branchId) throw new AppError(400, "Create at least one company branch before uploading KYC");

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
      employeeCategory: EmployeeCategory.FIXED_SALARY,
      workMode: WorkMode.OFFICE,
      employmentStatus: EmploymentStatus.ACTIVE,
      dateOfJoining: user.createdAt,
    },
  });
}
