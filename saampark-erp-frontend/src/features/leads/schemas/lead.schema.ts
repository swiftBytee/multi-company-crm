import { z } from "zod";

export const leadSchema = z.object({
  branchId: z.string().uuid("Select branch"),
  subBranchId: z.string().optional().nullable(),
  entityType: z.enum(["ORGANIZATION", "INDIVIDUAL"]),
  businessName: z.string().min(2, "Business / Lead name required"),
  businessVertical: z.string().optional(),
  primaryContact: z.string().min(1, "Contact person required"),
  phone: z.string().min(6, "Valid phone required"),
  secondaryPhone: z.string().optional(),
  whatsappPhone: z.string().optional(),
  email: z.string().email("Valid email").optional().or(z.literal("")),
  gstin: z.string().optional(),
  pincode: z.string().optional(),
  postOffice: z.string().optional(),
  policeStation: z.string().optional(),
  city: z.string().optional(),
  district: z.string().optional(),
  state: z.string().optional(),
  address: z.string().optional(),
  source: z.string().optional(),
  interestedCatId: z.string().optional().nullable(),
  estimatedBudget: z.number().min(0).optional().or(z.nan()),
  telecallerId: z.string().optional().nullable(),
  ownerId: z.string().optional().nullable(),
  assignedToId: z.string().optional().nullable(),
  isReferred: z.boolean(),
  referredByUserId: z.string().optional().nullable(),
  referrerName: z.string().optional(),
  reminderDate: z.string().optional(),
  reminderTime: z.string().optional(),
  reminderNotes: z.string().optional(),
  isExistingCustomer: z.boolean().optional(),
  existingClientId: z.string().optional().nullable(),
});

export type LeadFormValues = z.infer<typeof leadSchema>;

export interface LeadStageEntry {
  id: string;
  fromStatus: string | null;
  toStatus: string;
  remarks: string | null;
  durationMinutes: number | null;
  changedAt: string;
  changedBy?: { id: string; fullName: string } | null;
}

export interface LeadRecord {
  id: string;
  leadCode: string;
  branchId: string;
  subBranchId?: string | null;
  entityType: "ORGANIZATION" | "INDIVIDUAL";
  businessName: string;
  businessVertical: string | null;
  primaryContact: string;
  phone: string;
  secondaryPhone?: string | null;
  whatsappPhone: string | null;
  email: string | null;
  gstin: string | null;
  address: string | null;
  postOffice: string | null;
  policeStation: string | null;
  district: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  source: string | null;
  interestedCatId: string | null;
  estimatedBudget: number | string | null;
  status: string;
  telecallerId: string | null;
  ownerId: string | null;
  assignedToId: string | null;
  isReferred: boolean;
  referredByUserId: string | null;
  referrerName: string | null;
  reminderDate: string | null;
  reminderTime: string | null;
  reminderNotes: string | null;
  isLocked: boolean;
  lockedReason: string | null;
  isExistingCustomer?: boolean;
  existingClientId?: string | null;
  existingClient?: { id: string; clientCode: string; companyName: string } | null;
  convertedClientId: string | null;
  telecaller?: { id: string; fullName: string; avatarUrl?: string | null } | null;
  owner?: { id: string; fullName: string; avatarUrl?: string | null } | null;
  assignedTo?: { id: string; fullName: string; avatarUrl?: string | null } | null;
  createdAt?: string;
  branch?: { id: string; name: string; branchCode: string } | null;
  subBranch?: { id: string; name: string; subBranchCode: string } | null;
  interestedCat?: { id: string; name: string } | null;
  stageHistory?: LeadStageEntry[];
}
