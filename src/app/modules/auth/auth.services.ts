import crypto from "crypto";
import { OtpPurpose } from "@prisma/client";
import { prisma } from "../../config/db";
import { env } from "../../config/env";
import { ApiError } from "../../helpers/ApiError";
import { hash } from "../../utils/hash";
import { jwtHelper } from "../../utils/jwt";
import { generateOtp } from "../../utils/otp";
import { emailService } from "../../utils/emailService";

// ---------------- Helpers ----------------

// password-সহ sensitive field বাদ দিয়ে profile
const profileSelect = {
    id: true,
    name: true,
    email: true,
    phone: true,
    avatar: true,
    type: true,
    status: true,
    lastLoginAt: true,
    createdAt: true,
    role: {
        select: {
            id: true,
            name: true,
            permissions: { select: { key: true } },
        },
    },
} as const;

const formatProfile = <T extends { role: { id: string; name: string; permissions: { key: string }[] } | null }>(
    user: T,
) => {
    const { role, ...rest } = user;
    return {
        ...rest,
        role: role ? { id: role.id, name: role.name } : null,
        permissions: role?.permissions.map((p) => p.key) ?? [],
    };
};

// ---------------- Session (প্রতি device আলাদা) ----------------

export type DeviceMeta = { userAgent?: string | null; ip?: string | null; deviceToken?: string | null };

const DAY = 24 * 60 * 60 * 1000;
// একসাথে দুই tab refresh করলে আগের token এতক্ষণ চলে — নইলে দুটোই logout হতো
const ROTATION_GRACE_MS = 2 * 60 * 1000;

type TokenUser = { id: string; email: string; type: "SUPER_ADMIN" | "STAFF" };
const payloadOf = (user: TokenUser) => ({ id: user.id, email: user.email, type: user.type });
const idleUntil = () => new Date(Date.now() + env.session.idleDays * DAY);
const short = (v?: string | null, max = 300) => (v ? v.slice(0, max) : null);

// নতুন login → নতুন session (অন্য device-এর login থাকে)
const startSession = async (user: TokenUser, meta: DeviceMeta) => {
    // মেয়াদ পেরোনো পুরোনো session পরিষ্কার
    await prisma.userSession.deleteMany({ where: { userId: user.id, expiresAt: { lt: new Date() } } });

    const session = await prisma.userSession.create({
        data: {
            userId: user.id,
            tokenHash: "pending",
            userAgent: short(meta.userAgent),
            ip: short(meta.ip, 64),
            expiresAt: idleUntil(),
        },
    });
    const refreshToken = jwtHelper.signRefreshToken({ ...payloadOf(user), sid: session.id });
    await prisma.userSession.update({ where: { id: session.id }, data: { tokenHash: hash.sha256(refreshToken) } });
    return { accessToken: jwtHelper.signAccessToken(payloadOf(user)), refreshToken, sessionId: session.id };
};

// OTP পার হওয়া browser মনে রাখা — পরের বার শুধু password
const trustDevice = async (userId: string, meta: DeviceMeta) => {
    const token =
        meta.deviceToken && meta.deviceToken.length >= 32 ? meta.deviceToken : crypto.randomBytes(32).toString("hex");
    const tokenHash = hash.sha256(token);
    const data = {
        userAgent: short(meta.userAgent),
        ip: short(meta.ip, 64),
        lastUsedAt: new Date(),
        expiresAt: new Date(Date.now() + env.session.trustedDeviceDays * DAY),
    };
    await prisma.trustedDevice.upsert({
        where: { tokenHash_userId: { tokenHash, userId } },
        create: { userId, tokenHash, ...data },
        update: data,
    });
    return token;
};

const isTrustedDevice = async (userId: string, deviceToken?: string | null) => {
    if (!deviceToken) return false;
    const device = await prisma.trustedDevice.findUnique({
        where: { tokenHash_userId: { tokenHash: hash.sha256(deviceToken), userId } },
    });
    if (!device || device.expiresAt.getTime() < Date.now()) return false;
    await prisma.trustedDevice.update({
        where: { id: device.id },
        data: { lastUsedAt: new Date(), expiresAt: new Date(Date.now() + env.session.trustedDeviceDays * DAY) },
    });
    return true;
};

