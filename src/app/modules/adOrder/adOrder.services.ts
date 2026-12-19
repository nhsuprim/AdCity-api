import { AdOrderStatus, AdPaymentStatus, Prisma } from "@prisma/client";
import { prisma } from "../../config/db";
import { ApiError } from "../../helpers/ApiError";
import { IAuthUser } from "../../interface/auth";
import { AD_ORDER_STATUSES } from "./adOrder.validation";
import { notificationService } from "../notification/notification.services";
import { staffBonusService } from "../staffBonus/staffBonus.services";

type AdOrderItemInput = {
    newspaperId: string;
    size: string;
    publishDate: string;
    amount?: number | null;
    publisherPayment?: "DUE" | "PAID" | null;
};

type AdOrderInput = {
    orderDate: string;
    matterNumber: string | null;
    moduleId: string;
    items: AdOrderItemInput[];
    description: string | null;
    organization: string;
    address: string | null;
    name: string | null;
    phone: string;
    totalAmount?: number | null;
    paidAmount: number;
    givenByOffice: string | null;
    givenByStaffId?: string | null;
    billCompanyId?: string | null;
    givenByNotes: string | null;
    status?: AdOrderStatus;
};

export type AdOrderQuery = {
    search?: string;
    moduleId?: string; // module-এর id, অথবা "none" = কোনো module-এ নেই
    status?: string;
    paymentStatus?: string;
    newspaperId?: string;
    staffId?: string;
    from?: string; // YYYY-MM-DD (Order Date)
    to?: string;
    page?: string;
    limit?: string;
};

// "YYYY-MM-DD" → ঢাকার সেই দিনের শুরু
const dhakaDay = (ymd: string) => new Date(`${ymd}T00:00:00+06:00`);

const roundMoney = (n: number) => Math.round(n * 100) / 100;

// মোট আর পরিশোধিত থেকে বাকি ও পেমেন্টের অবস্থা — মোট না থাকলে ("দাম ঠিক হয়নি") বাকি ০
export const paymentOf = (total: number | null, paid: number) => {
    if (total === null) return { dueAmount: 0, paymentStatus: (paid > 0 ? "PARTIAL" : "DUE") as AdPaymentStatus };
    const due = roundMoney(Math.max(0, total - paid));
    const paymentStatus: AdPaymentStatus = due <= 0 ? "PAID" : paid > 0 ? "PARTIAL" : "DUE";
    return { dueAmount: due, paymentStatus };
};

// মোট খালি → পত্রিকার টাকার যোগফল; কোনো টাকাই নেই → null
const totalOf = (payload: { totalAmount?: number | null; items: { amount?: number | null }[] }) => {
    if (payload.totalAmount != null) return roundMoney(payload.totalAmount);
    const withAmount = payload.items.filter((i) => i.amount != null);
    return withAmount.length ? roundMoney(withAmount.reduce((s, i) => s + (i.amount ?? 0), 0)) : null;
};

// সব টাকা পরিশোধ → "পেমেন্ট সম্পন্ন"; আবার বাকি হলে "বিল ডেলিভারি"-তে ফেরে
const autoStatus = (status: AdOrderStatus, total: number | null, due: number): AdOrderStatus => {
    if (status === "CANCELLED") return status;
    if (total !== null && total > 0 && due <= 0) return "PAYMENT_DONE";
    if (status === "PAYMENT_DONE" && due > 0) return "BILL_DELIVERED";
    return status;
};

const assertNewspapers = async (ids: string[]) => {
    const unique = [...new Set(ids)];
    const found = await prisma.newspaper.findMany({ where: { id: { in: unique } }, select: { id: true, name: true } });
    if (found.length !== unique.length) throw ApiError.badRequest("Newspaper not found");
    return new Map(found.map((n) => [n.id, n.name]));
};

// matter number দিলে একই নম্বর আরেকটা অর্ডারে থাকতে পারে না
const assertMatterFree = async (matterNumber: string | null, exceptId?: string) => {
    if (!matterNumber) return;
    const taken = await prisma.adOrder.findFirst({
        where: { matterNumber, ...(exceptId ? { id: { not: exceptId } } : {}) },
        select: { id: true },
    });
    if (taken) throw ApiError.conflict("This matter number already exists");
};

