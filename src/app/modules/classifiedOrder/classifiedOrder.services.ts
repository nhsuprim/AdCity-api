import { Request } from "express";
import { ClassifiedOrderStatus, PaymentStatus, Prisma } from "@prisma/client";
import { prisma } from "../../config/db";
import { env } from "../../config/env";
import { ApiError } from "../../helpers/ApiError";
import { documentUploader } from "../../helpers/fileUploaders";
import { IFile } from "../../interface/file";
import { IAuthUser } from "../../interface/auth";
import { calcAdPrice, countWords } from "../../utils/calcAdPrice";
import { generateOrderNumber, todayInDhaka } from "../../utils/orderNumber";
import { orderEmails } from "./classifiedOrder.emails";
import { notificationService } from "../notification/notification.services";

// Recycle Bin-এ ফাইল কত দিন থাকবে — .env-এর RECYCLE_BIN_DAYS (default ৮)
export const RECYCLE_BIN_DAYS = env.recycleBinDays;
const DAY_MS = 24 * 60 * 60 * 1000;

// ঢাকার তারিখ ধরে হিসাব: যেদিন মোছা হয়েছে সেই তারিখ + N দিন, সেদিন রাত ১২টায় (ঢাকা সময়) মুছে যাবে
// যেমন ২৩ নভেম্বর যেকোনো সময় মুছলে (৮ দিন) → ১ ডিসেম্বর ০০:০০
const dhakaDate = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" }); // "2026-11-23"
const dhakaMidnight = (ymd: string) => new Date(`${ymd}T00:00:00+06:00`);

const purgeAtOf = (deletedAt: Date) =>
    new Date(dhakaMidnight(dhakaDate(deletedAt)).getTime() + RECYCLE_BIN_DAYS * DAY_MS);

type AdminCreateOrderInput = CreateOrderInput & {
    status: ClassifiedOrderStatus;
    paymentStatus: PaymentStatus;
    bkashTrxId?: string;
    adminNote?: string;
    customTotal?: number | null;
};

type CreateOrderInput = {
    newspaperId: string;
    name?: string;
    organization?: string;
    phone: string;
    email?: string;
    publishDate?: string;
    adTitle: string;
    adText: string;
};

// গ্রাহককে যা দেখানো যাবে (admin note, ফাইলের id ইত্যাদি বাদ)
const publicSelect = {
    orderNumber: true,
    newspaperName: true,
    adTitle: true,
    adText: true,
    wordCount: true,
    subtotal: true,
    vatPercent: true,
    vatAmount: true,
    totalAmount: true,
    name: true,
    publishDate: true,
    fileName: true,
    fileDeletedAt: true,
    status: true,
    paymentStatus: true,
    bkashTrxId: true,
    paymentSubmittedAt: true,
    paidAt: true,
    createdAt: true,
} satisfies Prisma.ClassifiedOrderSelect;

// ---------------- দুই ধরনের অর্ডারেই লাগে ----------------

type NewspaperRow = NonNullable<Awaited<ReturnType<typeof prisma.newspaper.findFirst>>>;
type OrderCreateData = Omit<Prisma.ClassifiedOrderUncheckedCreateInput, "orderNumber">;

// সংযুক্ত ফাইল (ঐচ্ছিক) → cloudinary
const uploadFile = async (file?: IFile): Promise<Partial<OrderCreateData>> => {
    if (!file) return {};
    const uploaded = await documentUploader.uploadToCloudinary(file, "classified-orders");
    return {
        fileUrl: uploaded.secure_url,
        filePublicId: uploaded.public_id,
        fileName: file.originalname,
        fileMimeType: file.mimetype,
        fileResourceType: uploaded.resource_type,
    };
};