const loginResult = async (user: TokenUser, meta: DeviceMeta) => {
    const tokens = await startSession(user, meta);
    const updated = await prisma.user.update({
        where: { id: user.id },
        data: { lastLoginAt: new Date() },
        select: profileSelect,
    });
    return { tokens, user: formatProfile(updated) };
};

// নতুন OTP বানিয়ে email পাঠায় (cooldown চেক সহ)
const createAndSendOtp = async (user: { id: string; name: string; email: string }, purpose: OtpPurpose) => {
    const last = await prisma.otp.findFirst({
        where: { userId: user.id, purpose },
        orderBy: { createdAt: "desc" },
    });

    if (last) {
        const secondsSince = (Date.now() - last.createdAt.getTime()) / 1000;
        const wait = Math.ceil(env.otp.resendCooldownSeconds - secondsSince);
        if (wait > 0) {
            throw ApiError.tooManyRequests(`Please wait ${wait} seconds before requesting a new code`);
        }
    }

    // আগের OTP সব মুছে নতুন একটা
    await prisma.otp.deleteMany({ where: { userId: user.id, purpose } });

    const code = generateOtp();
    await prisma.otp.create({
        data: {
            userId: user.id,
            purpose,
            codeHash: await hash.hashPassword(code),
            expiresAt: new Date(Date.now() + env.otp.expiresMinutes * 60 * 1000),
        },
    });

    const mail = emailService.otpTemplate({
        name: user.name,
        otp: code,
        purpose,
        expiresMinutes: env.otp.expiresMinutes,
    });
    try {
        await emailService.sendEmail({ to: user.email, ...mail });
    } catch (error) {
        // email না গেলে OTP মুছে দিই — নইলে cooldown-এ আটকে থাকত
        console.error("📧 OTP email failed:", error);
        await prisma.otp.deleteMany({ where: { userId: user.id, purpose } });
        throw new ApiError(503, "Could not send verification email. Please try again later");
    }

    return {
        email: user.email,
        expiresInSeconds: env.otp.expiresMinutes * 60,
        resendAfterSeconds: env.otp.resendCooldownSeconds,
    };
};

// OTP যাচাই — ভুল হলে attempts বাড়ে, সীমা পেরোলে OTP বাতিল
const consumeOtp = async (userId: string, purpose: OtpPurpose, code: string) => {
    const otp = await prisma.otp.findFirst({
        where: { userId, purpose },
        orderBy: { createdAt: "desc" },
    });

    if (!otp) throw ApiError.badRequest("No code found. Please request a new one");

    if (otp.expiresAt.getTime() < Date.now()) {
        await prisma.otp.delete({ where: { id: otp.id } });
        throw ApiError.badRequest("Code has expired. Please request a new one");
    }

    if (otp.attempts >= env.otp.maxAttempts) {
        await prisma.otp.delete({ where: { id: otp.id } });
        throw ApiError.tooManyRequests("Too many wrong attempts. Please request a new code");
    }

    const isMatch = await hash.comparePassword(code, otp.codeHash);
    if (!isMatch) {
        const updated = await prisma.otp.update({
            where: { id: otp.id },
            data: { attempts: { increment: 1 } },
        });
        const left = env.otp.maxAttempts - updated.attempts;
        throw ApiError.badRequest(
            left > 0 ? `Invalid code. ${left} attempt(s) left` : "Invalid code. Please request a new one",
        );
    }

    await prisma.otp.deleteMany({ where: { userId, purpose } });
};

// ---------------- Login (step 1: email + password → OTP) ----------------

