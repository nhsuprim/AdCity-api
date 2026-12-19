import jwt, { SignOptions } from "jsonwebtoken";
import { env } from "../config/env";
import { IJwtPayload } from "../interface/auth";

type Payload = Omit<IJwtPayload, "iat" | "exp">;

const signAccessToken = (payload: Payload) =>
    jwt.sign(payload, env.jwt.accessSecret, {
        expiresIn: env.jwt.accessExpiresIn as SignOptions["expiresIn"],
    });

const signRefreshToken = (payload: Payload) =>
    jwt.sign(payload, env.jwt.refreshSecret, {
        expiresIn: env.jwt.refreshExpiresIn as SignOptions["expiresIn"],
    });

// ভুল/মেয়াদোত্তীর্ণ হলে jsonwebtoken error throw করে — globalErrorHandler 401 বানায়
const verifyAccessToken = (token: string) => jwt.verify(token, env.jwt.accessSecret) as IJwtPayload;

const verifyRefreshToken = (token: string) => jwt.verify(token, env.jwt.refreshSecret) as IJwtPayload;

export const jwtHelper = {
    signAccessToken,
    signRefreshToken,
    verifyAccessToken,
    verifyRefreshToken,
};
