import { PrismaClient, BillingTaxType, DiscountType, Prisma } from "@prisma/client";

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function computeLineTax(params: {
  billingType: BillingTaxType;
  quantity: number;
  unitRate: number;
  discountAmount?: number;
  gstRate: number;
  issuerStateCode: string;
  placeOfSupplyStateCode?: string | null;
}) {
  const gross = round2(params.quantity * params.unitRate);
  const disc = round2(params.discountAmount ?? 0);
  const taxableAmount = Math.max(0, round2(gross - disc));

  if (params.billingType === BillingTaxType.NON_GST || params.gstRate <= 0) {
    return { taxableAmount, cgstAmount: 0, sgstAmount: 0, igstAmount: 0, totalAmount: taxableAmount, gstRate: 0 };
  }

  const sameState =
    !params.placeOfSupplyStateCode ||
    params.placeOfSupplyStateCode.trim() === params.issuerStateCode.trim();
  const totalTax = round2((taxableAmount * params.gstRate) / 100);

  if (sameState) {
    const half = round2(totalTax / 2);
    const sgst = round2(totalTax - half);
    return { taxableAmount, cgstAmount: half, sgstAmount: sgst, igstAmount: 0, totalAmount: round2(taxableAmount + totalTax), gstRate: params.gstRate };
  }

  return { taxableAmount, cgstAmount: 0, sgstAmount: 0, igstAmount: totalTax, totalAmount: round2(taxableAmount + totalTax), gstRate: params.gstRate };
}

export function applyHeaderDiscount(subtotal: number, type: DiscountType, value: number): number {
  if (value <= 0) return 0;
  if (type === DiscountType.PERCENTAGE) return Math.min(subtotal, round2((subtotal * value) / 100));
  return Math.min(subtotal, round2(value));
}

export async function nextDocumentNumber(
  db: PrismaClient | Prisma.TransactionClient,
  params: { docType: string; prefix: string; financialYear: string; branchId?: string | null; subBranchId?: string | null; padding?: number }
): Promise<string> {
  const scopeKey = params.subBranchId
    ? `SUB_BRANCH:${params.subBranchId}`
    : params.branchId
      ? `BRANCH:${params.branchId}`
      : "COMPANY";

  const currentYY = String(new Date().getFullYear() % 100).padStart(2, "0");
  const fullPrefix = `${params.prefix}-${params.financialYear}-${currentYY}`;
  const pad = params.padding ?? 2;
  const seq = await db.documentSequence.upsert({
    where: {
      scopeKey_docType_financialYear: {
        scopeKey,
        docType: params.docType,
        financialYear: params.financialYear,
      },
    },
    update: {
      lastNumber: { increment: 1 },
      prefix: fullPrefix,
      paddingLength: pad,
    },
    create: {
      scopeKey,
      branchId: params.branchId ?? null,
      subBranchId: params.subBranchId ?? null,
      docType: params.docType,
      financialYear: params.financialYear,
      prefix: fullPrefix,
      lastNumber: 1,
      paddingLength: pad,
    },
  });

  return `${fullPrefix}${String(seq.lastNumber).padStart(pad, "0")}`;
}
