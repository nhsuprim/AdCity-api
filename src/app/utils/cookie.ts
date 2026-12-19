import { CookieOptions, Response } from "express";
import { env } from "../config/env";

export const ACCESS_TOKEN_COOKIE = "accessToken";
export const REFRESH_TOKEN_COOKIE = "refreshToken";
export const DEVICE_COOKIE = "adcityDevice"; // OTP দিয়ে login হওয়া browser চেনার জন্য

const DAY = 24 * 60 * 60 * 1000;
const ACCESS_MAX_AGE = 15 * 60 * 1000; // ১৫ মিনিট

const baseOptions = (): CookieOptions => ({
    httpOnly: true,
    // sameSite "none" হলে browser secure বাধ্যতামূলক চায়
    secure: env.isProduction || env.cookie.sameSite === "none",
    sameSite: env.cookie.sameSite,
    path: "/",
});

// refreshToken না থাকলে শুধু access token বদলায় (অন্য tab আগেই নতুন refresh token পেয়েছে)
const setAuthCookies = (res: Response, tokens: { accessToken: string; refreshToken?: string | null }) => {
    res.cookie(ACCESS_TOKEN_COOKIE, tokens.accessToken, {
        ...baseOptions(),
        maxAge: ACCESS_MAX_AGE,
    });
    if (tokens.refreshToken) {
        res.cookie(REFRESH_TOKEN_COOKIE, tokens.refreshToken, {
            ...baseOptions(),
            maxAge: env.session.idleDays * DAY,
        });
    }
};

const setDeviceCookie = (res: Response, token: string) => {
    res.cookie(DEVICE_COOKIE, token, { ...baseOptions(), maxAge: env.session.trustedDeviceDays * DAY });
};

const clearAuthCookies = (res: Response) => {
    res.clearCookie(ACCESS_TOKEN_COOKIE, baseOptions());
    res.clearCookie(REFRESH_TOKEN_COOKIE, baseOptions());
};

export const cookieHelper = {
    setAuthCookies,
    clearAuthCookies,
    setDeviceCookie,
};
