import { z } from "zod";
import { strongPassword } from "../auth/auth.validation";

const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid id");

const createStaff = z.object({
    name: z.string({ required_error: "Name is required" }).trim().min(2).max(60),
    email: z.string({ required_error: "Email is required" }).trim().toLowerCase().email("Invalid email address"),
    phone: z.string().trim().max(20).optional(),
    password: strongPassword,
    roleId: objectId,
});

const updateStaff = z.object({
    name: z.string().trim().min(2).max(60).optional(),
    phone: z.string().trim().max(20).nullable().optional(),
    roleId: objectId.optional(),
});

const updateStatus = z.object({
    status: z.enum(["ACTIVE", "BLOCKED"], { required_error: "Status is required" }),
});

const resetStaffPassword = z.object({
    newPassword: strongPassword,
});

export const userValidation = {
    createStaff,
    updateStaff,
    updateStatus,
    resetStaffPassword,
};
