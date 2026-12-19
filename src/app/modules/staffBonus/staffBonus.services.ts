import { BonusType, Prisma } from "@prisma/client";
import { randomUUID } from "crypto";
import { prisma } from "../../config/db";
import { ApiError } from "../../helpers/ApiError";
import { IAuthUser } from "../../interface/auth";

const round = (n: number) => Math.round(n * 100) / 100;
const dhakaDay = (ymd: string) => new Date(`${ymd}T00:00:00+06:00`);
const dhakaNextDay = (ymd: string) => new Date(dhakaDay(ymd).getTime() + 24 * 60 * 60 * 1000);

// শতাংশ হলে অর্ডারের মোট টাকার উপর, নইলে সরাসরি টাকা
export const calcBonusAmount = (type: BonusType, value: number, orderTotal: number) =>
    round(type === "PERCENT" ? (orderTotal * value) / 100 : value);

const orderBonusSelect = {
    id: true,
    matterNumber: true,
    moduleId: true,
    moduleName: true,
    orderDate: true,
    name: true,
    totalAmount: true,
    givenByStaffId: true,
    givenByStaffName: true,
    bonusType: true,
    bonusValue: true,
    bonusAmount: true,
    bonusPaidAmount: true,
    bonusDueAmount: true,
} satisfies Prisma.AdOrderSelect;

const findOrder = async (orderId: string) => {
    const order = await prisma.adOrder.findUnique({ where: { id: orderId }, select: orderBonusSelect });
    if (!order) throw ApiError.notFound("Business order not found");
    return order;
};

// দেওয়া টাকা যোগ করে অর্ডারে paid / due আবার বসায়
const recalc = async (orderId: string) => {
    const order = await findOrder(orderId);
    const agg = await prisma.staffBonusPayment.aggregate({ where: { orderId }, _sum: { amount: true } });
    const paid = round(agg._sum.amount ?? 0);
    const amount = order.bonusAmount ?? 0;
    return prisma.adOrder.update({
        where: { id: orderId },
        data: {
            bonusPaidAmount: order.bonusType || paid ? paid : null,
            bonusDueAmount: order.bonusType ? round(Math.max(0, amount - paid)) : null,
        },
        select: orderBonusSelect,
    });
};

// ---------------- একটা অর্ডারের bonus ----------------

const getOrderBonus = async (orderId: string) => {
    const order = await findOrder(orderId);
    const payments = await prisma.staffBonusPayment.findMany({
        where: { orderId },
        orderBy: [{ paidAt: "desc" }, { createdAt: "desc" }],
    });
    return { order, payments };
};

const setOrderBonus = async (orderId: string, payload: { type: BonusType | null; value?: number | null }) => {
    const order = await findOrder(orderId);
    if (!order.givenByStaffId) {
        throw ApiError.badRequest("This order was not given by a staff member, so it has no commission");
    }
    const paid = order.bonusPaidAmount ?? 0;

    if (!payload.type) {
        if (paid > 0) throw ApiError.conflict("Commission has payments — delete them before removing the commission");
        await prisma.adOrder.update({
            where: { id: orderId },
            data: { bonusType: null, bonusValue: null, bonusAmount: null, bonusPaidAmount: null, bonusDueAmount: null },
        });
        return getOrderBonus(orderId);
    }

    const amount = calcBonusAmount(payload.type, payload.value as number, order.totalAmount ?? 0);
    if (amount < paid) {
        throw ApiError.conflict(`Commission (${amount}) cannot be less than what is already paid (${paid})`);
    }
    await prisma.adOrder.update({
        where: { id: orderId },
        data: { bonusType: payload.type, bonusValue: payload.value, bonusAmount: amount },
    });
    await recalc(orderId);
    return getOrderBonus(orderId);
};

const addPayment = async (
    orderId: string,
    payload: { amount: number; paidAt: string; note?: string | null },
    user?: IAuthUser,
) => {
    const order = await findOrder(orderId);
    if (!order.bonusType || !order.givenByStaffId) throw ApiError.badRequest("Set the commission first");
    const due = order.bonusDueAmount ?? 0;
    if (round(payload.amount) > due)
        throw ApiError.badRequest(`Amount cannot be more than the due commission (${due})`);

    await prisma.staffBonusPayment.create({
        data: {
            orderId,
            staffId: order.givenByStaffId,
            staffName: order.givenByStaffName ?? "",
            amount: round(payload.amount),
            paidAt: dhakaDay(payload.paidAt),
            note: payload.note || null,
            createdById: user?.id,
            createdByName: user?.name,
        },
    });
    await recalc(orderId);
    return getOrderBonus(orderId);
};

