import { Request } from "express";
import { AdLanguage, Prisma } from "@prisma/client";
import { prisma } from "../../config/db";
import { ApiError } from "../../helpers/ApiError";
import { fileUploader } from "../../helpers/fileUploaders";
import { IFile } from "../../interface/file";
import { revalidateFrontend } from "../../utils/revalidateFrontend";
import { slugify } from "../../utils/slugify";

const CLOUDINARY_FOLDER = "sample-ads";
const CACHE_TAG = "sample-ads";

const orderBy: Prisma.SampleAdOrderByWithRelationInput[] = [{ sortOrder: "asc" }, { createdAt: "asc" }];

// list, sitemap আর detail page — সবগুলোর cache একসাথে মুছতে
const tagsFor = (...slugs: (string | undefined)[]) => [
    CACHE_TAG,
    ...slugs.filter(Boolean).map((slug) => `sample-ad:${slug}`),
];

// একই slug থাকলে শেষে -2, -3 ...
const makeUniqueSlug = async (source: string, excludeId?: string) => {
    const base = slugify(source) || "sample-ad";
    let candidate = base;
    let counter = 2;

    while (
        await prisma.sampleAd.findFirst({
            where: { slug: candidate, ...(excludeId ? { id: { not: excludeId } } : {}) },
            select: { id: true },
        })
    ) {
        candidate = `${base}-${counter++}`;
    }

    return candidate;
};

const parseLanguage = (value?: string): AdLanguage | undefined =>
    value === "BN" || value === "EN" ? value : undefined;

const addSampleAd = async (req: Request) => {
    const file = req.file as IFile | undefined;

    if (file) {
        const uploaded = await fileUploader.uploadToCloudinary(file, CLOUDINARY_FOLDER);
        req.body.image = uploaded.secure_url;
        req.body.imagePublicId = uploaded.public_id;
    }

    const slug = await makeUniqueSlug(req.body.slug || req.body.title);

    const result = await prisma.sampleAd.create({
        data: {
            title: req.body.title,
            slug,
            description: req.body.description,
            language: req.body.language,
            sortOrder: req.body.sortOrder,
            isActive: req.body.isActive,
            image: req.body.image ?? null,
            imagePublicId: req.body.imagePublicId ?? null,
            createdById: req.user?.id,
        },
    });

    void revalidateFrontend(tagsFor(result.slug));

    return result;
};

const publicSelect = {
    id: true,
    title: true,
    slug: true,
    description: true,
    image: true,
    language: true,
    sortOrder: true,
    createdAt: true,
    updatedAt: true,
} satisfies Prisma.SampleAdSelect;

// Public — শুধু active গুলো
const getPublicSampleAds = async (query: { language?: string }) => {
    const language = parseLanguage(query.language);

    return prisma.sampleAd.findMany({
        where: { isActive: true, ...(language ? { language } : {}) },
        select: publicSelect,
        orderBy,
    });
};

// Public detail page — slug দিয়ে
const getPublicSampleAdBySlug = async (slug: string) => {
    const result = await prisma.sampleAd.findFirst({
        where: { slug: slugify(decodeURIComponent(slug)), isActive: true },
        select: publicSelect,
    });
    if (!result) throw ApiError.notFound("Sample ad not found");
    return result;
};

// Admin — inactive সহ সব
const getAllSampleAds = async (query: { language?: string; search?: string; status?: string }) => {
    const andConditions: Prisma.SampleAdWhereInput[] = [];

    const language = parseLanguage(query.language);
    if (language) andConditions.push({ language });

    if (query.status === "ACTIVE") andConditions.push({ isActive: true });
    if (query.status === "INACTIVE") andConditions.push({ isActive: false });

    if (query.search) {
        andConditions.push({
            OR: [
                { title: { contains: query.search, mode: "insensitive" } },
                { description: { contains: query.search, mode: "insensitive" } },
            ],
        });
    }

    return prisma.sampleAd.findMany({
        where: andConditions.length ? { AND: andConditions } : {},
        orderBy: [{ language: "asc" }, ...orderBy],
    });
};

const getSampleAdById = async (id: string) => {
    const result = await prisma.sampleAd.findUnique({ where: { id } });
    if (!result) throw ApiError.notFound("Sample ad not found");
    return result;
};

const updateSampleAd = async (req: Request) => {
    const { id } = req.params;
    const file = req.file as IFile | undefined;

    const existing = await prisma.sampleAd.findUnique({ where: { id } });
    if (!existing) throw ApiError.notFound("Sample ad not found");

    const { removeImage, ...rest } = req.body as {
        removeImage?: boolean;
        [key: string]: unknown;
    };

    const data: Prisma.SampleAdUpdateInput = { ...rest };

    if (typeof rest.slug === "string" && slugify(rest.slug) !== existing.slug) {
        data.slug = await makeUniqueSlug(rest.slug, id);
    } else {
        delete data.slug;
    }

    // ---- নতুন ছবি দিলে পুরনোটা Cloudinary থেকে delete ----
    if (file) {
        const uploaded = await fileUploader.uploadToCloudinary(file, CLOUDINARY_FOLDER);
        data.image = uploaded.secure_url;
        data.imagePublicId = uploaded.public_id;

        if (existing.imagePublicId) {
            await fileUploader.deleteFromCloudinary([existing.imagePublicId]);
        }
    } else if (removeImage && existing.imagePublicId) {
        await fileUploader.deleteFromCloudinary([existing.imagePublicId]);
        data.image = null;
        data.imagePublicId = null;
    }

    const result = await prisma.sampleAd.update({ where: { id }, data });

    // slug বদলালে পুরনো আর নতুন দুই page-এর cache মুছে
    void revalidateFrontend(tagsFor(existing.slug, result.slug));

    return result;
};

const updateStatus = async (id: string, isActive: boolean) => {
    const existing = await prisma.sampleAd.findUnique({ where: { id } });
    if (!existing) throw ApiError.notFound("Sample ad not found");

    const result = await prisma.sampleAd.update({ where: { id }, data: { isActive } });

    void revalidateFrontend(tagsFor(result.slug));

    return result;
};

const deleteSampleAd = async (id: string) => {
    const existing = await prisma.sampleAd.findUnique({ where: { id } });
    if (!existing) throw ApiError.notFound("Sample ad not found");

    if (existing.imagePublicId) {
        await fileUploader.deleteFromCloudinary([existing.imagePublicId]);
    }

    const result = await prisma.sampleAd.delete({ where: { id } });

    void revalidateFrontend(tagsFor(existing.slug));

    return result;
};

export const sampleAdService = {
    addSampleAd,
    getPublicSampleAds,
    getPublicSampleAdBySlug,
    getAllSampleAds,
    getSampleAdById,
    updateSampleAd,
    updateStatus,
    deleteSampleAd,
};