const findStaff = async (staffId?: string | null) => {
    if (!staffId) return null;
    const staff = await prisma.user.findUnique({ where: { id: staffId }, select: { id: true, name: true } });
    if (!staff) throw ApiError.badRequest("Selected staff not found");
    return staff;
};

const assertModule = async (moduleId: string) => {
    const found = await prisma.businessModule.findUnique({ where: { id: moduleId }, select: { id: true, name: true } });
    if (!found) throw ApiError.badRequest("Module not found");
    return found;
};

const toData = async (payload: AdOrderInput, exceptId?: string) => {
    const [names, staff, module, , billCompany] = await Promise.all([
        assertNewspapers(payload.items.map((i) => i.newspaperId)),
        findStaff(payload.givenByStaffId),
        assertModule(payload.moduleId),
        assertMatterFree(payload.matterNumber, exceptId),
        payload.billCompanyId
            ? prisma.billCompany.findUnique({ where: { id: payload.billCompanyId }, select: { id: true } })
            : Promise.resolve(null),
    ]);
    if (payload.billCompanyId && !billCompany) throw ApiError.badRequest("Company not found");

    const items = payload.items.map((i) => ({
        newspaperId: i.newspaperId,
        newspaperName: names.get(i.newspaperId) as string,
        size: i.size,
        publishDate: dhakaDay(i.publishDate),
        amount: i.amount != null ? roundMoney(i.amount) : null,
        publisherPayment: i.publisherPayment ?? null,
    }));
    const totalAmount = totalOf(payload);
    const paidAmount = roundMoney(payload.paidAmount);
    const payment = paymentOf(totalAmount, paidAmount);
    const first = items[0];

    return {
        orderDate: dhakaDay(payload.orderDate),
        matterNumber: payload.matterNumber,
        moduleId: module.id,
        moduleName: module.name,
        items,
        newspaperIds: [...new Set(items.map((i) => i.newspaperId))],
        newspaperId: first.newspaperId,
        newspaperName: [...new Set(items.map((i) => i.newspaperName))].join(", "),
        size: first.size,
        publishDate: new Date(Math.min(...items.map((i) => i.publishDate.getTime()))),
        description: payload.description,
        organization: payload.organization,
        address: payload.address,
        name: payload.name,
        phone: payload.phone,
        totalAmount,
        paidAmount,
        ...payment,
        // staff থাকলে office না — একটাই
        givenByOffice: staff ? null : payload.givenByOffice,
        givenByStaffId: staff?.id ?? null,
        givenByStaffName: staff?.name ?? null,
        givenByNotes: payload.givenByNotes,
        status: autoStatus(payload.status ?? "NEW", totalAmount, payment.dueAmount),
        billCompanyId: billCompany?.id ?? null,
    };
};

// ---------------- তৈরি / বদল / মোছা ----------------

const createAdOrder = async (payload: AdOrderInput, user?: IAuthUser) => {
    const data = await toData(payload);
    const order = await prisma.adOrder.create({
        data: { ...data, createdById: user?.id, createdByName: user?.name },
    });
    // 🔔 — যে নিজে দিল তার কাছে আগেই "পড়া"
    void notificationService.businessOrderCreated(order, user?.id);
    return order;
};

const getAdOrderById = async (id: string) => {
    const order = await prisma.adOrder.findUnique({ where: { id } });
    if (!order) throw ApiError.notFound("Business order not found");
    // print-এর প্যাড
    const company = order.billCompanyId
        ? await prisma.billCompany.findUnique({
              where: { id: order.billCompanyId },
              select: { id: true, name: true, prefix: true, padImageUrl: true, padTopMm: true, padBottomMm: true },
          })
        : null;
    return { ...order, company };
};

const updateAdOrder = async (id: string, payload: AdOrderInput, user?: IAuthUser) => {
    await getAdOrderById(id);
    const data = await toData(payload, id);
    // staff bonus-এর টাকা দেওয়া থাকলে staff বদলানো যায় না
    await staffBonusService.assertOrderEditAllowed(id, data.givenByStaffId ?? null, data.totalAmount ?? 0);
    await prisma.adOrder.update({
        where: { id },
        data: { ...data, updatedByName: user?.name ?? null },
    });
    // শতাংশ bonus নতুন মোট টাকায় আবার হিসাব
    await staffBonusService.afterOrderEdit(id);
    return getAdOrderById(id);
};