const deletePayment = async (paymentId: string) => {
    const payment = await prisma.staffBonusPayment.findUnique({ where: { id: paymentId } });
    if (!payment) throw ApiError.notFound("Payment not found");
    await prisma.staffBonusPayment.delete({ where: { id: paymentId } });
    await recalc(payment.orderId);
    return getOrderBonus(payment.orderId);
};

// ---------------- Staff-এর পাতা ----------------

type StaffQuery = { from?: string; to?: string; bonus?: string };

const dateWhere = (q: StaffQuery): Prisma.AdOrderWhereInput => {
    const range: Prisma.DateTimeFilter = {};
    if (q.from && /^\d{4}-\d{2}-\d{2}$/.test(q.from)) range.gte = dhakaDay(q.from);
    if (q.to && /^\d{4}-\d{2}-\d{2}$/.test(q.to)) range.lt = dhakaNextDay(q.to);
    return Object.keys(range).length ? { orderDate: range } : {};
};

// bonus filter: WITH = bonus দেওয়া, WITHOUT = এখনো বসানো হয়নি, DUE = বাকি আছে
const bonusWhere = (bonus?: string): Prisma.AdOrderWhereInput => {
    if (bonus === "WITH") return { bonusType: { not: null } };
    if (bonus === "WITHOUT") return { OR: [{ bonusType: null }, { bonusType: { isSet: false } }] };
    if (bonus === "DUE") return { bonusDueAmount: { gt: 0 } };
    return {};
};

const sumOf = (
    rows: { bonusAmount: number | null; bonusPaidAmount: number | null; bonusDueAmount: number | null }[],
) => ({
    totalBonus: round(rows.reduce((s, r) => s + (r.bonusAmount ?? 0), 0)),
    paidBonus: round(rows.reduce((s, r) => s + (r.bonusPaidAmount ?? 0), 0)),
    dueBonus: round(rows.reduce((s, r) => s + (r.bonusDueAmount ?? 0), 0)),
});

// বাম পাশের তালিকা — যে staff-এর অন্তত একটা অর্ডার আছে
const getSummary = async (q: StaffQuery) => {
    const orders = await prisma.adOrder.findMany({
        where: { givenByStaffId: { not: null }, ...dateWhere(q) },
        select: {
            givenByStaffId: true,
            givenByStaffName: true,
            bonusAmount: true,
            bonusPaidAmount: true,
            bonusDueAmount: true,
        },
    });
    const byStaff = new Map<string, { staffId: string; name: string; orders: typeof orders }>();
    for (const o of orders) {
        const id = o.givenByStaffId as string;
        const row = byStaff.get(id) ?? { staffId: id, name: o.givenByStaffName ?? "—", orders: [] };
        row.orders.push(o);
        byStaff.set(id, row);
    }
    // এখনকার নাম (staff-এর নাম বদলালে)
    const users = await prisma.user.findMany({
        where: { id: { in: [...byStaff.keys()] } },
        select: { id: true, name: true },
    });
    const nameOf = new Map(users.map((u) => [u.id, u.name]));
    const staff = [...byStaff.values()]
        .map((s) => ({
            staffId: s.staffId,
            name: nameOf.get(s.staffId) ?? s.name,
            orderCount: s.orders.length,
            ...sumOf(s.orders),
        }))
        .sort((a, b) => b.dueBonus - a.dueBonus || a.name.localeCompare(b.name));
    return { staff, overall: { orderCount: orders.length, ...sumOf(orders) } };
};

const REPORT_LIMIT = 2000;

const getStaffBonus = async (staffId: string, q: StaffQuery) => {
    const user = await prisma.user.findUnique({ where: { id: staffId }, select: { id: true, name: true } });
    const base: Prisma.AdOrderWhereInput = { givenByStaffId: staffId, ...dateWhere(q) };
    const [items, all] = await Promise.all([
        prisma.adOrder.findMany({
            where: { ...base, ...bonusWhere(q.bonus) },
            orderBy: [{ orderDate: "desc" }, { createdAt: "desc" }],
            take: REPORT_LIMIT,
            select: orderBonusSelect,
        }),
        prisma.adOrder.findMany({
            where: { ...base, ...bonusWhere(q.bonus) },
            select: { bonusAmount: true, bonusPaidAmount: true, bonusDueAmount: true },
        }),
    ]);
    if (!user && items.length === 0) throw ApiError.notFound("Staff not found");
    return {
        staff: { id: staffId, name: user?.name ?? items[0]?.givenByStaffName ?? "—" },
        summary: { orderCount: all.length, ...sumOf(all) },
        items,
        truncated: all.length > items.length,
    };
};

