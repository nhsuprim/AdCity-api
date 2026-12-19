import { NextFunction, Request, Response } from "express";
import { classifiedOrderService, RECYCLE_BIN_DAYS } from "./classifiedOrder.services";
import { IAuthUser } from "../../interface/auth";
import { sendSuccess } from "../../helpers/ApiResponse";

const createOrder = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await classifiedOrderService.createOrder(req);

        return sendSuccess(res, 201, {
            message: "Your ad has been submitted successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const adminCreateOrder = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await classifiedOrderService.adminCreateOrder(req);

        return sendSuccess(res, 201, {
            message: "Order created successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const trackOrder = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await classifiedOrderService.trackOrder(req.body);

        return sendSuccess(res, 200, {
            message: "Order retrieved successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const submitPayment = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await classifiedOrderService.submitPayment(req.body);

        return sendSuccess(res, 200, {
            message: "Payment information submitted. We will verify it shortly",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const getAllOrders = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const q = req.query;

        const result = await classifiedOrderService.getAllOrders({
            search: q.search as string,
            status: q.status as string,
            paymentStatus: q.paymentStatus as string,
            newspaperId: q.newspaperId as string,
            trx: q.trx as string,
            source: q.source as string,
            from: q.from as string,
            to: q.to as string,
            page: q.page as string,
            limit: q.limit as string,
            report: q.report as string,
        });

        return sendSuccess(res, 200, {
            message: "Orders retrieved successfully",
            data: result.data,
            meta: result.meta,
        });
    } catch (error) {
        next(error);
    }
};

const getOrderStats = async (_req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await classifiedOrderService.getOrderStats();

        return sendSuccess(res, 200, {
            message: "Order stats retrieved successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const getOrderById = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await classifiedOrderService.getOrderById(req.params.id);

        return sendSuccess(res, 200, {
            message: "Order retrieved successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const getOrderFileUrl = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await classifiedOrderService.getOrderFileUrl(req.params.id);

        return sendSuccess(res, 200, {
            message: "File link generated",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

// ---- Recycle Bin ----

const getRecycleBin = async (_req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await classifiedOrderService.getRecycleBin();

        return sendSuccess(res, 200, {
            message: "Recycle bin retrieved successfully",
            // কত দিন থাকে সেটাও পাঠাই — page-এর লেখায় লাগে
            data: { recycleBinDays: RECYCLE_BIN_DAYS, items: result },
        });
    } catch (error) {
        next(error);
    }
};

const deleteOrderFile = async (req: Request & { user?: IAuthUser }, res: Response, next: NextFunction) => {
    try {
        const result = await classifiedOrderService.deleteOrderFile(req.params.id, req.user);

        return sendSuccess(res, 200, {
            message: `File moved to the Recycle Bin. It will be deleted permanently after ${RECYCLE_BIN_DAYS} days`,
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const restoreOrderFile = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await classifiedOrderService.restoreOrderFile(req.params.id);

        return sendSuccess(res, 200, {
            message: "File restored successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const purgeOrderFileNow = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await classifiedOrderService.purgeOrderFileNow(req.params.id);

        return sendSuccess(res, 200, {
            message: "File deleted permanently",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const updateOrder = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await classifiedOrderService.updateOrder(req.params.id, req.body);

        return sendSuccess(res, 200, {
            message: "Order updated successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

export const classifiedOrderController = {
    getRecycleBin,
    deleteOrderFile,
    restoreOrderFile,
    purgeOrderFileNow,
    getOrderFileUrl,
    createOrder,
    adminCreateOrder,
    trackOrder,
    submitPayment,
    getAllOrders,
    getOrderStats,
    getOrderById,
    updateOrder,
};