const deleteAdOrder = async (id: string) => {
    await getAdOrderById(id);
    await staffBonusService.deleteOrderPayments(id);
    return prisma.adOrder.delete({ where: { id } });
};

// ---------------- খোঁজা / filter ----------------

const buildWhere = (query: AdOrderQuery): Prisma.AdOrderWhereInput => {
    const and: Prisma.AdOrderWhereInput[] = [];

    if (query.search?.trim()) {
        const s = query.search.trim();
        const digits = s.replace(/\D/g, "");
        and.push({
            OR: [
                { matterNumber: { contains: s, mode: "insensitive" } },
                { name: { contains: s, mode: "insensitive" } },
                { organization: { contains: s, mode: "insensitive" } },
                { newspaperName: { contains: s, mode: "insensitive" } },
                ...(digits.length >= 3 ? [{ phone: { contains: digits } }] : []),
            ],
        });
    }
    // Mongo-তে কখনো না-বসানো ঘর null-এর সাথে মেলে না, তাই isSet দিয়েও দেখা হয়
    if (query.moduleId === "none") {
        and.push({ OR: [{ moduleId: null }, { moduleId: { isSet: false } }] });
    } else if (query.moduleId && /^[a-f\d]{24}$/i.test(query.moduleId)) {
        and.push({ moduleId: query.moduleId });
    }
    if (query.status && (AD_ORDER_STATUSES as readonly string[]).includes(query.status)) {
        and.push({ status: query.status as AdOrderStatus });
    }
    // UNPAID = টাকা বাকি আছে এমন সব (আংশিক + পুরো বাকি)
    if (query.paymentStatus === "UNPAID") {
        and.push({ paymentStatus: { in: ["PARTIAL", "DUE"] } });
    } else if (query.paymentStatus && ["PAID", "PARTIAL", "DUE"].includes(query.paymentStatus)) {
        and.push({ paymentStatus: query.paymentStatus as AdPaymentStatus });
    }
    if (query.newspaperId && /^[a-f\d]{24}$/i.test(query.newspaperId)) {
        and.push({ newspaperIds: { has: query.newspaperId } });
    }
    if (query.staffId && /^[a-f\d]{24}$/i.test(query.staffId)) {
        and.push({ givenByStaffId: query.staffId });
    }
    // Order Date — ঢাকার দিন ধরে (পর্যন্ত = সেই দিনের শেষ পর্যন্ত)
    const isDate = (v?: string) => Boolean(v && /^\d{4}-\d{2}-\d{2}$/.test(v));
    if (isDate(query.from) || isDate(query.to)) {
        and.push({
            orderDate: {
                ...(isDate(query.from) ? { gte: dhakaDay(query.from!) } : {}),
                ...(isDate(query.to) ? { lt: new Date(dhakaDay(query.to!).getTime() + 24 * 60 * 60 * 1000) } : {}),
            },
        });
    }

    return and.length ? { AND: and } : {};
};

// নতুন অর্ডারের তারিখ আগে
const orderBy: Prisma.AdOrderOrderByWithRelationInput[] = [{ orderDate: "desc" }, { createdAt: "desc" }];

const getAllAdOrders = async (query: AdOrderQuery) => {
    const page = Math.max(Number(query.page) || 1, 1);
    const limit = Math.min(Math.max(Number(query.limit) || 20, 1), 100);
    const where = buildWhere(query);

    const [data, total] = await Promise.all([
        prisma.adOrder.findMany({ where, orderBy, skip: (page - 1) * limit, take: limit }),
        prisma.adOrder.count({ where }),
    ]);

    return { data, meta: { page, limit, total, totalPages: Math.ceil(total / limit) } };
};

