import { z } from "zod";

export const clientSchema = z.object({
  branchId: z.string().uuid("Select a branch"),
  subBranchId: z.string().optional().nullable(),
  entityType: z.enum(["ORGANIZATION", "INDIVIDUAL"]),
  clientGroup: z.string().optional(),
  companyName: z.string().min(2, "Client / Company name is required"),
  primaryContact: z.string().min(1, "Primary contact is required"),
  designation: z.string().optional(),
  proprietorName: z.string().optional(),
  dateOfBirth: z.string().optional(),
  hasPrivateLeadsAccess: z.boolean(),
  phone: z.string().min(6, "Valid phone number is required"),
  whatsappPhone: z.string().optional(),
  email: z.string().email("Valid email").optional().or(z.literal("")),
  gstin: z.string().optional(),
  pan: z.string().optional(),
  pincode: z.string().optional(),
  postOffice: z.string().optional(),
  policeStation: z.string().optional(),
  city: z.string().optional(),
  district: z.string().optional(),
  state: z.string().min(1, "Select state"),
  stateCode: z.string().min(1, "State code derived automatically"),
  billingAddress: z.string().optional(),
  isReferred: z.boolean(),
  referredByUserId: z.string().optional().nullable(),
  externalReferrerName: z.string().optional(),
  externalReferrerPhone: z.string().optional(),
});

export type ClientFormValues = z.infer<typeof clientSchema>;

export interface ClientRecord {
  id: string;
  clientCode: string;
  branchId: string;
  subBranchId: string | null;
  entityType: "ORGANIZATION" | "INDIVIDUAL";
  clientGroup: string | null;
  companyName: string;
  primaryContact: string;
  designation?: string | null;
  proprietorName?: string | null;
  dateOfBirth?: string | null;
  hasPrivateLeadsAccess?: boolean;
  portalEnabled?: boolean;
  phone: string;
  whatsappPhone: string | null;
  email: string | null;
  gstin: string | null;
  pan: string | null;
  billingAddress: string | null;
  postOffice: string | null;
  policeStation: string | null;
  district: string | null;
  city: string | null;
  state: string | null;
  stateCode: string | null;
  pincode: string | null;
  isReferred: boolean;
  referredByUserId: string | null;
  externalReferrerName: string | null;
  externalReferrerPhone: string | null;
  referredByUser?: { id: string; fullName: string } | null;
  _count?: { projects: number; engagements: number; invoices: number; tickets: number; legalRecords: number };
}
