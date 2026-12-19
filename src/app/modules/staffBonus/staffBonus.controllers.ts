import { NextFunction, Request, Response } from "express";
import { staffBonusService } from "./staffBonus.services";
import { sendSuccess } from "../../helpers/ApiResponse";
import { IAuthUser } from "../../interface/auth";

type AuthRequest = Request & { user?: IAuthUser };

const handle =
    (message: string, fn: (req: AuthRequest) => Promise<unknown>, status = 200) =>
    async (req: AuthRequest, res: Response, next: NextFunction) => {
        try {
            const data = await fn(req);
            return sendSuccess(res, status, { message, data });
        } catch (error) {
            next(error);
        }
    };

const staffQuery = (req: Request) => ({
    from: req.query.from as string,
    to: req.query.to as string,
    commission: req.query.commission as string,
});

export const staffBonusController = {
    getSummary: handle("Staff commission summary retrieved successfully", (req) =>
        staffBonusService.getSummary(staffQuery(req)),
    ),
    getStaffBonus: handle("Staff commission retrieved successfully", (req) =>
        staffBonusService.getStaffBonus(req.params.staffId, staffQuery(req)),
    ),
    settleStaff: handle("Commission paid successfully", (req) =>
        staffBonusService.settleStaff(req.params.staffId, req.body, req.user),
    ),
    getOrderBonus: handle("Order commission retrieved successfully", (req) =>
        staffBonusService.getOrderBonus(req.params.orderId),
    ),
    setOrderBonus: handle("Commission saved successfully", (req) =>
        staffBonusService.setOrderBonus(req.params.orderId, req.body),
    ),
    addPayment: handle(
        "Commission payment added successfully",
        (req) => staffBonusService.addPayment(req.params.orderId, req.body, req.user),
        201,
    ),
    deletePayment: handle("Commission payment deleted successfully", (req) =>
        staffBonusService.deletePayment(req.params.paymentId),
    ),
};
