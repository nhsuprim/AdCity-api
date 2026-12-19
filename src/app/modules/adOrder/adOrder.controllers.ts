import { NextFunction, Request, Response } from "express";
import { adOrderService, AdOrderQuery } from "./adOrder.services";
import { IAuthUser } from "../../interface/auth";
import { sendSuccess } from "../../helpers/ApiResponse";

type AuthRequest = Request & { user?: IAuthUser };

const queryOf = (req: Request): AdOrderQuery => {
    const q = req.query;
    return {
        search: q.search as string,
        moduleId: q.moduleId as string,
        status: q.status as string,
        paymentStatus: q.paymentStatus as string,
        newspaperId: q.newspaperId as string,
        staffId: q.staffId as string,
        from: q.from as string,
        to: q.to as string,
        page: q.page as string,
        limit: q.limit as string,
    };
};

const createAdOrder = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const result = await adOrderService.createAdOrder(req.body, req.user);
        return sendSuccess(res, 201, { message: "Business order created successfully", data: result });
    } catch (error) {
        next(error);
    }
};

const getAllAdOrders = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await adOrderService.getAllAdOrders(queryOf(req));
        return sendSuccess(res, 200, {
            message: "Business orders retrieved successfully",
            data: result.data,
            meta: result.meta,
        });
    } catch (error) {
        next(error);
    }
};

const getSummary = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await adOrderService.getSummary(queryOf(req));
        return sendSuccess(res, 200, { message: "Summary retrieved successfully", data: result });
    } catch (error) {
        next(error);
    }
};

const getReport = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await adOrderService.getReport(queryOf(req));
        return sendSuccess(res, 200, { message: "Report retrieved successfully", data: result });
    } catch (error) {
        next(error);
    }
};

const getFormOptions = async (_req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await adOrderService.getFormOptions();
        return sendSuccess(res, 200, { message: "Form options retrieved successfully", data: result });
    } catch (error) {
        next(error);
    }
};

const getAdOrderById = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await adOrderService.getAdOrderById(req.params.id);
        return sendSuccess(res, 200, { message: "Business order retrieved successfully", data: result });
    } catch (error) {
        next(error);
    }
};

const updateAdOrder = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const result = await adOrderService.updateAdOrder(req.params.id, req.body, req.user);
        return sendSuccess(res, 200, { message: "Business order updated successfully", data: result });
    } catch (error) {
        next(error);
    }
};

const deleteAdOrder = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await adOrderService.deleteAdOrder(req.params.id);
        return sendSuccess(res, 200, { message: "Business order deleted successfully", data: result });
    } catch (error) {
        next(error);
    }
};

const getOverview = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await adOrderService.getOverview(queryOf(req));
        return sendSuccess(res, 200, { message: "Overview retrieved successfully", data: result });
    } catch (error) {
        next(error);
    }
};

// ?all=true → লুকানো module সহ (Module পরিচালনা পাতা)
const getModules = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await adOrderService.getModules(req.query.all === "true");
        return sendSuccess(res, 200, { message: "Modules retrieved successfully", data: result });
    } catch (error) {
        next(error);
    }
};

const getModuleById = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await adOrderService.getModuleById(req.params.id);
        return sendSuccess(res, 200, { message: "Module retrieved successfully", data: result });
    } catch (error) {
        next(error);
    }
};

const createModule = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await adOrderService.createModule(req.body);
        return sendSuccess(res, 201, { message: "Module created successfully", data: result });
    } catch (error) {
        next(error);
    }
};

const updateModule = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await adOrderService.updateModule(req.params.id, req.body);
        return sendSuccess(res, 200, { message: "Module updated successfully", data: result });
    } catch (error) {
        next(error);
    }
};

const deleteModule = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await adOrderService.deleteModule(req.params.id);
        return sendSuccess(res, 200, { message: "Module deleted successfully", data: result });
    } catch (error) {
        next(error);
    }
};

export const adOrderController = {
    getOverview,
    getModules,
    getModuleById,
    createModule,
    updateModule,
    deleteModule,
    createAdOrder,
    getAllAdOrders,
    getSummary,
    getReport,
    getFormOptions,
    getAdOrderById,
    updateAdOrder,
    deleteAdOrder,
};
