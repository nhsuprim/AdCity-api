import { z } from "zod";

const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid id");

const createRole = z.object({
    name: z.string({ required_error: "Role name is required" }).trim().min(2).max(50),
    description: z.string().trim().max(200).optional(),
    permissionIds: z.array(objectId).default([]),
});

const updateRole = z.object({
    name: z.string().trim().min(2).max(50).optional(),
    description: z.string().trim().max(200).nullable().optional(),
    permissionIds: z.array(objectId).optional(),
});

export const roleValidation = {
    createRole,
    updateRole,
};
