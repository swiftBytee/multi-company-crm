import { ExpenseApprovalStatus, Prisma, PrismaClient } from "@prisma/client";
import { getFinancialYear } from "./date";
import { nextDocumentNumber, round2 } from "./finance";

export async function recordAutoExpense(
  db: PrismaClient | Prisma.TransactionClient,
  input: {
    branchId?: string | null;
    subBranchId?: string | null;
    projectId?: string | null;
    categoryName: string;
    title: string;
    amount: number;
    gstInputAmount?: number;
    expenseDate?: Date;
    paymentMode?: string;
    vendorName?: string | null;
    notes?: string | null;
    approvedById?: string | null;
  }
) {
  const amt = round2(Number(input.amount || 0));
  if (amt <= 0) return null;

  let branchId = input.branchId || null;
  if (!branchId) {
    const hq = await db.branch.findFirst({
      where: { isActive: true },
      orderBy: [{ isHeadOffice: "desc" }, { createdAt: "asc" }],
      select: { id: true },
    });
    branchId = hq?.id || null;
  }
  if (!branchId) return null;

  let cat = await db.expenseCategory.findFirst({
    where: { name: input.categoryName, isPersonal: false },
  });
  if (!cat) {
    cat = await db.expenseCategory.create({
      data: { name: input.categoryName, isPersonal: false },
    });
  }

  const expenseCode = await nextDocumentNumber(db, {
    docType: "EXPENSE",
    prefix: "EXP",
    financialYear: getFinancialYear(input.expenseDate ?? new Date()),
    branchId,
  });

  return db.expense.create({
    data: {
      expenseCode,
      branchId,
      subBranchId: input.subBranchId ?? null,
      categoryId: cat.id,
      projectId: input.projectId ?? null,
      title: input.title.slice(0, 190),
      amount: amt,
      gstInputAmount: round2(Number(input.gstInputAmount || 0)),
      expenseDate: input.expenseDate ?? new Date(),
      paymentMode: input.paymentMode || "BANK_TRANSFER",
      vendorName: input.vendorName ?? null,
      approvalStatus: ExpenseApprovalStatus.APPROVED,
      approvedById: input.approvedById ?? null,
      notes: input.notes ?? null,
    },
  });
}
