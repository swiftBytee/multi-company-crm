import jwt, { SignOptions } from "jsonwebtoken";
import { env } from "../config/env";

export interface GroupTokenPayload {
  sub: string;
  email: string;
  fullName: string;
  isSuperAdmin: boolean;
  purpose: "CONTROL_PLANE" | "TENANT_SELECTOR" | "GROUP_HANDOFF";
}

export function signGroupToken(payload: GroupTokenPayload, expiresIn?: SignOptions["expiresIn"]): string {
  return jwt.sign(payload, env.GROUP_JWT_SECRET, {
    expiresIn: (expiresIn ?? env.GROUP_JWT_EXPIRES_IN) as SignOptions["expiresIn"],
  });
}

export function verifyGroupToken(token: string): GroupTokenPayload {
  return jwt.verify(token, env.GROUP_JWT_SECRET) as GroupTokenPayload;
}