// বাকি একসাথে শোধ — পুরোনো অর্ডার আগে
const settleStaff = async (
    staffId: string,
    payload: { amount?: number | null; paidAt: string; note?: string | null },
    user?: IAuthUser,
) => {
    const dueOrders = await prisma.adOrder.findMany({
        where: { givenByStaffId: staffId, bonusDueAmount: { gt: 0 } },
        orderBy: [{ orderDate: "asc" }, { createdAt: "asc" }],
        select: { id: true, bonusDueAmount: true, givenByStaffName: true },
    });
    const totalDue = round(dueOrders.reduce((s, o) => s + (o.bonusDueAmount ?? 0), 0));
    if (totalDue <= 0) throw ApiError.badRequest("This staff member has no due commission");
    let left = round(payload.amount ?? totalDue);
    if (left > totalDue) throw ApiError.badRequest(`Amount cannot be more than the total due commission (${totalDue})`);

    const batch = randomUUID();
    let paidOrders = 0;
    for (const o of dueOrders) {
        if (left <= 0) break;
        const pay = round(Math.min(left, o.bonusDueAmount ?? 0));
        if (pay <= 0) continue;
        await prisma.staffBonusPayment.create({
            data: {
                orderId: o.id,
                staffId,
                staffName: o.givenByStaffName ?? "",
                amount: pay,
                paidAt: dhakaDay(payload.paidAt),
                note: payload.note || "একসাথে শোধ",
                settleBatch: batch,
                createdById: user?.id,
                createdByName: user?.name,
            },
        });
        await recalc(o.id);
        left = round(left - pay);
        paidOrders++;
    }
    return { paidOrders, paidAmount: round((payload.amount ?? totalDue) - left) };
};

// ---------------- অর্ডার বদলালে / মুছলে (adOrder service থেকে ডাকা হয়) ----------------

// Edit-এর আগে: staff বদলালে আর আগে টাকা দেওয়া থাকলে আটকায়
const assertOrderEditAllowed = async (orderId: string, newStaffId: string | null, newTotal: number) => {
    const order = await findOrder(orderId);
    const paid = order.bonusPaidAmount ?? 0;
    if (paid > 0 && order.givenByStaffId !== newStaffId) {
        throw ApiError.conflict(
            "Staff commission was already paid for this order — delete those payments before changing the staff",
        );
    }
    if (order.bonusType === "PERCENT" && paid > 0) {
        const next = calcBonusAmount("PERCENT", order.bonusValue ?? 0, newTotal);
        if (next < paid)
            throw ApiError.conflict(`New commission (${next}) would be less than what is already paid (${paid})`);
    }
};

// Edit-এর পরে: শতাংশ হলে নতুন মোট টাকায় আবার হিসাব, staff না থাকলে bonus মুছে যায়
const afterOrderEdit = async (orderId: string) => {
    const order = await findOrder(orderId);
    if (!order.givenByStaffId) {
        if (order.bonusType || order.bonusAmount) {
            await prisma.adOrder.update({
                where: { id: orderId },
                data: {
                    bonusType: null,
                    bonusValue: null,
                    bonusAmount: null,
                    bonusPaidAmount: null,
                    bonusDueAmount: null,
                },
            });
        }
        return;
    }
    if (order.bonusType) {
        await prisma.adOrder.update({
            where: { id: orderId },
            data: { bonusAmount: calcBonusAmount(order.bonusType, order.bonusValue ?? 0, order.totalAmount ?? 0) },
        });
        await recalc(orderId);
    }
};

const deleteOrderPayments = (orderId: string) => prisma.staffBonusPayment.deleteMany({ where: { orderId } });

export const staffBonusService = {
    getOrderBonus,
    setOrderBonus,
    addPayment,
    deletePayment,
    getSummary,
    getStaffBonus,
    settleStaff,
    assertOrderEditAllowed,
    afterOrderEdit,
    deleteOrderPayments,
};
