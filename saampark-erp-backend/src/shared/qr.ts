import QRCode from "qrcode";
import { PrismaClient, Prisma, VerifiableDocType } from "@prisma/client";
import { env } from "../config/env";

export async function buildVerifyUrl(db: PrismaClient | Prisma.TransactionClient, docType: string, documentNumber: string, token: string): Promise<string> {
  const setting = await db.companyGeneralSetting.findFirst({ select: { publicVerifyBaseUrl: true } });
  const base = (setting?.publicVerifyBaseUrl || env.PUBLIC_VERIFY_BASE_URL).replace(/\/+$/, "");
  const q = new URLSearchParams({ type: docType, id: documentNumber, token });
  return `${base}?${q.toString()}`;
}

export async function generateQrDataUrl(url: string): Promise<string> {
  return QRCode.toDataURL(url, { errorCorrectionLevel: "M", margin: 1, width: 220 });
}

export async function registerPublicQrDocument(
  db: PrismaClient | Prisma.TransactionClient,
  input: {
    docType: VerifiableDocType;
    documentNumber: string;
    verifyToken: string;
    entityId: string;
    branchId?: string | null;
    holderName: string;
    issuedDate: Date;
    isValid?: boolean;
    statusLabel: string;
    metaSummaryJson?: Prisma.InputJsonValue;
  }
) {
  return db.publicQrDocument.upsert({
    where: {
      docType_documentNumber: {
        docType: input.docType,
        documentNumber: input.documentNumber,
      },
    },
    update: {
      isValid: input.isValid ?? true,
      statusLabel: input.statusLabel,
      metaSummaryJson: input.metaSummaryJson,
    },
    create: {
      docType: input.docType,
      documentNumber: input.documentNumber,
      verifyToken: input.verifyToken,
      entityId: input.entityId,
      branchId: input.branchId ?? null,
      holderName: input.holderName,
      issuedDate: input.issuedDate,
      isValid: input.isValid ?? true,
      statusLabel: input.statusLabel,
      metaSummaryJson: input.metaSummaryJson,
    },
  });
}
