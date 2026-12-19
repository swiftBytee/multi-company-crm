import jwt, { SignOptions } from "jsonwebtoken";
import { env } from "../config/env";

export interface TenantSessionPayload {
  sub: string;             // TenantUserRef.id
  masterUserId: string;
  email: string;
  fullName: string;
  isSuperAdmin: boolean;
  linkedClientId: string | null;
  companyId: string;
  companyCode: string;
  domain: string;
  activeRoleId: string;
  activeRoleName: string;
  activeRoleSlug: string;
  enabledModules: string[];
}

export function signTenantToken(payload: TenantSessionPayload): string {
  return jwt.sign(payload, env.TENANT_JWT_SECRET, {
    expiresIn: env.TENANT_JWT_EXPIRES_IN as SignOptions["expiresIn"],
  });
}

export function verifyTenantToken(token: string): TenantSessionPayload {
  return jwt.verify(token, env.TENANT_JWT_SECRET) as TenantSessionPayload;
}
