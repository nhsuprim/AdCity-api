import { z } from "zod";

const objectId = (what: string) => z.string().regex(/^[a-f\d]{24}$/i, `Invalid ${what}`);
const money = (label: string) =>
    z
        .number({ invalid_type_error: `${label} must be a number` })
        .min(0)
        .max(100_000_000);
const optText = (max: number) => z.string().trim().max(max).optional().nullable();
const percent = z.number().min(0).max(100);

const nameOnly = z.object({ name: z.string().trim().min(1, "Name is required").max(80) });

const item = z.object({
    newspaperId: objectId("newspaper").optional().nullable(),
    newspaperName: z.string().trim().min(1, "Newspaper is required").max(100),
    publishDate: z.string().trim().max(40).default(""),
    caption: optText(100),
    page: optText(60),
    color: z.enum(["BW", "COLOR"]).optional().nullable(),
    inches: z.number().min(0).max(1000),
    columns: z.number().min(0).max(100),
    rate: money("Rate"),
    discountPercent: percent.default(0),
});

const billBody = {
    companyId: objectId("company"),
    billDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Bill date is required"),
    clientName: z.string().trim().min(1, "Client name is required").max(3000),
    advertiser: optText(5000),
    organization: optText(3000),
    contactInfo: optText(3000),
    items: z.array(item).min(1, "Add at least one line").max(30),
    vatEnabled: z.boolean(),
    vatPercent: percent,
    aitEnabled: z.boolean(),
    aitPercent: percent,
    orderNumber: optText(40),
    // bill-এ ছাপা ব্যাংক — প্রতিষ্ঠানের ব্যাংক থেকে বাছাই করা
    banks: z
        .array(z.object({ accountNo: optText(40), bankName: z.string().trim().min(1).max(100), branch: optText(100) }))
        .max(5)
        .default([]),
};

const company = z.object({
    name: z.string().trim().min(1, "Name is required").max(120),
    prefix: z
        .string()
        .trim()
        .min(1, "Prefix is required")
        .max(10)
        .regex(/^[A-Za-z0-9]+$/, "Prefix: letters and numbers only"),
    tin: optText(40),
    bin: optText(40),
    banks: z
        .array(
            z.object({
                id: z.string().trim().max(40).optional(),
                accountNo: optText(40),
                bankName: z.string().trim().min(1, "Bank name is required").max(100),
                branch: optText(100),
            }),
        )
        .max(10, "Up to 10 bank accounts")
        .optional(),
    padTopMm: z.number().min(0).max(120).optional(),
    padBottomMm: z.number().min(0).max(120).optional(),
    removePad: z.boolean().optional(),
    nextSeq: z.number().int().min(1).max(100_000).optional(), // এ বছরের পরের ক্রম বদলাতে
    sortOrder: z.number().int().min(0).max(1000).optional(),
    isActive: z.boolean().optional(),
});

const settings = z.object({
    vatOptions: z.array(percent).min(1).max(20),
    vatDefault: percent,
    vatOn: z.boolean(),
    aitOptions: z.array(percent).min(1).max(20),
    aitDefault: percent,
    aitOn: z.boolean(),
});

const rates = z.object({
    rates: z
        .array(
            z.object({
                newspaperId: objectId("newspaper"),
                pageId: objectId("page"),
                bwRate: money("Rate").nullable(),
                colorRate: money("Rate").nullable(),
            }),
        )
        .max(5000),
    discounts: z.array(z.object({ newspaperId: objectId("newspaper"), discount: percent.nullable() })).max(500),
});

export const billValidation = {
    nameOnly,
    createBill: z.object(billBody),
    updateBill: z.object(billBody),
    company,
    companyUpdate: company.partial(),
    settings,
    rates,
};

export type BillBody = z.infer<typeof billValidation.updateBill>;
export type CompanyInput = z.infer<typeof company>;
export type BillSettings = z.infer<typeof settings>;