// পত্রিকার দামের snapshot + গ্রাহকের তথ্য
const orderData = (
    newspaper: NewspaperRow,
    payload: CreateOrderInput,
    words: number,
    price: ReturnType<typeof calcAdPrice>,
): OrderCreateData => ({
    newspaperId: newspaper.id,
    newspaperName: newspaper.name,
    baseWords: newspaper.baseWords,
    basePrice: newspaper.basePrice,
    extraWordPrice: newspaper.extraWordPrice,
    vatPercent: newspaper.vatPercent,
    adTitle: payload.adTitle,
    adText: payload.adText,
    wordCount: words,
    subtotal: price.subtotal,
    vatAmount: Math.round(price.vat * 100) / 100,
    totalAmount: price.total,
    name: payload.name,
    organization: payload.organization,
    phone: payload.phone,
    email: payload.email,
    publishDate: payload.publishDate ? new Date(`${payload.publishDate}T00:00:00+06:00`) : null,
});

// অর্ডার নম্বর — একই হলে আবার চেষ্টা
const saveOrder = async (data: OrderCreateData) => {
    for (let attempt = 0; attempt < 5; attempt++) {
        try {
            return await prisma.classifiedOrder.create({
                data: { ...data, orderNumber: generateOrderNumber() },
            });
        } catch (error) {
            const isDuplicate = error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
            if (!isDuplicate) throw error;
        }
    }
    throw ApiError.internal("Could not create order, please try again");
};

// একই TrxID অন্য অর্ডারে ব্যবহার হয়েছে কিনা
const assertTrxIdUnused = async (trxId: string, exceptOrderId?: string) => {
    const used = await prisma.classifiedOrder.findFirst({
        where: { bkashTrxId: trxId, ...(exceptOrderId ? { id: { not: exceptOrderId } } : {}) },
        select: { id: true },
    });
    if (used) throw ApiError.conflict("This Transaction ID is already used for another order");
};

// ---------------- Public: অর্ডার জমা ----------------

const createOrder = async (req: Request) => {
    const payload = req.body as CreateOrderInput;

    // পত্রিকা — active কিনা
    const newspaper = await prisma.newspaper.findFirst({
        where: { id: payload.newspaperId, isActive: true },
    });
    if (!newspaper) throw ApiError.badRequest("Selected newspaper is not available");

    // শিরোনাম — Sample Ads-এর active বাংলা শিরোনাম হতে হবে
    const title = await prisma.sampleAd.findFirst({
        where: { title: payload.adTitle, isActive: true, language: "BN" },
        select: { id: true },
    });
    if (!title) throw ApiError.badRequest("Invalid ad title");

    if (payload.publishDate && payload.publishDate < todayInDhaka()) {
        throw ApiError.badRequest("Publish date cannot be in the past");
    }

    // দাম — browser-এর হিসাব না, এখানে নতুন করে
    const words = countWords(payload.adText);
    const price = calcAdPrice(newspaper, words);
    if (price.isOverLimit) {
        throw ApiError.badRequest(`Maximum ${newspaper.maxWords} words allowed for ${newspaper.name}`);
    }

    const order = await saveOrder({
        ...orderData(newspaper, payload, words, price),
        ...(await uploadFile(req.file as IFile | undefined)),
    });

    orderEmails.notifyNewOrder(order);
    void notificationService.classifiedOrderCreated(order);

    return {
        orderNumber: order.orderNumber,
        phone: order.phone,
        newspaperName: order.newspaperName,
        totalAmount: order.totalAmount,
        paymentStatus: order.paymentStatus,
        emailSent: Boolean(order.email),
    };
};

// ---------------- Public: অর্ডার দেখা (শুধু অর্ডার নম্বর) ----------------

// নম্বর জানলেই দেখা যায় — তাই নাম আর ফোন আংশিক লুকানো
const maskName = (name: string | null) =>
    name
        ? name
              .split(/\s+/)
              .map((w) => (w.length <= 2 ? w : `${w[0]}${"*".repeat(Math.min(w.length - 2, 4))}${w[w.length - 1]}`))
              .join(" ")
        : name;
