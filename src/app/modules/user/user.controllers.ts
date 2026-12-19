import { NextFunction, Request, Response } from "express";
import { userService } from "./user.services";
import { sendSuccess } from "../../helpers/ApiResponse";

const getAllStaff = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { search, status, roleId, page, limit } = req.query;

        const result = await userService.getAllStaff({
            search: search as string,
            status: status as string,
            roleId: roleId as string,
            page: page as string,
            limit: limit as string,
        });

        return sendSuccess(res, 200, {
            message: "Staff retrieved successfully",
            data: result.data,
            meta: result.meta,
        });
    } catch (error) {
        next(error);
    }
};

const getStaffById = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await userService.getStaffById(req.params.id);

        return sendSuccess(res, 200, {
            message: "Staff retrieved successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const createStaff = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await userService.createStaff(req.user!, req.body);

        return sendSuccess(res, 201, {
            message: "Staff created successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const updateStaff = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await userService.updateStaff(req.user!, req.params.id, req.body);

        return sendSuccess(res, 200, {
            message: "Staff updated successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const updateStatus = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await userService.updateStatus(req.user!, req.params.id, req.body.status);

        return sendSuccess(res, 200, {
            message: `Staff ${result.status === "BLOCKED" ? "blocked" : "activated"} successfully`,
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const resetStaffPassword = async (req: Request, res: Response, next: NextFunction) => {
    try {
        await userService.resetStaffPassword(req.user!, req.params.id, req.body.newPassword);

        return sendSuccess(res, 200, {
            message: "Password reset successfully",
            data: null,
        });
    } catch (error) {
        next(error);
    }
};

const deleteStaff = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await userService.deleteStaff(req.user!, req.params.id);

        return sendSuccess(res, 200, {
            message: "Staff deleted successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const getStats = async (_req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await userService.getStats();

        return sendSuccess(res, 200, {
            message: "Stats retrieved successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

export const userController = {
    getAllStaff,
    getStaffById,
    createStaff,
    updateStaff,
    updateStatus,
    resetStaffPassword,
    deleteStaff,
    getStats,
};
