import { z } from "zod";

const email = z.string({ required_error: "Email is required" }).trim().toLowerCase().email("Invalid email address");

const otp = z.string({ required_error: "OTP is required" }).regex(/^\d{6}$/, "OTP must be 6 digits");

// কমপক্ষে ৮ অক্ষর, ১টা বড় হাতের, ১টা ছোট হাতের, ১টা সংখ্যা
export const strongPassword = z
    .string({ required_error: "Password is required" })
    .min(8, "Password must be at least 8 characters")
    .max(64, "Password is too long")
    .regex(/[A-Z]/, "Password must contain an uppercase letter")
    .regex(/[a-z]/, "Password must contain a lowercase letter")
    .regex(/[0-9]/, "Password must contain a number");

const login = z.object({
    email,
    password: z.string({ required_error: "Password is required" }).min(1),
});

const verifyLoginOtp = z.object({ email, otp });

const resendOtp = z.object({
    email,
    purpose: z.enum(["LOGIN", "RESET_PASSWORD"]),
});

const forgotPassword = z.object({ email });

const resetPassword = z.object({
    email,
    otp,
    newPassword: strongPassword,
});

const changePassword = z
    .object({
        currentPassword: z.string({ required_error: "Current password is required" }).min(1),
        newPassword: strongPassword,
    })
    .refine((d) => d.currentPassword !== d.newPassword, {
        message: "New password must be different from the current password",
        path: ["newPassword"],
    });

const updateProfile = z.object({
    name: z.string().trim().min(2).max(60).optional(),
    phone: z.string().trim().max(20).nullable().optional(),
});

export const authValidation = {
    login,
    verifyLoginOtp,
    resendOtp,
    forgotPassword,
    resetPassword,
    changePassword,
    updateProfile,
};
