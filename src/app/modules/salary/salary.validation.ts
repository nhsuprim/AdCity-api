import { z } from "zod";
import { YMD } from "../../helpers/dhaka";

const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid id");
const amount0 = z.number({ invalid_type_error: "Must be a number" }).min(0).max(100_000_000);
const amount = z.number({ invalid_type_error: "Must be a number" }).positive("Must be more than 0").max(100_000_000);
const note = z.string().trim().max(300).optional().nullable();

const employeeFields = {
    name: z.string({ required_error: "Name is required" }).trim().min(1, "Name is required").max(80),
    phone: z.string().trim().max(20).optional().nullable(),
    designation: z.string().trim().max(60).optional().nullable(),
    userId: objectId.optional().nullable(),
    basicSalary: amount0,
    isActive: z.boolean().optional(),
};

// মাসের বেতনের হিসাব বসানো/বদল
const record = z.object({
    baseSalary: amount0,
    extraAmount: amount0.optional(),
    deductionAmount: amount0.optional(),
    advanceDeducted: amount0.optional(),
    note,
});

export const salaryValidation = {
    createEmployee: z.object(employeeFields),
    updateEmployee: z.object(employeeFields).partial(),
    record,
    // হিসাব + এখন দেওয়া টাকা একসাথে ("বেতন দিন")
    pay: record.extend({ amount, date: z.string().regex(YMD, "Date must be YYYY-MM-DD"), paymentNote: note }),
    advance: z.object({ amount, date: z.string().regex(YMD, "Date must be YYYY-MM-DD"), note }),
};
