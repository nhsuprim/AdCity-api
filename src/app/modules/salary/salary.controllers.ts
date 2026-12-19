import { NextFunction, Request, Response } from "express";
import { salaryService } from "./salary.services";
import { sendSuccess } from "../../helpers/ApiResponse";
import { IAuthUser } from "../../interface/auth";

type AuthRequest = Request & { user?: IAuthUser };

const handle =
    (message: string, fn: (req: AuthRequest) => Promise<unknown>, status = 200) =>
    async (req: AuthRequest, res: Response, next: NextFunction) => {
        try {
            return sendSuccess(res, status, { message, data: await fn(req) });
        } catch (error) {
            next(error);
        }
    };

export const salaryController = {
    getSheet: handle("Salary sheet retrieved successfully", (req) => salaryService.getSheet(req.query.month as string)),
    getEmployees: handle("Employees retrieved successfully", () => salaryService.getEmployees()),
    getStaffOptions: handle("Staff retrieved successfully", () => salaryService.getStaffOptions()),
    getEmployeeDetail: handle("Employee retrieved successfully", (req) =>
        salaryService.getEmployeeDetail(req.params.id),
    ),
    createEmployee: handle("Employee added successfully", (req) => salaryService.createEmployee(req.body), 201),
    updateEmployee: handle("Employee updated successfully", (req) =>
        salaryService.updateEmployee(req.params.id, req.body),
    ),
    deleteEmployee: handle("Employee deleted successfully", (req) => salaryService.deleteEmployee(req.params.id)),
    saveRecord: handle("Salary updated successfully", (req) =>
        salaryService.saveRecord(req.params.id, req.params.month, req.body),
    ),
    pay: handle(
        "Salary paid successfully",
        (req) => salaryService.pay(req.params.id, req.params.month, req.body, req.user),
        201,
    ),
    getRecordPayments: handle("Payments retrieved successfully", (req) =>
        salaryService.getRecordPayments(req.params.id, req.params.month),
    ),
    deletePayment: handle("Payment deleted successfully", (req) => salaryService.deletePayment(req.params.paymentId)),
    addAdvance: handle(
        "Advance added successfully",
        (req) => salaryService.addAdvance(req.params.id, req.body, req.user),
        201,
    ),
    deleteAdvance: handle("Advance deleted successfully", (req) => salaryService.deleteAdvance(req.params.advanceId)),
};