// filter অনুযায়ী মোট হিসাব (উপরের কার্ড ও report-এর নিচের যোগফল)
const getSummary = async (query: AdOrderQuery) => {
    const result = await prisma.adOrder.aggregate({
        where: buildWhere(query),
        _count: { _all: true },
        _sum: { totalAmount: true, paidAmount: true, dueAmount: true },
    });
    return {
        count: result._count._all,
        totalAmount: roundMoney(result._sum.totalAmount ?? 0),
        paidAmount: roundMoney(result._sum.paidAmount ?? 0),
        dueAmount: roundMoney(result._sum.dueAmount ?? 0),
    };
};

// Print / PDF — filter করা সব অর্ডার (pagination ছাড়া, সর্বোচ্চ ৫০০০)
export const REPORT_LIMIT = 5000;

const getReport = async (query: AdOrderQuery) => {
    const where = buildWhere(query);
    const [items, summary] = await Promise.all([
        prisma.adOrder.findMany({ where, orderBy, take: REPORT_LIMIT }),
        getSummary(query),
    ]);
    return { items, summary, truncated: summary.count > items.length };
};

// ফর্ম / filter-এর dropdown — module, পত্রিকা আর staff একসাথে
// (NEWSPAPER_VIEW / STAFF_VIEW permission না থাকলেও অর্ডার দেওয়া যায়)
const getFormOptions = async () => {
    const [modules, newspapers, staff, companies] = await Promise.all([
        prisma.businessModule.findMany({
            orderBy: [{ isActive: "desc" }, { sortOrder: "asc" }, { name: "asc" }],
            select: { id: true, name: true, isActive: true },
        }),
        prisma.newspaper.findMany({
            orderBy: [{ isActive: "desc" }, { sortOrder: "asc" }, { name: "asc" }],
            select: { id: true, name: true, isActive: true },
        }),
        prisma.user.findMany({
            where: { status: "ACTIVE" },
            orderBy: { name: "asc" },
            select: { id: true, name: true },
        }),
        // print-এ কার প্যাড — Bill সেটিং-এর প্রতিষ্ঠান
        prisma.billCompany.findMany({
            where: { isActive: true },
            orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
            select: { id: true, name: true, prefix: true, padImageUrl: true },
        }),
    ]);
    return { modules, newspapers, staff, companies };
};

// ---------------- সব module একসাথে (Business Order-এর মূল পাতা) ----------------

const OVERVIEW_ORDERS_PER_MODULE = 20;

// column-এর card-এ যা লাগে শুধু সেটুকু — উত্তর ছোট থাকে
const overviewOrderSelect = {
    id: true,
    matterNumber: true,
    orderDate: true,
    newspaperName: true,
    name: true,
    organization: true,
    totalAmount: true,
    paidAmount: true,
    dueAmount: true,
    paymentStatus: true,
    status: true,
    moduleId: true,
} satisfies Prisma.AdOrderSelect;

// উপরে সব module মিলিয়ে হিসাব, নিচে প্রতিটা module-এর হিসাব + সাম্প্রতিক ২০টা অর্ডার।
// খোঁজা আর তারিখ filter সব column-এ একসাথে খাটে। লুকানো module দেখায় না।
const getOverview = async (query: AdOrderQuery) => {
    const base: AdOrderQuery = {
        search: query.search,
        from: query.from,
        to: query.to,
        paymentStatus: query.paymentStatus,
    };
    const modules = await prisma.businessModule.findMany({
        where: { isActive: true },
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
        select: { id: true, name: true, sortOrder: true },
    });

    // সব module-এর যোগফল একটা query-তে (module প্রতি আলাদা না)
    const [overall, unassigned, grouped, ordersPerModule] = await Promise.all([
        getSummary(base),
        prisma.adOrder.count({ where: buildWhere({ ...base, moduleId: "none" }) }),
        prisma.adOrder.groupBy({
            by: ["moduleId"],
            where: { AND: [buildWhere(base), { moduleId: { in: modules.map((m) => m.id) } }] },
            _count: { _all: true },
            _sum: { totalAmount: true, paidAmount: true, dueAmount: true },
        }),
        Promise.all(
            modules.map((m) =>
                prisma.adOrder.findMany({
                    where: buildWhere({ ...base, moduleId: m.id }),
                    orderBy,
                    take: OVERVIEW_ORDERS_PER_MODULE,
                    select: overviewOrderSelect,
                }),
            ),
        ),
    ]);
    const sumOf = new Map(grouped.map((g) => [g.moduleId, g]));
    const columns = modules.map((m, i) => {
        const g = sumOf.get(m.id);
        return {
            module: m,
            summary: {
                count: g?._count._all ?? 0,
                totalAmount: roundMoney(g?._sum.totalAmount ?? 0),
                paidAmount: roundMoney(g?._sum.paidAmount ?? 0),
                dueAmount: roundMoney(g?._sum.dueAmount ?? 0),
            },
            orders: ordersPerModule[i],
        };
    });

    return { overall, unassignedCount: unassigned, columns };
};

