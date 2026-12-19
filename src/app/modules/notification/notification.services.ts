import { NotificationType, Prisma } from "@prisma/client";
import { prisma } from "../../config/db";
import { ApiError } from "../../helpers/ApiError";
import { IAuthUser } from "../../interface/auth";

// কোন ধরনের notification কোন permission থাকলে দেখা যায়
const PERMISSION_OF: Record<NotificationType, string> = {
    BUSINESS_ORDER_NEW: "AD_ORDER_VIEW",
    BUSINESS_ORDER_DUE: "AD_ORDER_VIEW",
    CLASSIFIED_ORDER_NEW: "CLASSIFIED_ORDER_VIEW",
    CLASSIFIED_ORDER_DUE: "CLASSIFIED_ORDER_VIEW",
    DISPLAY_REQUEST_NEW: "DISPLAY_ORDER_VIEW",
};

const KEEP_DAYS = 90; // এর বেশি পুরোনো notification মুছে যায়
const DAY_MS = 24 * 60 * 60 * 1000;

// "10500" → "১০,৫০০"
const bnDigits = (v: string | number) => String(v).replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)]);
const money = (n: number) => Math.round(n).toLocaleString("en-US");
const bnMoney = (n: number) => bnDigits(money(n));

type NotifyInput = {
    type: NotificationType;
    title: string;
    titleEn: string;
    link: string;
    refId?: string;
    dueMonths?: number;
    readByIds?: string[]; // যে নিজে অর্ডার দিয়েছে তার জন্য আগেই "পড়া"
};

// notification তৈরি — ব্যর্থ হলেও অর্ডার আটকায় না
const notify = async (input: NotifyInput) => {
    try {
        await prisma.notification.create({
            data: {
                type: input.type,
                title: input.title,
                titleEn: input.titleEn,
                link: input.link,
                permission: PERMISSION_OF[input.type],
                refId: input.refId,
                dueMonths: input.dueMonths,
                readByIds: input.readByIds ?? [],
            },
        });
    } catch (error) {
        console.error("🔔 Notification failed:", (error as Error).message);
    }
};

// ---------------- নতুন অর্ডার ----------------

const businessOrderCreated = (
    order: {
        id: string;
        matterNumber: string | null;
        moduleName: string | null;
        organization: string | null;
        name: string | null;
    },
    createdById?: string,
) => {
    // matter no. না থাকলে প্রতিষ্ঠানের নাম দিয়েই চেনা যায়
    const who = order.organization || order.name || "";
    const label = order.matterNumber ? `${order.matterNumber} — ${who}` : who;
    return notify({
        type: "BUSINESS_ORDER_NEW",
        title: `${order.moduleName ?? "Business Order"}-এ নতুন অর্ডার ${label}`,
        titleEn: `New order ${label} in ${order.moduleName ?? "Business Order"}`,
        link: `/admin/business-orders/${order.id}`,
        refId: order.id,
        readByIds: createdById ? [createdById] : [],
    });
};

const displayRequestCreated = (r: {
    id: string;
    requestNumber: string;
    organization: string | null;
    name: string | null;
    newspaperName: string | null;
}) => {
    const who = r.name || r.organization || "";
    const paper = r.newspaperName ? ` (${r.newspaperName})` : "";
    return notify({
        type: "DISPLAY_REQUEST_NEW",
        title: `নতুন ডিসপ্লে অর্ডার ${r.requestNumber} — ${who}${paper}`,
        titleEn: `New display order ${r.requestNumber} — ${who}${paper}`,
        link: `/admin/display-orders?open=${r.id}`,
        refId: r.id,
    });
};

const classifiedOrderCreated = (
    order: { id: string; orderNumber: string; newspaperName: string; source: string },
    createdById?: string,
) =>
    notify({
        type: "CLASSIFIED_ORDER_NEW",
        title:
            order.source === "ADMIN"
                ? `নতুন classified order ${order.orderNumber} (${order.newspaperName}) — admin থেকে`
                : `Website-এ নতুন classified order ${order.orderNumber} (${order.newspaperName})`,
        titleEn:
            order.source === "ADMIN"
                ? `New classified order ${order.orderNumber} (${order.newspaperName}) — by admin`
                : `New classified order ${order.orderNumber} (${order.newspaperName}) from the website`,
        link: `/admin/classified-orders/${order.id}`,
        refId: order.id,
        readByIds: createdById ? [createdById] : [],
    });

// ---------------- বাকি টাকা — ১, ২, ৩… মাস ----------------

// ঢাকার তারিখ ধরে কত পূর্ণ মাস পার হয়েছে (২৮/১০ → ২৮/১১ = ১ মাস)
const dhakaParts = (d: Date) => {
    const [y, m, day] = d.toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" }).split("-").map(Number);
    return { y, m, day };
};
export const fullMonthsSince = (from: Date, now = new Date()) => {
    const a = dhakaParts(from);
    const b = dhakaParts(now);
    let months = (b.y - a.y) * 12 + (b.m - a.m);
    if (b.day < a.day) months -= 1;
    return Math.max(0, months);
};

const monthsAgo = (n: number) => {
    const d = new Date();
    d.setMonth(d.getMonth() - n);
    return d;
};

