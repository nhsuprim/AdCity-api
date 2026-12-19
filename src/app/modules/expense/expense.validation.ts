import { z } from "zod";
import { YMD } from "../../helpers/dhaka";

const money = z
    .number({ required_error: "Amount is required", invalid_type_error: "Amount must be a number" })
    .positive("Amount must be more than 0")
    .max(100_000_000);

const createExpense = z.object({
    date: z.string().regex(YMD, "Date must be YYYY-MM-DD"),
    categoryId: z.string().regex(/^[a-f\d]{24}$/i, "Select a category"),
    amount: money,
    note: z.string().trim().max(500).optional().nullable(),
    // টিক দিলে এই টাকা ধরনের default হয়ে যায়
    saveAsDefault: z.boolean().optional(),
});

const categoryFields = {
    name: z.string({ required_error: "Name is required" }).trim().min(1, "Name is required").max(60),
    icon: z.string().trim().max(8).optional().nullable(),
    defaultAmount: z.number().positive().max(100_000_000).optional().nullable(),
    frequency: z.enum(["DAILY", "MONTHLY", "OTHER"]).optional(),
    sortOrder: z.number().int().min(0).max(100_000).optional(),
    isActive: z.boolean().optional(),
};

export const expenseValidation = {
    createExpense,
    updateExpense: createExpense,
    createCategory: z.object(categoryFields),
    updateCategory: z.object(categoryFields).partial(),
};
