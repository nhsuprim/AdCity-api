import { UserType } from "@prisma/client";

// authenticate middleware req.user-এ এটা বসায়
export interface IAuthUser {
    id: string;
    email: string;
    name: string;
    type: UserType;
    roleId: string | null;
    permissions: string[];
}

// JWT payload
export interface IJwtPayload {
    id: string;
    email: string;
    type: UserType;
    sid?: string; // refresh token-এ — কোন device-এর session
    iat?: number;
    exp?: number;
}