const maskPhone = (phone: string) => (phone.length > 6 ? `${phone.slice(0, 3)}*****${phone.slice(-3)}` : "***");

const findByNumber = async (orderNumber: string) => {
    const order = await prisma.classifiedOrder.findFirst({
        where: { orderNumber },
        select: { ...publicSelect, phone: true },
    });
    if (!order) throw ApiError.notFound("No order found with this order number");

    // মোছা ফাইল গ্রাহক দেখবে না
    const { fileDeletedAt, phone, ...rest } = order;
    return {
        ...rest,
        name: maskName(rest.name),
        phone: maskPhone(phone),
        fileName: fileDeletedAt ? null : rest.fileName,
    };
};

const trackOrder = async (payload: { orderNumber: string }) => findByNumber(payload.orderNumber);

// ---------------- Public: বিকাশ TrxID জমা ----------------

const submitPayment = async (payload: { orderNumber: string; trxId: string }) => {
    const order = await prisma.classifiedOrder.findFirst({
        where: { orderNumber: payload.orderNumber },
    });
    if (!order) throw ApiError.notFound("No order found with this order number");

    if (order.paymentStatus === "PAID") throw ApiError.badRequest("This order is already paid");
    if (order.status === "CANCELLED") throw ApiError.badRequest("This order has been cancelled");

    await assertTrxIdUnused(payload.trxId, order.id);

    const updated = await prisma.classifiedOrder.update({
        where: { id: order.id },
        data: { bkashTrxId: payload.trxId, paymentSubmittedAt: new Date() },
    });

    orderEmails.notifyPaymentSubmitted(updated);

    return findByNumber(updated.orderNumber);
};

// ---------------- Admin ----------------

// Admin নিজে অর্ডার দেয় (ফোনে / অফিসে নেওয়া বিজ্ঞাপন)
// গ্রাহকের নিয়মের পার্থক্য: যেকোনো শিরোনাম, inactive পত্রিকাও, শব্দ-সীমা ছাড়, অতীতের তারিখ, কাস্টম মূল্য
const adminCreateOrder = async (req: Request & { user?: IAuthUser }) => {
    const payload = req.body as AdminCreateOrderInput;

    const newspaper = await prisma.newspaper.findUnique({ where: { id: payload.newspaperId } });
    if (!newspaper) throw ApiError.badRequest("Newspaper not found");

    if (payload.bkashTrxId) await assertTrxIdUnused(payload.bkashTrxId);

    const words = countWords(payload.adText);
    const price = calcAdPrice(newspaper, words);
    const hasCustomPrice = payload.customTotal !== undefined && payload.customTotal !== null;
    const now = new Date();

    const order = await saveOrder({
        ...orderData(newspaper, payload, words, price),
        ...(hasCustomPrice ? { totalAmount: payload.customTotal as number, isCustomPrice: true } : {}),
        status: payload.status,
        paymentStatus: payload.paymentStatus,
        paidAt: payload.paymentStatus === "PAID" ? now : null,
        bkashTrxId: payload.bkashTrxId,
        paymentSubmittedAt: payload.bkashTrxId ? now : null,
        adminNote: payload.adminNote,
        source: "ADMIN",
        createdById: req.user?.id,
        createdByName: req.user?.name,
        ...(await uploadFile(req.file as IFile | undefined)),
    });

    // গ্রাহক email দিলে তাকে জানাই (admin-কে আলাদা email লাগে না)
    orderEmails.notifyCustomerOnly(order);
    void notificationService.classifiedOrderCreated(order, req.user?.id);

    return order;
};

