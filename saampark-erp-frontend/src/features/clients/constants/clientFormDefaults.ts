import type { ClientFormValues } from "../schemas/client.schema";

export const clientFormDefaults: ClientFormValues = {
  branchId: "",
  subBranchId: "",
  entityType: "ORGANIZATION",
  clientGroup: "",
  companyName: "",
  primaryContact: "",
  designation: "",
  proprietorName: "",
  dateOfBirth: "",
  hasPrivateLeadsAccess: false,
  phone: "",
  whatsappPhone: "",
  email: "",
  gstin: "",
  pan: "",
  pincode: "",
  postOffice: "",
  policeStation: "",
  city: "",
  district: "",
  state: "West Bengal",
  stateCode: "19",
  billingAddress: "",
  isReferred: false,
  referredByUserId: "",
  externalReferrerName: "",
  externalReferrerPhone: "",
};

export const ENTITY_TYPE_OPTIONS = [
  { label: "Organization / Company", value: "ORGANIZATION" },
  { label: "Individual", value: "INDIVIDUAL" },
];