// প্রতি ঘণ্টায় চলে — নতুন করে মাস পূর্ণ হলে একবার notification দেয়, বাকি শোধ না হওয়া পর্যন্ত প্রতি মাসে
const checkDueOrders = async () => {
    let created = 0;
    const cutoff = monthsAgo(1);

    const business = await prisma.adOrder.findMany({
        where: {
            paymentStatus: { in: ["PARTIAL", "DUE"] },
            dueAmount: { gt: 0 },
            status: { not: "CANCELLED" },
            orderDate: { lte: cutoff },
        },
        select: {
            id: true,
            matterNumber: true,
            organization: true,
            name: true,
            moduleName: true,
            dueAmount: true,
            orderDate: true,
            dueAlertMonths: true,
        },
    });
    for (const o of business) {
        const months = fullMonthsSince(o.orderDate);
        if (months < 1 || months <= (o.dueAlertMonths ?? 0)) continue;
        const where = o.moduleName ? ` (${o.moduleName})` : "";
        const label = o.matterNumber || o.organization || o.name || "Business Order";
        await notify({
            type: "BUSINESS_ORDER_DUE",
            title: `${label}${where}-এ ${bnMoney(o.dueAmount)} ৳ ${bnDigits(months)} মাস ধরে বাকি`,
            titleEn: `${label}${where}: ${money(o.dueAmount)} ৳ due for ${months} month${months > 1 ? "s" : ""}`,
            link: `/admin/business-orders/${o.id}`,
            refId: o.id,
            dueMonths: months,
        });
        await prisma.adOrder.update({ where: { id: o.id }, data: { dueAlertMonths: months } });
        created++;
    }

    const classified = await prisma.classifiedOrder.findMany({
        where: { paymentStatus: "UNPAID", status: { not: "CANCELLED" }, createdAt: { lte: cutoff } },
        select: { id: true, orderNumber: true, totalAmount: true, createdAt: true, dueAlertMonths: true },
    });
    for (const o of classified) {
        const months = fullMonthsSince(o.createdAt);
        if (months < 1 || months <= (o.dueAlertMonths ?? 0)) continue;
        await notify({
            type: "CLASSIFIED_ORDER_DUE",
            title: `Classified order ${o.orderNumber}-এ ${bnMoney(o.totalAmount)} ৳ ${bnDigits(months)} মাস ধরে বাকি`,
            titleEn: `Classified order ${o.orderNumber}: ${money(o.totalAmount)} ৳ unpaid for ${months} month${months > 1 ? "s" : ""}`,
            link: `/admin/classified-orders/${o.id}`,
            refId: o.id,
            dueMonths: months,
        });
        await prisma.classifiedOrder.update({ where: { id: o.id }, data: { dueAlertMonths: months } });
        created++;
    }

    // পুরোনো notification পরিষ্কার
    await prisma.notification.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - KEEP_DAYS * DAY_MS) } } });
    return created;
};

// ---------------- দেখা / পড়া ----------------

// user কোন notification দেখতে পারে
const visibleWhere = (user: IAuthUser): Prisma.NotificationWhereInput => {
    if (user.type === "SUPER_ADMIN") return {};
    const allowed = [...new Set(Object.values(PERMISSION_OF))].filter((p) => user.permissions.includes(p));
    return { permission: { in: allowed } };
};

const unreadWhere = (user: IAuthUser): Prisma.NotificationWhereInput => ({
    ...visibleWhere(user),
    NOT: { readByIds: { has: user.id } },
});

const PAGE = 15;

const getMyNotifications = async (user: IAuthUser, query: { unread?: string; before?: string; limit?: string }) => {
    const limit = Math.min(50, Math.max(1, Number(query.limit) || PAGE));
    const where: Prisma.NotificationWhereInput = {
        ...(query.unread === "true" ? unreadWhere(user) : visibleWhere(user)),
        ...(query.before && !Number.isNaN(Date.parse(query.before))
            ? { createdAt: { lt: new Date(query.before) } }
            : {}),
    };
    const [items, unreadCount] = await Promise.all([
        prisma.notification.findMany({ where, orderBy: { createdAt: "desc" }, take: limit + 1 }),
        prisma.notification.count({ where: unreadWhere(user) }),
    ]);
    const hasMore = items.length > limit;
    return {
        unreadCount,
        hasMore,
        items: items.slice(0, limit).map(({ readByIds, permission: _p, ...n }) => ({
            ...n,
            isRead: readByIds.includes(user.id),
        })),
    };
};

const getUnreadCount = async (user: IAuthUser) => ({
    unreadCount: await prisma.notification.count({ where: unreadWhere(user) }),
});

const markRead = async (user: IAuthUser, id: string) => {
    const found = await prisma.notification.findFirst({ where: { id, ...visibleWhere(user) } });
    if (!found) throw ApiError.notFound("Notification not found");
    if (!found.readByIds.includes(user.id)) {
        await prisma.notification.update({ where: { id }, data: { readByIds: { push: user.id } } });
    }
    return getUnreadCount(user);
};

const markAllRead = async (user: IAuthUser) => {
    await prisma.notification.updateMany({ where: unreadWhere(user), data: { readByIds: { push: user.id } } });
    return { unreadCount: 0 };
};

export const notificationService = {
    displayRequestCreated,
    businessOrderCreated,
    classifiedOrderCreated,
    checkDueOrders,
    getMyNotifications,
    getUnreadCount,
    markRead,
    markAllRead,
};