const getAllOrders = async (query: {
    search?: string;
    status?: string;
    paymentStatus?: string;
    newspaperId?: string;
    trx?: string; // "SUBMITTED" — TrxID দিয়েছে কিন্তু UNPAID
    source?: string; // CUSTOMER / ADMIN
    from?: string; // YYYY-MM-DD
    to?: string;
    page?: string;
    limit?: string;
    report?: string; // "1" = Print — filter করা সব (pagination ছাড়া, সর্বোচ্চ ৫০০০) + মোট টাকা
}) => {
    const isReport = query.report === "1";
    const page = isReport ? 1 : Math.max(Number(query.page) || 1, 1);
    const limit = isReport ? 5000 : Math.min(Math.max(Number(query.limit) || 20, 1), 100);

    const and: Prisma.ClassifiedOrderWhereInput[] = [];

    if (query.search) {
        const s = query.search.trim();
        and.push({
            OR: [
                { orderNumber: { contains: s, mode: "insensitive" } },
                { phone: { contains: s.replace(/\D/g, "") || s } },
                { name: { contains: s, mode: "insensitive" } },
                { email: { contains: s, mode: "insensitive" } },
                { bkashTrxId: { contains: s, mode: "insensitive" } },
            ],
        });
    }

    if (query.status && query.status in ClassifiedOrderStatus) {
        and.push({ status: query.status as ClassifiedOrderStatus });
    }
    if (query.paymentStatus && query.paymentStatus in PaymentStatus) {
        and.push({ paymentStatus: query.paymentStatus as PaymentStatus });
    }
    if (query.trx === "SUBMITTED") {
        and.push({ paymentStatus: "UNPAID", bkashTrxId: { not: null } });
    }
    if (query.newspaperId && /^[a-f\d]{24}$/i.test(query.newspaperId)) {
        and.push({ newspaperId: query.newspaperId });
    }
    if (query.source === "ADMIN" || query.source === "CUSTOMER") {
        and.push({ source: query.source });
    }
    if (query.from || query.to) {
        and.push({
            createdAt: {
                ...(query.from ? { gte: new Date(`${query.from}T00:00:00+06:00`) } : {}),
                ...(query.to ? { lte: new Date(`${query.to}T23:59:59.999+06:00`) } : {}),
            },
        });
    }

    const where: Prisma.ClassifiedOrderWhereInput = and.length ? { AND: and } : {};

    const [data, total] = await Promise.all([
        prisma.classifiedOrder.findMany({
            where,
            orderBy: { createdAt: "desc" },
            skip: (page - 1) * limit,
            take: limit,
            select: {
                id: true,
                orderNumber: true,
                newspaperName: true,
                adTitle: true,
                name: true,
                phone: true,
                organization: true,
                wordCount: true,
                totalAmount: true,
                status: true,
                paymentStatus: true,
                bkashTrxId: true,
                publishDate: true,
                fileUrl: true,
                source: true,
                createdAt: true,
            },
        }),
        prisma.classifiedOrder.count({ where }),
    ]);

    // Print-এর নিচের যোগফল (বাতিল বাদে)
    const sum = isReport
        ? await prisma.classifiedOrder.aggregate({
              where: { AND: [where, { status: { not: "CANCELLED" } }] },
              _sum: { totalAmount: true },
          })
        : null;

    return {
        data,
        meta: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit),
            ...(sum ? { totalAmount: Math.round((sum._sum.totalAmount ?? 0) * 100) / 100 } : {}),
        },
    };
};

const getOrderById = async (id: string) => {
    const order = await prisma.classifiedOrder.findUnique({ where: { id } });
    if (!order) throw ApiError.notFound("Order not found");
    return withPurgeAt(order);
};

// Recycle Bin-এ থাকলে কবে স্থায়ীভাবে মুছবে
const withPurgeAt = <T extends { fileDeletedAt: Date | null; filePurgedAt: Date | null }>(order: T) => ({
    ...order,
    filePurgeAt: order.fileDeletedAt && !order.filePurgedAt ? purgeAtOf(order.fileDeletedAt) : null,
    recycleBinDays: RECYCLE_BIN_DAYS,
});