const login = async (payload: { email: string; password: string }, meta: DeviceMeta = {}) => {
    const user = await prisma.user.findUnique({ where: { email: payload.email } });

    // email আছে কিনা বোঝা না যায় — তাই একই message
    if (!user || !(await hash.comparePassword(payload.password, user.password))) {
        throw ApiError.unauthorized("Invalid email or password");
    }

    if (user.status === "BLOCKED") {
        throw ApiError.forbidden("Your account has been blocked. Contact admin");
    }

    // এই browser-এ আগে OTP দিয়ে login হয়েছে → OTP লাগবে না
    if (await isTrustedDevice(user.id, meta.deviceToken)) {
        return { otpRequired: false as const, ...(await loginResult(user, meta)) };
    }

    return { otpRequired: true as const, otp: await createAndSendOtp(user, "LOGIN") };
};

// ---------------- Login (step 2: OTP → token) ----------------

const verifyLoginOtp = async (payload: { email: string; otp: string }, meta: DeviceMeta = {}) => {
    const user = await prisma.user.findUnique({ where: { email: payload.email } });
    if (!user) throw ApiError.badRequest("Invalid code");

    if (user.status === "BLOCKED") {
        throw ApiError.forbidden("Your account has been blocked. Contact admin");
    }

    await consumeOtp(user.id, "LOGIN", payload.otp);

    const deviceToken = await trustDevice(user.id, meta);
    return { ...(await loginResult(user, meta)), deviceToken };
};

// ---------------- Resend OTP ----------------

const resendOtp = async (payload: { email: string; purpose: OtpPurpose }) => {
    const user = await prisma.user.findUnique({ where: { email: payload.email } });

    if (!user || user.status === "BLOCKED") {
        // forgot-password-এ email আছে কিনা ফাঁস না করতে
        if (payload.purpose === "RESET_PASSWORD") {
            return {
                email: payload.email,
                expiresInSeconds: env.otp.expiresMinutes * 60,
                resendAfterSeconds: env.otp.resendCooldownSeconds,
            };
        }
        throw ApiError.badRequest("Unable to resend code");
    }

    // LOGIN OTP শুধু তখনই resend হবে যদি password ধাপ আগে পার হয়ে থাকে
    // (নইলে যে কেউ শুধু email দিয়ে inbox-এ spam করতে পারত)
    const existing = await prisma.otp.findFirst({
        where: {
            userId: user.id,
            purpose: payload.purpose,
            createdAt: { gte: new Date(Date.now() - 15 * 60 * 1000) },
        },
    });
    if (!existing) {
        throw ApiError.badRequest("Session expired. Please start again");
    }

    return createAndSendOtp(user, payload.purpose);
};

// ---------------- Refresh token ----------------

const expired = () => ApiError.unauthorized("Session expired. Please log in again");

// refresh — শুধু এই device-এর session; ব্যবহার করলে মেয়াদ আবার পুরো হয়
const refreshToken = async (token: string | undefined) => {
    if (!token) throw expired();

    let decoded;
    try {
        decoded = jwtHelper.verifyRefreshToken(token);
    } catch {
        throw expired();
    }
    // পুরোনো (session-এর আগের) token — আর চলে না, আবার login
    if (!decoded.sid || !/^[a-f\d]{24}$/i.test(decoded.sid)) throw expired();

    const session = await prisma.userSession.findUnique({ where: { id: decoded.sid } });
    if (!session || session.userId !== decoded.id || session.expiresAt.getTime() < Date.now()) throw expired();

    const user = await prisma.user.findUnique({ where: { id: session.userId } });
    if (!user) throw expired();
    if (user.status === "BLOCKED") {
        await prisma.userSession.deleteMany({ where: { userId: user.id } });
        throw ApiError.forbidden("Your account has been blocked. Contact admin");
    }

    const presented = hash.sha256(token);
    const accessToken = jwtHelper.signAccessToken(payloadOf(user));

    // অন্য tab এইমাত্র refresh করেছে — refresh cookie ওটাই থাকুক, শুধু access token
    if (
        session.prevTokenHash &&
        session.prevValidUntil &&
        session.prevValidUntil.getTime() > Date.now() &&
        hash.safeEqual(presented, session.prevTokenHash)
    ) {
        return { accessToken, refreshToken: null };
    }

    if (!hash.safeEqual(presented, session.tokenHash)) throw expired();

    // rotation — নতুন refresh token, আগেরটা কিছুক্ষণ চলে
    const refreshToken = jwtHelper.signRefreshToken({ ...payloadOf(user), sid: session.id });
    await prisma.userSession.update({
        where: { id: session.id },
        data: {
            tokenHash: hash.sha256(refreshToken),
            prevTokenHash: session.tokenHash,
            prevValidUntil: new Date(Date.now() + ROTATION_GRACE_MS),
            lastUsedAt: new Date(),
            expiresAt: idleUntil(),
        },
    });
    return { accessToken, refreshToken };
};

