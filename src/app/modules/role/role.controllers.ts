import { NextFunction, Request, Response } from "express";
import { roleService } from "./role.services";
import { sendSuccess } from "../../helpers/ApiResponse";

const getAllPermissions = async (_req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await roleService.getAllPermissions();

        return sendSuccess(res, 200, {
            message: "Permissions retrieved successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const getAllRoles = async (_req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await roleService.getAllRoles();

        return sendSuccess(res, 200, {
            message: "Roles retrieved successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const getRoleOptions = async (_req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await roleService.getRoleOptions();

        return sendSuccess(res, 200, {
            message: "Role options retrieved successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const getRoleById = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await roleService.getRoleById(req.params.id);

        return sendSuccess(res, 200, {
            message: "Role retrieved successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const createRole = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await roleService.createRole(req.user!, req.body);

        return sendSuccess(res, 201, {
            message: "Role created successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const updateRole = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await roleService.updateRole(req.user!, req.params.id, req.body);

        return sendSuccess(res, 200, {
            message: "Role updated successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const deleteRole = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await roleService.deleteRole(req.params.id);

        return sendSuccess(res, 200, {
            message: "Role deleted successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

export const roleController = {
    getAllPermissions,
    getAllRoles,
    getRoleOptions,
    getRoleById,
    createRole,
    updateRole,
    deleteRole,
};