const updateOrder = async (
    id: string,
    payload: { status?: ClassifiedOrderStatus; paymentStatus?: PaymentStatus; adminNote?: string | null },
) => {
    const order = await getOrderById(id);

    const data: Prisma.ClassifiedOrderUpdateInput = {};
    if (payload.status) data.status = payload.status;
    if (payload.adminNote !== undefined) data.adminNote = payload.adminNote || null;

    if (payload.paymentStatus && payload.paymentStatus !== order.paymentStatus) {
        data.paymentStatus = payload.paymentStatus;
        data.paidAt = payload.paymentStatus === "PAID" ? new Date() : null;
    }

    return withPurgeAt(await prisma.classifiedOrder.update({ where: { id }, data }));
};

// ড্যাশবোর্ড / filter-এর পাশে সংখ্যা
const getOrderStats = async () => {
    const [total, unpaid, awaitingVerify, paid, newOrders] = await Promise.all([
        prisma.classifiedOrder.count(),
        prisma.classifiedOrder.count({ where: { paymentStatus: "UNPAID" } }),
        prisma.classifiedOrder.count({ where: { paymentStatus: "UNPAID", bkashTrxId: { not: null } } }),
        prisma.classifiedOrder.count({ where: { paymentStatus: "PAID" } }),
        prisma.classifiedOrder.count({ where: { status: "NEW" } }),
    ]);
    return { total, unpaid, awaitingVerify, paid, newOrders };
};

// admin-এর জন্য সংযুক্ত ফাইলের signed link (১০ মিনিট)
const getOrderFileUrl = async (id: string) => {
    const order = await prisma.classifiedOrder.findUnique({
        where: { id },
        select: { filePublicId: true, fileResourceType: true, fileName: true, fileMimeType: true, fileUrl: true },
    });
    if (!order) throw ApiError.notFound("Order not found");
    if (!order.filePublicId) throw ApiError.notFound("This order has no attached file");

    // Recycle Bin-এ থাকলেও admin খুলে দেখতে পারে (ফেরত আনার আগে যাচাই)
    const isImage = order.fileMimeType?.startsWith("image/") && order.fileResourceType === "image";
    // ছবি সরাসরি খোলে — শুধু PDF / Word-এর জন্য signed link
    const url =
        isImage && order.fileUrl
            ? order.fileUrl
            : documentUploader.getPrivateFileUrl({
                  publicId: order.filePublicId,
                  resourceType: order.fileResourceType,
                  fileName: order.fileName,
                  mimeType: order.fileMimeType,
              });

    return { url, fileName: order.fileName };
};

// ---------------- Recycle Bin (অর্ডারের ফাইল) ----------------

const findOrderWithFile = async (id: string) => {
    const order = await prisma.classifiedOrder.findUnique({ where: { id } });
    if (!order) throw ApiError.notFound("Order not found");
    if (!order.filePublicId) throw ApiError.badRequest("This order has no attached file");
    return order;
};

// ফাইল Recycle Bin-এ পাঠানো — Cloudinary-তে থেকে যায়, মেয়াদের তারিখে স্থায়ীভাবে মুছবে
const deleteOrderFile = async (id: string, user?: IAuthUser) => {
    const order = await findOrderWithFile(id);
    if (order.fileDeletedAt) throw ApiError.badRequest("The file is already in the Recycle Bin");

    const updated = await prisma.classifiedOrder.update({
        where: { id },
        data: { fileDeletedAt: new Date(), fileDeletedByName: user?.name ?? null },
    });
    return withPurgeAt(updated);
};

// MongoDB: নতুন field যোগের আগের (বা কখনো set না হওয়া) অর্ডারে filePurgedAt field-টাই থাকে না।
// Prisma-য় { filePurgedAt: null } শুধু "null" লেখা document আনে, field না থাকাগুলো আনে না —
// তাই দুটোই ধরতে isSet: false লাগে
const NOT_PURGED: Prisma.ClassifiedOrderWhereInput = {
    OR: [{ filePurgedAt: null }, { filePurgedAt: { isSet: false } }],
};