// ---------------- Logout ----------------

// শুধু এই device logout — device মনে থাকে, তাই পরের বার শুধু password
const logout = async (token: string | undefined) => {
    if (!token) return;
    try {
        const decoded = jwtHelper.verifyRefreshToken(token);
        if (decoded.sid) await prisma.userSession.deleteMany({ where: { id: decoded.sid, userId: decoded.id } });
    } catch {
        // token ভুল/মেয়াদোত্তীর্ণ হলেও cookie মুছে logout সফল ধরা হবে
    }
};

// ---------------- Me ----------------

const getMe = async (userId: string) => {
    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: profileSelect,
    });
    if (!user) throw ApiError.notFound("User not found");
    return formatProfile(user);
};

const updateMe = async (userId: string, payload: { name?: string; phone?: string | null }) => {
    const user = await prisma.user.update({
        where: { id: userId },
        data: payload,
        select: profileSelect,
    });
    return formatProfile(user);
};

// ---------------- Change password (logged in) ----------------

const changePassword = async (
    userId: string,
    payload: { currentPassword: string; newPassword: string },
    meta: DeviceMeta = {},
) => {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw ApiError.notFound("User not found");

    const isMatch = await hash.comparePassword(payload.currentPassword, user.password);
    if (!isMatch) throw ApiError.badRequest("Current password is incorrect");

    // passwordChangedAt এক সেকেন্ড আগে রাখা হয় যাতে এই device-এর নতুন token বাতিল না হয়
    await prisma.user.update({
        where: { id: userId },
        data: {
            password: await hash.hashPassword(payload.newPassword),
            passwordChangedAt: new Date(Date.now() - 1000),
        },
    });

    // অন্য সব device logout, এই device-এ নতুন session
    await prisma.userSession.deleteMany({ where: { userId } });
    const { accessToken, refreshToken } = await startSession(user, meta);
    return { accessToken, refreshToken };
};

// ---------------- Forgot password (step 1: email → OTP) ----------------

const forgotPassword = async (payload: { email: string }) => {
    const user = await prisma.user.findUnique({ where: { email: payload.email } });

    // user না থাকলেও একই response — কোন email registered তা ফাঁস হয় না
    if (!user || user.status === "BLOCKED") {
        return {
            email: payload.email,
            expiresInSeconds: env.otp.expiresMinutes * 60,
            resendAfterSeconds: env.otp.resendCooldownSeconds,
        };
    }

    return createAndSendOtp(user, "RESET_PASSWORD");
};

// ---------------- Forgot password (step 2: OTP + new password) ----------------

const resetPassword = async (payload: { email: string; otp: string; newPassword: string }) => {
    const user = await prisma.user.findUnique({ where: { email: payload.email } });
    if (!user) throw ApiError.badRequest("Invalid code");

    await consumeOtp(user.id, "RESET_PASSWORD", payload.otp);

    await prisma.user.update({
        where: { id: user.id },
        data: {
            password: await hash.hashPassword(payload.newPassword),
            passwordChangedAt: new Date(),
        },
    });
    await prisma.userSession.deleteMany({ where: { userId: user.id } }); // সব device থেকে logout

    return null;
};

export const authService = {
    login,
    verifyLoginOtp,
    resendOtp,
    refreshToken,
    logout,
    getMe,
    updateMe,
    changePassword,
    forgotPassword,
    resetPassword,
};
