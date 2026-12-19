import { ALL_MODULE_CODES } from "@/common/constants/shortcuts";
import type { CompanyFormValues } from "../schemas/company.schema";

export const companyFormDefaults: CompanyFormValues = {
  code: "",
  name: "",
  legalName: "",
  primaryDomain: "",
  allowedDomainsText: "",
  logoUrl: "",
  accentColorHex: "#2563eb",
  dbHost: "127.0.0.1",
  dbPort: 3306,
  dbName: "",
  dbUser: "root",
  dbPassword: "",
  enabledModules: [...ALL_MODULE_CODES],
  status: "ACTIVE",
  autoProvisionDb: false,
};

export const COMPANY_STATUS_OPTIONS = [
  { label: "Active", value: "ACTIVE" },
  { label: "Provisioning", value: "PROVISIONING" },
  { label: "Suspended", value: "SUSPENDED" },
  { label: "Archived", value: "ARCHIVED" },
];
