import { z } from "zod";

const wholeNumber = (label: string) =>
    z
        .number({ required_error: `${label} is required`, invalid_type_error: `${label} must be a number` })
        .int(`${label} must be a whole number`)
        .min(1, `${label} must be at least 1`);

const money = (label: string) =>
    z
        .number({ required_error: `${label} is required`, invalid_type_error: `${label} must be a number` })
        .min(0, `${label} cannot be negative`);

// খালি / null হলে ভ্যাট নেই
const vatPercent = z
    .number({ invalid_type_error: "VAT must be a number" })
    .min(0, "VAT cannot be negative")
    .max(100, "VAT cannot be more than 100%")
    .nullable()
    .optional();

const baseFields = {
    name: z.string({ required_error: "Newspaper name is required" }).trim().min(2).max(80),
    baseWords: wholeNumber("Base words"),
    basePrice: money("Base price"),
    extraWordPrice: money("Extra word price"),
    vatPercent,
    maxWords: wholeNumber("Max words"),
    sortOrder: z.number().int().min(0).optional(),
    isActive: z.boolean().optional(),
};

const addNewspaper = z.object(baseFields).refine((d) => d.maxWords >= d.baseWords, {
    message: "Max words must be greater than or equal to base words",
    path: ["maxWords"],
});

// update-এ সব ঐচ্ছিক — baseWords/maxWords-এর মিল service-এ পুরনো মান সহ যাচাই হয়
const updateNewspaper = z.object({
    name: baseFields.name.optional(),
    baseWords: baseFields.baseWords.optional(),
    basePrice: baseFields.basePrice.optional(),
    extraWordPrice: baseFields.extraWordPrice.optional(),
    vatPercent,
    maxWords: baseFields.maxWords.optional(),
    sortOrder: baseFields.sortOrder,
    isActive: baseFields.isActive,
});

const updateStatus = z.object({
    isActive: z.boolean({ required_error: "isActive is required" }),
});

export const newspaperValidation = {
    addNewspaper,
    updateNewspaper,
    updateStatus,
};
