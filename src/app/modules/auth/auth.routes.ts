import express from "express";
import { authController } from "./auth.controllers";
import { authValidation } from "./auth.validation";
import { authenticate, clearAuthCacheOnWrite } from "../../middlewares/authenticate";
import { validateRequest } from "../../middlewares/validateRequest";
import { authLimiter } from "../../middlewares/rateLimiter";

const router = express.Router();

// user / role / password বদলালে login cache মুছে যায়
router.use(clearAuthCacheOnWrite);

// ---- Public ----
router.post("/login", authLimiter, validateRequest(authValidation.login), authController.login);

router.post("/verify-otp", authLimiter, validateRequest(authValidation.verifyLoginOtp), authController.verifyLoginOtp);

router.post("/resend-otp", authLimiter, validateRequest(authValidation.resendOtp), authController.resendOtp);

router.post(
    "/forgot-password",
    authLimiter,
    validateRequest(authValidation.forgotPassword),
    authController.forgotPassword,
);

router.post(
    "/reset-password",
    authLimiter,
    validateRequest(authValidation.resetPassword),
    authController.resetPassword,
);

router.post("/refresh-token", authController.refreshToken);
router.post("/logout", authController.logout);

// ---- Logged in ----
router.get("/me", authenticate, authController.getMe);

router.patch("/me", authenticate, validateRequest(authValidation.updateProfile), authController.updateMe);

router.patch(
    "/change-password",
    authenticate,
    validateRequest(authValidation.changePassword),
    authController.changePassword,
);

export const authRoutes = router;
