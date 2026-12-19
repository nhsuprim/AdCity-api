import { NextFunction, Request, Response } from "express";
import { expenseService, ExpenseQuery } from "./expense.services";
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

const queryOf = (req: Request): ExpenseQuery => ({
    month: req.query.month as string,
    from: req.query.from as string,
    to: req.query.to as string,
    categoryId: req.query.categoryId as string,
    search: req.query.search as string,
    page: req.query.page as string,
    limit: req.query.limit as string,
});

// তালিকা — meta আলাদা করে পাঠায় (অন্য তালিকার মতো)
const getExpenses = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { items, meta, totalAmount } = await expenseService.getExpenses(queryOf(req));
        return sendSuccess(res, 200, {
            message: "Expenses retrieved successfully",
            data: { items, totalAmount },
            meta,
        });
    } catch (error) {
        next(error);
    }
};

export const expenseController = {
    getExpenses,
    getReport: handle("Expense report retrieved successfully", (req) => expenseService.getReport(queryOf(req))),
    getSummary: handle("Expense summary retrieved successfully", (req) =>
        expenseService.getSummary(req.query.month as string),
    ),
    createExpense: handle("Expense added successfully", (req) => expenseService.createExpense(req.body, req.user), 201),
    updateExpense: handle("Expense updated successfully", (req) =>
        expenseService.updateExpense(req.params.id, req.body, req.user),
    ),
    deleteExpense: handle("Expense deleted successfully", (req) => expenseService.deleteExpense(req.params.id)),
    getCategories: handle("Categories retrieved successfully", (req) =>
        expenseService.getCategories(req.query.all === "true"),
    ),
    createCategory: handle("Category created successfully", (req) => expenseService.createCategory(req.body), 201),
    updateCategory: handle("Category updated successfully", (req) =>
        expenseService.updateCategory(req.params.id, req.body),
    ),
    deleteCategory: handle("Category deleted successfully", (req) => expenseService.deleteCategory(req.params.id)),
};