// Recycle Bin থেকে ফেরত
const restoreOrderFile = async (id: string) => {
    const order = await findOrderWithFile(id);
    if (!order.fileDeletedAt) throw ApiError.badRequest("The file is not in the Recycle Bin");

    const updated = await prisma.classifiedOrder.update({
        where: { id },
        data: { fileDeletedAt: null, fileDeletedByName: null },
    });
    return withPurgeAt(updated);
};

// Cloudinary থেকে স্থায়ীভাবে মোছা — অর্ডারের বাকি তথ্য আর ফাইলের নাম থাকে
const purgeFile = async (order: { id: string; filePublicId: string | null; fileResourceType: string | null }) => {
    if (order.filePublicId) {
        await documentUploader.destroyDocument(order.filePublicId, order.fileResourceType);
    }
    return prisma.classifiedOrder.update({
        where: { id: order.id },
        data: {
            fileUrl: null,
            filePublicId: null,
            fileMimeType: null,
            fileResourceType: null,
            filePurgedAt: new Date(),
        },
    });
};

// Recycle Bin থেকে এখনই স্থায়ীভাবে মোছা (মেয়াদের অপেক্ষা ছাড়া)
const purgeOrderFileNow = async (id: string) => {
    const order = await findOrderWithFile(id);
    if (!order.fileDeletedAt) {
        throw ApiError.badRequest("Move the file to the Recycle Bin first");
    }
    return withPurgeAt(await purgeFile(order));
};

// Recycle Bin-এর তালিকা
const getRecycleBin = async () => {
    const orders = await prisma.classifiedOrder.findMany({
        where: { fileDeletedAt: { not: null }, filePublicId: { not: null }, ...NOT_PURGED },
        orderBy: { fileDeletedAt: "desc" },
        select: {
            id: true,
            orderNumber: true,
            newspaperName: true,
            name: true,
            phone: true,
            fileName: true,
            fileMimeType: true,
            fileDeletedAt: true,
            fileDeletedByName: true,
            filePurgedAt: true,
        },
    });
    return orders.map(withPurgeAt);
};

// মেয়াদের তারিখ এসে যাওয়া ফাইল স্থায়ীভাবে মোছা (background job ডাকে)
// মোছার তারিখ + N দিন ≤ আজ (ঢাকা) হলে মুছবে → অর্থাৎ মোছা হয়েছে (আজ − N + 1) তারিখের আগে
const purgeExpiredFiles = async () => {
    const todayStart = dhakaMidnight(dhakaDate(new Date()));
    const cutoff = new Date(todayStart.getTime() - (RECYCLE_BIN_DAYS - 1) * DAY_MS);
    const expired = await prisma.classifiedOrder.findMany({
        where: { fileDeletedAt: { lt: cutoff }, filePublicId: { not: null }, ...NOT_PURGED },
        select: { id: true, orderNumber: true, filePublicId: true, fileResourceType: true },
        take: 100,
    });

    let purged = 0;
    for (const order of expired) {
        try {
            await purgeFile(order);
            purged++;
        } catch (error) {
            // পরের বার আবার চেষ্টা হবে
            console.error(`🗑️  ${order.orderNumber}-এর ফাইল মোছা যায়নি:`, (error as Error).message);
        }
    }
    if (purged) console.log(`🗑️  Recycle Bin: ${purged}টি পুরোনো ফাইল স্থায়ীভাবে মুছে ফেলা হয়েছে`);
    return purged;
};

export const classifiedOrderService = {
    deleteOrderFile,
    restoreOrderFile,
    purgeOrderFileNow,
    getRecycleBin,
    purgeExpiredFiles,
    getOrderFileUrl,
    createOrder,
    adminCreateOrder,
    trackOrder,
    submitPayment,
    getAllOrders,
    getOrderById,
    updateOrder,
    getOrderStats,
};
