import { z } from "zod";

const url = z
    .string()
    .trim()
    .max(300)
    .refine((v) => v === "" || /^https?:\/\/\S+$/i.test(v), "Website must start with http:// or https://");

const clientFields = {
    name: z.string({ required_error: "Name is required" }).trim().min(1, "Name is required").max(80),
    website: url.optional().nullable(),
    sortOrder: z.number().int().min(0).max(100_000).optional(),
    isActive: z.boolean().optional(),
};

const faqFields = {
    question: z.string({ required_error: "Question is required" }).trim().min(1, "Question is required").max(300),
    questionEn: z.string().trim().max(300).optional().nullable(),
    answer: z.string({ required_error: "Answer is required" }).trim().min(1, "Answer is required").max(3000),
    answerEn: z.string().trim().max(3000).optional().nullable(),
    sortOrder: z.number().int().min(0).max(100_000).optional(),
    isActive: z.boolean().optional(),
};

// About পাতা + footer-এর যোগাযোগ
const about = z.object({
    headline: z.string().trim().min(1, "Headline is required").max(120),
    headlineEn: z.string().trim().max(120).optional().nullable(),
    body: z.string().trim().min(1, "Text is required").max(3000),
    bodyEn: z.string().trim().max(3000).optional().nullable(),
    stats: z
        .array(
            z.object({
                value: z.string().trim().min(1).max(20),
                label: z.string().trim().min(1).max(40),
                labelEn: z.string().trim().max(40).optional().nullable(),
            }),
        )
        .max(4)
        .default([]),
    address: z.string().trim().max(200).optional().nullable(),
    phone: z.string().trim().max(40).optional().nullable(),
    email: z.string().trim().max(120).optional().nullable(),
});

// ---------------- ডিসপ্লে বিজ্ঞাপন পাতা ----------------
// ফোন সবসময় দেখায় ও বাধ্যতামূলক; বাকিগুলো admin চালু/বন্ধ করে
// প্রতিষ্ঠান, ফোন আর পত্রিকা সবসময় বাধ্যতামূলক; এগুলো admin চালু/বন্ধ করে
// নাম আর ফোন সবসময় বাধ্যতামূলক — বাকিগুলো admin দেখাবে / বাধ্যতামূলক করবে
export const DISPLAY_FIELDS = ["organization", "address", "papers", "message", "file"] as const;
export type DisplayFieldKey = (typeof DISPLAY_FIELDS)[number];

const fieldRule = z.object({ show: z.boolean(), required: z.boolean() });

const displayPage = z.object({
    enabled: z.boolean(),
    title: z.string().trim().min(1, "Title is required").max(150),
    titleEn: z.string().trim().max(150).optional().nullable(),
    body: z.string().trim().max(3000).optional().nullable(),
    bodyEn: z.string().trim().max(3000).optional().nullable(),
    removeImage: z.boolean().optional(),
    removeRateFile: z.boolean().optional(),
    fields: z.object(
        Object.fromEntries(DISPLAY_FIELDS.map((k) => [k, fieldRule])) as Record<DisplayFieldKey, typeof fieldRule>,
    ),
});

const dateYmd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date");

const momentFields = {
    title: z.string({ required_error: "Title is required" }).trim().min(1, "Title is required").max(150),
    titleEn: z.string().trim().max(150).optional().nullable(),
    date: dateYmd,
    description: z
        .string({ required_error: "Description is required" })
        .trim()
        .min(1, "Description is required")
        .max(3000),
    descriptionEn: z.string().trim().max(3000).optional().nullable(),
    sortOrder: z.number().int().min(0).max(100_000).optional(),
    isActive: z.boolean().optional(),
};

export const siteValidation = {
    displayPage,
    createMoment: z.object(momentFields),
    updateMoment: z.object(momentFields).partial(),
    createClient: z.object(clientFields),
    updateClient: z.object(clientFields).partial(),
    createFaq: z.object(faqFields),
    updateFaq: z.object(faqFields).partial(),
    about,
};

export type AboutContent = z.infer<typeof about>;

export type DisplayPageInput = z.infer<typeof displayPage>;
