import { z } from "zod";

const language = z.enum(["BN", "EN"]);

// না দিলে title থেকে বানানো হবে
const slug = z.string().trim().min(1).max(80);

const addSampleAd = z.object({
    title: z.string({ required_error: "Title is required" }).trim().min(2).max(120),
    description: z.string({ required_error: "Description is required" }).trim().min(2).max(20000),
    slug: slug.optional(),
    language: language.default("BN"),
    sortOrder: z.coerce.number().int().min(0).default(0),
    isActive: z.boolean().default(true),
});

const updateSampleAd = z.object({
    title: z.string().trim().min(2).max(120).optional(),
    description: z.string().trim().min(2).max(20000).optional(),
    // URL বদলালে পুরনো link কাজ করবে না — তাই title বদলালেও slug নিজে থেকে বদলায় না
    slug: slug.optional(),
    language: language.optional(),
    sortOrder: z.coerce.number().int().min(0).optional(),
    isActive: z.boolean().optional(),
    // true দিলে আগের ছবি মুছে যাবে (নতুন ছবি না দিলে)
    removeImage: z.boolean().optional(),
});

const updateStatus = z.object({
    isActive: z.boolean({ required_error: "isActive is required" }),
});

export const sampleAdValidation = {
    addSampleAd,
    updateSampleAd,
    updateStatus,
};
