import { Prisma } from "@prisma/client";
import { prisma } from "../../config/db";
import { ApiError } from "../../helpers/ApiError";
import { revalidateFrontend } from "../../utils/revalidateFrontend";

const CACHE_TAG = "newspapers";

type NewspaperInput = {
    name: string;
    baseWords: number;
    basePrice: number;
    extraWordPrice: number;
    vatPercent?: number | null;
    maxWords: number;
    sortOrder?: number;
    isActive?: boolean;
};

// Public form-এর জন্য — createdById ইত্যাদি বাদ
const publicSelect = {
    id: true,
    name: true,
    baseWords: true,
    basePrice: true,
    extraWordPrice: true,
    vatPercent: true,
    maxWords: true,
    sortOrder: true,
} satisfies Prisma.NewspaperSelect;

const assertUniqueName = async (name: string, excludeId?: string) => {
    const exists = await prisma.newspaper.findFirst({
        where: {
            name: { equals: name, mode: "insensitive" },
            ...(excludeId ? { id: { not: excludeId } } : {}),
        },
        select: { id: true },
    });
    if (exists) throw ApiError.conflict("A newspaper with this name already exists");
};

const addNewspaper = async (payload: NewspaperInput, userId?: string) => {
    await assertUniqueName(payload.name);

    const result = await prisma.newspaper.create({
        data: {
            ...payload,
            vatPercent: payload.vatPercent ?? null,
            createdById: userId,
        },
    });

    void revalidateFrontend([CACHE_TAG]);
    return result;
};

// Public — শুধু active, ক্রম অনুযায়ী
const getPublicNewspapers = async () => {
    return prisma.newspaper.findMany({
        where: { isActive: true },
        select: publicSelect,
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    });
};

// Admin — লুকানো সহ সব
const getAllNewspapers = async (query: { search?: string; status?: string }) => {
    const where: Prisma.NewspaperWhereInput = {};

    if (query.search) where.name = { contains: query.search, mode: "insensitive" };
    if (query.status === "ACTIVE") where.isActive = true;
    if (query.status === "INACTIVE") where.isActive = false;

    return prisma.newspaper.findMany({
        where,
        orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
    });
};

const getNewspaperById = async (id: string) => {
    const result = await prisma.newspaper.findUnique({ where: { id } });
    if (!result) throw ApiError.notFound("Newspaper not found");
    return result;
};

const updateNewspaper = async (id: string, payload: Partial<NewspaperInput>) => {
    const existing = await getNewspaperById(id);

    if (payload.name && payload.name.toLowerCase() !== existing.name.toLowerCase()) {
        await assertUniqueName(payload.name, id);
    }

    // শুধু একটা বদলালেও পুরনো মানের সাথে মিলিয়ে দেখা
    const baseWords = payload.baseWords ?? existing.baseWords;
    const maxWords = payload.maxWords ?? existing.maxWords;
    if (maxWords < baseWords) {
        throw ApiError.badRequest("Max words must be greater than or equal to base words");
    }

    const result = await prisma.newspaper.update({ where: { id }, data: payload });

    void revalidateFrontend([CACHE_TAG]);
    return result;
};

const updateStatus = async (id: string, isActive: boolean) => {
    await getNewspaperById(id);

    const result = await prisma.newspaper.update({ where: { id }, data: { isActive } });

    void revalidateFrontend([CACHE_TAG]);
    return result;
};

const deleteNewspaper = async (id: string) => {
    await getNewspaperById(id);

    // এই পত্রিকার অর্ডার থাকলে delete করা যাবে না — লুকিয়ে রাখতে হবে
    // Classified অর্ডার + বিজ্ঞাপন অর্ডার — কোনোটা থাকলে মোছা যাবে না
    const [classifiedCount, adOrderCount] = await Promise.all([
        prisma.classifiedOrder.count({ where: { newspaperId: id } }),
        prisma.adOrder.count({ where: { OR: [{ newspaperId: id }, { newspaperIds: { has: id } }] } }),
    ]);
    const orderCount = classifiedCount + adOrderCount;
    if (orderCount > 0) {
        throw ApiError.badRequest(
            `Cannot delete: this newspaper has ${orderCount} order(s). Hide it from the form instead.`,
        );
    }

    const result = await prisma.newspaper.delete({ where: { id } });

    void revalidateFrontend([CACHE_TAG]);
    return result;
};

export const newspaperService = {
    addNewspaper,
    getPublicNewspapers,
    getAllNewspapers,
    getNewspaperById,
    updateNewspaper,
    updateStatus,
    deleteNewspaper,
};
