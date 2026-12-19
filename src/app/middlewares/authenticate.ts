import { NextFunction, Request, Response } from "express";
import { prisma } from "../config/db";
import { ApiError } from "../helpers/ApiError";
import { jwtHelper } from "../utils/jwt";
import { ACCESS_TOKEN_COOKIE } from "../utils/cookie";
import { IAuthUser } from "../interface/auth";

/**
 * login করা user-এর তথ্য অল্প সময় memory-তে রাখা হয় — প্রতি request-এ database-এ যেতে হয় না
 * (🔔-র মতো বারবার আসা request-এ server-এর চাপ কমে)।
 * user / role / password বদলালে পুরো cache সাথে সাথে মুছে যায় (clearAuthCacheOnWrite),
 * তাই block বা permission বদল সাথে সাথেই কার্যকর থাকে।
 */
const TTL_MS = 10 * 1000;
const MAX_ENTRIES = 1000;

type Cached = {
    user: IAuthUser;
    status: string;
    passwordChangedAt: Date | null;
    expires: number;
};
const cache = new Map<string, Cached>();

export const clearAuthCache = () => cache.clear();

// user / role / auth route-এ কিছু বদলালে (GET ছাড়া) কাজ শেষ হওয়ার পর cache মোছে
export const clearAuthCacheOnWrite = (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== "GET") res.on("finish", clearAuthCache);
    next();
};

const loadUser = async (id: string): Promise<Cached | null> => {
    const hit = cache.get(id);
    if (hit && hit.expires > Date.now()) return hit;

    const user = await prisma.user.findUnique({
        where: { id },
        select: {
            id: true,
            email: true,
            name: true,
            type: true,
            roleId: true,
            status: true,
            passwordChangedAt: true,
            role: { select: { permissions: { select: { key: true } } } },
        },
    });
    if (!user) {
        cache.delete(id);
        return null;
    }
    const entry: Cached = {
        user: {
            id: user.id,
            email: user.email,
            name: user.name,
            type: user.type,
            roleId: user.roleId,
            permissions: user.role?.permissions.map((p) => p.key) ?? [],
        },
        status: user.status,
        passwordChangedAt: user.passwordChangedAt,
        expires: Date.now() + TTL_MS,
    };
    if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value as string);
    cache.set(id, entry);
    return entry;
};

export const authenticate = async (req: Request, _res: Response, next: NextFunction) => {
    try {
        const token = req.cookies?.[ACCESS_TOKEN_COOKIE];
        if (!token) throw ApiError.unauthorized("You are not logged in");

        const decoded = jwtHelper.verifyAccessToken(token);

        const found = await loadUser(decoded.id);
        if (!found) throw ApiError.unauthorized("User no longer exists");

        if (found.status === "BLOCKED") {
            throw ApiError.forbidden("Your account has been blocked");
        }

        // token issue হওয়ার পর password বদলালে পুরনো token বাতিল
        if (found.passwordChangedAt && decoded.iat) {
            const changedAt = Math.floor(found.passwordChangedAt.getTime() / 1000);
            if (decoded.iat < changedAt) {
                throw ApiError.unauthorized("Password was changed recently. Please log in again");
            }
        }

        req.user = found.user;
        next();
    } catch (error) {
        next(error);
    }
};
