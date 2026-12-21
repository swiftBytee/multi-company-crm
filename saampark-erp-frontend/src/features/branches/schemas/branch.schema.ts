import { z } from "zod";

export const branchSchema = z.object({
  branchCode: z.string().min(2).max(30),
  name: z.string().min(2),
  phone: z.string().optional(),
  email: z.string().email().optional().or(z.literal("")),
  address: z.string().min(2),
  postOffice: z.string().optional(),
  policeStation: z.string().optional(),
  district: z.string().optional(),
  city: z.string().min(1),
  state: z.string().min(1),
  stateCode: z.string().min(1),
  pincode: z.string().min(4),
  latitude: z.number().min(-90).max(90).optional().or(z.nan()),
  longitude: z.number().min(-180).max(180).optional().or(z.nan()),
  geofenceRadiusMeters: z.number().int().min(1).max(5000),
  enforceStrictGeofence: z.boolean(),
  isHeadOffice: z.boolean(),
  useParentTheme: z.boolean(),
});

export type BranchFormValues = z.infer<typeof branchSchema>;

export const subBranchSchema = z.object({
  branchId: z.string().uuid("Select a parent branch"),
  subBranchCode: z.string().min(2, "Sub-branch code required").max(30),
  name: z.string().min(2, "Sub-branch name required"),
  phone: z.string().optional(),
  email: z.string().email("Valid email").optional().or(z.literal("")),
  address: z.string().min(2, "Address required"),
  postOffice: z.string().optional(),
  policeStation: z.string().optional(),
  district: z.string().optional(),
  city: z.string().min(1, "City required"),
  state: z.string().min(1, "State required"),
  stateCode: z.string().min(1, "State code required"),
  pincode: z.string().min(4, "Pincode required"),
  latitude: z.number().min(-90).max(90).optional().or(z.nan()),
  longitude: z.number().min(-180).max(180).optional().or(z.nan()),
  geofenceRadiusMeters: z.number().int().min(1).max(5000),
  useParentGeofence: z.boolean(),
  enforceStrictGeofence: z.boolean(),
  useParentTheme: z.boolean(),
  useParentBillingProfile: z.boolean(),
});

export type SubBranchFormValues = z.infer<typeof subBranchSchema>;

export interface SubBranchRecord {
  id: string;
  branchId: string;
  subBranchCode: string;
  name: string;
  phone: string | null;
  email: string | null;
  address: string;
  postOffice: string | null;
  policeStation: string | null;
  district: string | null;
  city: string;
  state: string;
  stateCode: string;
  pincode: string;
  latitude: number | string | null;
  longitude: number | string | null;
  geofenceRadiusMeters: number;
  useParentGeofence: boolean;
  enforceStrictGeofence: boolean;
  useParentTheme: boolean;
  useParentBillingProfile: boolean;
  isActive: boolean;
  branch?: { id: string; name: string; branchCode: string };
}

export interface BranchRecord {
  id: string;
  branchCode: string;
  name: string;
  phone: string | null;
  email: string | null;
  address: string;
  postOffice: string | null;
  policeStation: string | null;
  district: string | null;
  city: string;
  state: string;
  stateCode: string;
  pincode: string;
  latitude: number | string | null;
  longitude: number | string | null;
  geofenceRadiusMeters: number;
  enforceStrictGeofence: boolean;
  isHeadOffice: boolean;
  useParentTheme: boolean;
  subBranches?: SubBranchRecord[];
}
