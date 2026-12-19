import { z } from "zod";

// "+8801712345678" / "8801712345678" / "01712345678" → "01712345678"
export const normalizePhone = (value: string) => {
    const digits = value.replace(/\D/g, "");
    if (digits.startsWith("880")) return digits.slice(2);
    return digits;
};

const phone = z
    .string({ required_error: "Phone is required" })
    .trim()
    .transform(normalizePhone)
    .refine((v) => /^01[3-9]\d{8}$/.test(v), "Invalid Bangladeshi mobile number");

// খালি string → undefined
const optionalText = (max: number) =>
    z
        .string()
        .trim()
        .max(max)
        .optional()
        .transform((v) => (v ? v : undefined));

const createOrder = z.object({
    newspaperId: z.string({ required_error: "Newspaper is required" }).regex(/^[a-f\d]{24}$/i, "Invalid newspaper"),
    name: optionalText(80),
    organization: optionalText(120),
    phone,
    // ঐচ্ছিক — দিলে সঠিক email হতে হবে
    email: z
        .string()
        .trim()
        .toLowerCase()
        .optional()
        .transform((v) => (v ? v : undefined))
        .refine((v) => !v || z.string().email().safeParse(v).success, "Invalid email address"),
    publishDate: z
        .string()
        .optional()
        .transform((v) => (v ? v : undefined))
        .refine((v) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v), "Invalid date"),
    adTitle: z.string({ required_error: "Ad title is required" }).trim().min(1).max(120),
    adText: z.string({ required_error: "Ad text is required" }).trim().min(1).max(5000),
});

// Admin নিজে অর্ডার দেয় — শিরোনাম যেকোনো লেখা, অবস্থা/পেমেন্ট/কাস্টম মূল্য ঠিক করতে পারে
const adminCreateOrder = createOrder.extend({
    status: z.enum(["NEW", "CONFIRMED", "PUBLISHED", "CANCELLED"]).default("NEW"),
    paymentStatus: z.enum(["UNPAID", "PAID"]).default("UNPAID"),
    bkashTrxId: z
        .string()
        .trim()
        .toUpperCase()
        .optional()
        .transform((v) => (v ? v : undefined))
        .refine((v) => !v || /^[A-Z0-9]{8,12}$/.test(v), "Invalid bKash Transaction ID"),
    adminNote: optionalText(2000),
    // দিলে হিসাবের বদলে এই মূল্য (ছাড়/বিশেষ দাম)
    customTotal: z.number().min(0, "Price cannot be negative").max(10_000_000).nullable().optional(),
});

// শুধু অর্ডার নম্বর
const trackOrder = z.object({
    orderNumber: z.string({ required_error: "Order number is required" }).trim().toUpperCase().min(4).max(30),
});

const submitPayment = trackOrder.extend({
    trxId: z
        .string({ required_error: "Transaction ID is required" })
        .trim()
        .toUpperCase()
        .regex(/^[A-Z0-9]{8,12}$/, "Invalid bKash Transaction ID"),
});

const updateOrder = z
    .object({
        status: z.enum(["NEW", "CONFIRMED", "PUBLISHED", "CANCELLED"]).optional(),
        paymentStatus: z.enum(["UNPAID", "PAID"]).optional(),
        adminNote: z.string().trim().max(2000).nullable().optional(),
    })
    .refine((d) => Object.keys(d).length > 0, "Nothing to update");

export const classifiedOrderValidation = {
    createOrder,
    adminCreateOrder,
    trackOrder,
    submitPayment,
    updateOrder,
};
