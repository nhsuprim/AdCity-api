import { NextFunction, Request, Response } from "express";
import { authService } from "./auth.services";
import { sendSuccess } from "../../helpers/ApiResponse";
import { cookieHelper, DEVICE_COOKIE, REFRESH_TOKEN_COOKIE } from "../../utils/cookie";
import type { DeviceMeta } from "./auth.services";

const metaOf = (req: Request): DeviceMeta => ({
    userAgent: req.get("user-agent") ?? null,
    ip: req.ip ?? null,
    deviceToken: req.cookies?.[DEVICE_COOKIE] ?? null,
});

const login = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await authService.login(req.body, metaOf(req));

        // চেনা device — OTP ছাড়াই login
        if (!result.otpRequired) {
            cookieHelper.setAuthCookies(res, result.tokens);
            return sendSuccess(res, 200, {
                message: "Logged in successfully",
                data: { otpRequired: false, user: result.user },
            });
        }

        return sendSuccess(res, 200, {
            message: "A verification code has been sent to your email",
            data: { otpRequired: true, ...result.otp },
        });
    } catch (error) {
        next(error);
    }
};

const verifyLoginOtp = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { tokens, user, deviceToken } = await authService.verifyLoginOtp(req.body, metaOf(req));

        cookieHelper.setAuthCookies(res, tokens);
        cookieHelper.setDeviceCookie(res, deviceToken);

        return sendSuccess(res, 200, {
            message: "Logged in successfully",
            data: user,
        });
    } catch (error) {
        next(error);
    }
};

const resendOtp = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await authService.resendOtp(req.body);

        return sendSuccess(res, 200, {
            message: "A new code has been sent to your email",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const refreshToken = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const tokens = await authService.refreshToken(req.cookies?.[REFRESH_TOKEN_COOKIE]);

        cookieHelper.setAuthCookies(res, tokens);

        return sendSuccess(res, 200, {
            message: "Token refreshed",
            data: null,
        });
    } catch (error) {
        cookieHelper.clearAuthCookies(res);
        next(error);
    }
};

const logout = async (req: Request, res: Response, next: NextFunction) => {
    try {
        await authService.logout(req.cookies?.[REFRESH_TOKEN_COOKIE]);

        cookieHelper.clearAuthCookies(res);

        return sendSuccess(res, 200, {
            message: "Logged out successfully",
            data: null,
        });
    } catch (error) {
        next(error);
    }
};

const getMe = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await authService.getMe(req.user!.id);

        return sendSuccess(res, 200, {
            message: "Profile retrieved successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const updateMe = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await authService.updateMe(req.user!.id, req.body);

        return sendSuccess(res, 200, {
            message: "Profile updated successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const changePassword = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const tokens = await authService.changePassword(req.user!.id, req.body, metaOf(req));

        cookieHelper.setAuthCookies(res, tokens);

        return sendSuccess(res, 200, {
            message: "Password changed successfully",
            data: null,
        });
    } catch (error) {
        next(error);
    }
};

const forgotPassword = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await authService.forgotPassword(req.body);

        return sendSuccess(res, 200, {
            message: "If this email is registered, a reset code has been sent",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const resetPassword = async (req: Request, res: Response, next: NextFunction) => {
    try {
        await authService.resetPassword(req.body);

        cookieHelper.clearAuthCookies(res);

        return sendSuccess(res, 200, {
            message: "Password reset successfully. Please log in",
            data: null,
        });
    } catch (error) {
        next(error);
    }
};

export const authController = {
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
