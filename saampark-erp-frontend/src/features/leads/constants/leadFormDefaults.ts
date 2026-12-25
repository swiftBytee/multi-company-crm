import type { LeadFormValues } from "../schemas/lead.schema";

export const leadFormDefaults: LeadFormValues = {
  branchId: "",
  subBranchId: "",
  entityType: "ORGANIZATION",
  businessName: "",
  businessVertical: "",
  primaryContact: "",
  phone: "",
  secondaryPhone: "",
  whatsappPhone: "",
  email: "",
  gstin: "",
  pincode: "",
  postOffice: "",
  policeStation: "",
  city: "",
  district: "",
  state: "West Bengal",
  address: "",
  source: "",
  interestedCatId: "",
  estimatedBudget: undefined,
  telecallerId: "",
  ownerId: "",
  assignedToId: "",
  isReferred: false,
  referredByUserId: "",
  referrerName: "",
  reminderDate: "",
  reminderTime: "",
  reminderNotes: "",
  isExistingCustomer: false,
  existingClientId: "",
};

export const LEAD_STAGES = [
  "NEW",
  "CONTACTED",
  "DISCUSSION",
  "QUALIFIED",
  "STORE_VISIT",
  "OFFICE_VISIT",
  "PROPOSAL_SENT",
  "NEGOTIATION",
  "WON",
  "LOST",
] as const;

export const LEAD_STAGE_OPTIONS = LEAD_STAGES.map((s) => ({
  value: s,
  label: s.replaceAll("_", " "),
}));

export const LEAD_SOURCE_OPTIONS = [
  "Social Media",
  "Meta Ads",
  "Google Ads",
  "Website Enquiry",
  "WhatsApp Inbound",
  "Field Visit",
  "Referral / Partner",
  "Cold Call",
].map((s) => ({ value: s, label: s }));
