import { z } from "zod";

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD");
const money = z
    .number({ invalid_type_error: "Amount must be a number" })
    .positive("Amount must be more than 0")
    .max(100_000_000);

// অর্ডারের bonus বসানো/বদল — type না দিলে (null) bonus মুছে যায়
const setBonus = z
    .object({
        type: z.enum(["PERCENT", "FIXED"]).nullable(),
        value: z.number({ invalid_type_error: "Value must be a number" }).min(0).max(100_000_000).nullable().optional(),
    })
    .superRefine((v, ctx) => {
        if (v.type && (v.value === null || v.value === undefined || v.value <= 0)) {
            ctx.addIssue({ code: "custom", path: ["value"], message: "Enter the commission value" });
        }
        if (v.type === "PERCENT" && (v.value ?? 0) > 100) {
            ctx.addIssue({ code: "custom", path: ["value"], message: "Percentage cannot be more than 100" });
        }
    });

const addPayment = z.object({
    amount: money,
    paidAt: ymd,
    note: z.string().trim().max(300).optional().nullable(),
});

// staff-এর বাকি একসাথে শোধ — amount না দিলে পুরো বাকি
const settle = z.object({
    amount: money.optional().nullable(),
    paidAt: ymd,
    note: z.string().trim().max(300).optional().nullable(),
});

export const staffBonusValidation = { setBonus, addPayment, settle };