// ---------------- Module পরিচালনা ----------------

type ModuleInput = { name: string; sortOrder?: number; isActive?: boolean };

const rethrowDuplicateModule = (error: unknown): never => {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw ApiError.conflict("A module with this name already exists");
    }
    throw error;
};

// একই ক্রম দুটো module-এ থাকতে পারে না
const assertSortOrderFree = async (sortOrder: number, exceptId?: string) => {
    const taken = await prisma.businessModule.findFirst({
        where: { sortOrder, ...(exceptId ? { id: { not: exceptId } } : {}) },
        select: { name: true },
    });
    if (taken) throw ApiError.conflict(`Order ${sortOrder} is already used by "${taken.name}"`);
};

// পরের খালি ক্রম (সবচেয়ে বড় + ১)
const nextSortOrder = async () => {
    const last = await prisma.businessModule.findFirst({ orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
    return (last?.sortOrder ?? 0) + 1;
};

// menu-র জন্য শুধু চালু module; management পাতার জন্য সব (অর্ডারের সংখ্যা সহ)
const getModules = async (includeHidden: boolean) => {
    const modules = await prisma.businessModule.findMany({
        where: includeHidden ? {} : { isActive: true },
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
        include: { _count: { select: { orders: true } } },
    });
    return modules.map(({ _count, ...m }) => ({ ...m, orderCount: _count.orders }));
};

const getModuleById = async (id: string) => {
    const found = await prisma.businessModule.findUnique({ where: { id } });
    if (!found) throw ApiError.notFound("Module not found");
    return found;
};

const createModule = async (payload: ModuleInput) => {
    const sortOrder = payload.sortOrder ?? (await nextSortOrder());
    await assertSortOrderFree(sortOrder);
    try {
        return await prisma.businessModule.create({
            data: { name: payload.name, sortOrder, isActive: payload.isActive ?? true },
        });
    } catch (error) {
        return rethrowDuplicateModule(error);
    }
};

const updateModule = async (id: string, payload: Partial<ModuleInput>) => {
    const before = await getModuleById(id);
    if (payload.sortOrder !== undefined && payload.sortOrder !== before.sortOrder) {
        await assertSortOrderFree(payload.sortOrder, id);
    }
    try {
        const updated = await prisma.businessModule.update({ where: { id }, data: payload });
        // নাম বদলালে অর্ডারে রাখা নামও বদলে যায়
        if (payload.name && payload.name !== before.name) {
            await prisma.adOrder.updateMany({ where: { moduleId: id }, data: { moduleName: payload.name } });
        }
        return updated;
    } catch (error) {
        return rethrowDuplicateModule(error);
    }
};

// অর্ডার থাকলে মোছা যায় না — শুধু লুকানো যায়
const deleteModule = async (id: string) => {
    const mod = await getModuleById(id);
    const orderCount = await prisma.adOrder.count({ where: { moduleId: id } });
    if (orderCount > 0) {
        throw ApiError.conflict(`This module has ${orderCount} order(s). Hide it instead of deleting.`);
    }
    return prisma.businessModule.delete({ where: { id } });
};

export const adOrderService = {
    createAdOrder,
    getAdOrderById,
    updateAdOrder,
    deleteAdOrder,
    getAllAdOrders,
    getSummary,
    getReport,
    getFormOptions,
    getOverview,
    getModules,
    getModuleById,
    createModule,
    updateModule,
    deleteModule,
};
