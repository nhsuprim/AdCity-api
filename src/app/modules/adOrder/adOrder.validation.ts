import { z } from "zod";
import { normalizePhone } from "../classifiedOrder/classifiedOrder.validation";

const objectId = (label: string) => z.string().regex(/^[a-f\d]{24}$/i, `Invalid ${label}`);

// "YYYY-MM-DD"
const dateString = (label: string) =>
    z.string({ required_error: `${label} is required` }).regex(/^\d{4}-\d{2}-\d{2}$/, `${label} must be a valid date`);

// খালি string → null (ঐচ্ছিক ঘর মুছে ফেলা যায়)
const optionalText = (max: number) =>
    z
        .string()
        .trim()
        .max(max)
        .nullable()
        .optional()
        .transform((v) => (v ? v : null));

const money = (label: string) =>
    z
        .number({ required_error: `${label} is required`, invalid_type_error: `${label} must be a number` })
        .min(0, `${label} cannot be negative`)
        .max(100_000_000, `${label} is too large`);

const phone = z
    .string({ required_error: "Phone is required" })
    .trim()
    .transform(normalizePhone)
    .refine((v) => /^01[3-9]\d{8}$/.test(v), "Invalid Bangladeshi mobile number");

export const AD_ORDER_STATUSES = [
    "NEW",
    "CONFIRMED",
    "PROCESSING",
    "PUBLISHED",
    "NEWSPAPER_DELIVERED",
    "BILL_DELIVERED",
    "PAYMENT_DONE",
    "CANCELLED",
] as const;

// একটা পত্রিকার লাইন
const item = z.object({
    newspaperId: objectId("newspaper"),
    size: z.string({ required_error: "Size is required" }).trim().min(1, "Size is required").max(80),
    publishDate: dateString("Publish date"),
    amount: money("Amount").nullable().optional(),
    publisherPayment: z.enum(["DUE", "PAID"]).nullable().optional(),
});

const fields = {
    orderDate: dateString("Order date"),
    matterNumber: optionalText(60),
    moduleId: z.string({ required_error: "Module is required" }).regex(/^[a-f\d]{24}$/i, "Select a module"),
    items: z.array(item).min(1, "Add at least one newspaper").max(20, "Too many newspapers"),
    description: optionalText(3000),
    organization: z
        .string({ required_error: "Organization name is required" })
        .trim()
        .min(1, "Organization name is required")
        .max(150),
    address: optionalText(300),
    name: optionalText(100),
    phone,
    totalAmount: money("Total amount").nullable().optional(),
    paidAmount: money("Paid amount"),
    givenByOffice: optionalText(120),
    givenByStaffId: objectId("staff").nullable().optional(),
    billCompanyId: objectId("company").nullable().optional(),
    givenByNotes: optionalText(1000),
    status: z.enum(AD_ORDER_STATUSES).optional(),
};

const createAdOrder = z.object(fields).superRefine((d, ctx) => {
    // মোট খালি হলে পত্রিকার টাকার যোগফলই মোট
    const total =
        d.totalAmount ??
        (d.items.some((i) => i.amount != null) ? d.items.reduce((s, i) => s + (i.amount ?? 0), 0) : null);
    if (d.paidAmount > (total ?? 0)) {
        ctx.addIssue({
            code: "custom",
            message: "Paid amount cannot be more than the total amount",
            path: ["paidAmount"],
        });
    }
    // অর্ডার কে দিয়েছে — Office অথবা Staff, ঠিক একটা
    if (!d.givenByOffice && !d.givenByStaffId) {
        ctx.addIssue({
            code: "custom",
            message: "Select who gave the order",
            path: ["givenByOffice"],
        });
    }
    if (d.givenByOffice && d.givenByStaffId) {
        ctx.addIssue({
            code: "custom",
            message: "Choose only one — office or staff",
            path: ["givenByOffice"],
        });
    }
});

// Edit-এও পুরো ফর্ম আসে (সব ঘর একসাথে যাচাই সহজ)
const updateAdOrder = createAdOrder;

// ---------------- Module (Highcourt, Bank…) ----------------

const moduleFields = {
    name: z.string({ required_error: "Name is required" }).trim().min(1, "Name is required").max(60),
    sortOrder: z.number({ invalid_type_error: "Order must be a number" }).int().min(0).max(100_000).optional(),
    isActive: z.boolean().optional(),
};

const createModule = z.object(moduleFields);
const updateModule = z.object(moduleFields).partial();

export const adOrderValidation = {
    createAdOrder,
    updateAdOrder,
    createModule,
    updateModule,
};
