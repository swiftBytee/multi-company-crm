import type { BranchFormValues } from "../schemas/branch.schema";

export const branchFormDefaults: BranchFormValues = {
  branchCode: "",
  name: "",
  phone: "",
  email: "",
  address: "",
  postOffice: "",
  policeStation: "",
  district: "",
  city: "",
  state: "West Bengal",
  stateCode: "19",
  pincode: "",
  latitude: undefined,
  longitude: undefined,
  geofenceRadiusMeters: 5,
  enforceStrictGeofence: true,
  isHeadOffice: false,
  useParentTheme: true,
};
