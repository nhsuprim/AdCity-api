import { prisma } from "../../config/db";
import { IAuthUser } from "../../interface/auth";
import {
    dhakaDay,
    dhakaNextDay,
    monthRange,
    prevMonth,
    roundMoney,
    thisMonth,
    todayYmd,
    toYmd,
} from "../../helpers/dhaka";
import { expenseService } from "../expense/expense.services";
import { notificationService } from "../notification/notification.services";

const DAY_MS = 24 * 60 * 60 * 1000;

const canOf = (user: IAuthUser) => (key: string) => user.type === "SUPER_ADMIN" || user.permissions.includes(key);

// dashboard-এর এক নজরে হিসাব — যার যে permission আছে শুধু সেই অংশ আসে (না থাকলে null)
const getSummary = async (user: IAuthUser) => {
    const can = canOf(user);
    const seeClassified = can("CLASSIFIED_ORDER_VIEW");
    const seeBusiness = can("AD_ORDER_VIEW");
    const today = todayYmd();
    const month = thisMonth();
    const { start, end } = monthRange(month);
    const prev = monthRange(prevMonth(month));
    const todayRange = { gte: dhakaDay(today), lt: dhakaNextDay(today) };
    const since30 = new Date(dhakaDay(today).getTime() - 29 * DAY_MS);
    const monthAgo = new Date(Date.now() - 30 * DAY_MS);

    const classified = seeClassified
        ? await (async () => {
              const live = { status: { not: "CANCELLED" as const } };
              const [todayCount, monthAgg, prevAgg, dueAgg, overdue, recent, last30] = await Promise.all([
                  prisma.classifiedOrder.count({ where: { createdAt: todayRange } }),
                  prisma.classifiedOrder.aggregate({
                      where: { ...live, createdAt: { gte: start, lt: end } },
                      _sum: { totalAmount: true },
                  }),
                  prisma.classifiedOrder.aggregate({
                      where: { ...live, createdAt: { gte: prev.start, lt: prev.end } },
                      _sum: { totalAmount: true },
                  }),
                  prisma.classifiedOrder.aggregate({
                      where: { ...live, paymentStatus: "UNPAID" },
                      _sum: { totalAmount: true },
                      _count: true,
                  }),
                  prisma.classifiedOrder.count({
                      where: { ...live, paymentStatus: "UNPAID", createdAt: { lt: monthAgo } },
                  }),
                  prisma.classifiedOrder.findMany({
                      orderBy: { createdAt: "desc" },
                      take: 6,
                      select: {
                          id: true,
                          orderNumber: true,
                          newspaperName: true,
                          name: true,
                          phone: true,
                          totalAmount: true,
                          status: true,
                          paymentStatus: true,
                          createdAt: true,
                      },
                  }),
                  prisma.classifiedOrder.findMany({
                      where: { createdAt: { gte: since30 } },
                      select: { createdAt: true },
                  }),
              ]);
              return {
                  today: todayCount,
                  monthSales: roundMoney(monthAgg._sum.totalAmount ?? 0),
                  prevMonthSales: roundMoney(prevAgg._sum.totalAmount ?? 0),
                  due: roundMoney(dueAgg._sum.totalAmount ?? 0),
                  dueCount: dueAgg._count,
                  overdueCount: overdue,
                  recent,
                  days: last30.map((o) => toYmd(o.createdAt)),
              };
          })()
        : null;

    const business = seeBusiness
        ? await (async () => {
              const live = { status: { not: "CANCELLED" as const } };
              const [todayCount, monthAgg, prevAgg, dueAgg, overdue, recent, last30] = await Promise.all([
                  prisma.adOrder.count({ where: { createdAt: todayRange } }),
                  prisma.adOrder.aggregate({
                      where: { ...live, orderDate: { gte: start, lt: end } },
                      _sum: { totalAmount: true },
                  }),
                  prisma.adOrder.aggregate({
                      where: { ...live, orderDate: { gte: prev.start, lt: prev.end } },
                      _sum: { totalAmount: true },
                  }),
                  prisma.adOrder.aggregate({
                      where: { ...live, dueAmount: { gt: 0 } },
                      _sum: { dueAmount: true },
                      _count: true,
                  }),
                  prisma.adOrder.count({ where: { ...live, dueAmount: { gt: 0 }, orderDate: { lt: monthAgo } } }),
                  prisma.adOrder.findMany({
                      orderBy: { createdAt: "desc" },
                      take: 6,
                      select: {
                          id: true,
                          matterNumber: true,
                          organization: true,
                          moduleName: true,
                          newspaperName: true,
                          name: true,
                          totalAmount: true,
                          status: true,
                          paymentStatus: true,
                          createdAt: true,
                      },
                  }),
                  prisma.adOrder.findMany({ where: { orderDate: { gte: since30 } }, select: { orderDate: true } }),
              ]);
              return {
                  today: todayCount,
                  monthSales: roundMoney(monthAgg._sum.totalAmount ?? 0),
                  prevMonthSales: roundMoney(prevAgg._sum.totalAmount ?? 0),
                  due: roundMoney(dueAgg._sum.dueAmount ?? 0),
                  dueCount: dueAgg._count,
                  overdueCount: overdue,
                  recent,
                  days: last30.map((o) => toYmd(o.orderDate)),
              };
          })()
        : null;

    // গত ৩০ দিন — দিন ধরে কয়টা অর্ডার
    const chart = Array.from({ length: 30 }, (_, i) => {
        const date = toYmd(new Date(since30.getTime() + i * DAY_MS + 12 * 60 * 60 * 1000));
        return {
            date,
            classified: classified?.days.filter((d) => d === date).length ?? 0,
            business: business?.days.filter((d) => d === date).length ?? 0,
        };
    });

    // সাম্প্রতিক অর্ডার — দুই ধরনের মিলিয়ে নতুন আগে
    const recent = [
        ...(classified?.recent.map((o) => ({
            kind: "CLASSIFIED" as const,
            id: o.id,
            number: o.orderNumber,
            detail: o.newspaperName,
            name: o.name || o.phone,
            amount: o.totalAmount,
            status: o.status,
            paymentStatus: o.paymentStatus,
            createdAt: o.createdAt,
        })) ?? []),
        ...(business?.recent.map((o) => ({
            kind: "BUSINESS" as const,
            id: o.id,
            number: o.matterNumber ?? "",
            detail: `${o.moduleName ?? "Business Order"} · ${o.newspaperName}`,
            name: o.organization || o.name || "",
            amount: o.totalAmount ?? 0,
            status: o.status,
            paymentStatus: o.paymentStatus,
            createdAt: o.createdAt,
        })) ?? []),
    ]
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .slice(0, 8);

    const [expense, bonusDue, tasks] = await Promise.all([
        can("EXPENSE_VIEW") ? expenseService.getSummary(month) : null,
        can("STAFF_BONUS_VIEW")
            ? prisma.adOrder.aggregate({ where: { bonusDueAmount: { gt: 0 } }, _sum: { bonusDueAmount: true } })
            : null,
        notificationService.getMyNotifications(user, { unread: "true", limit: "5" }),
    ]);

    const sum = (a?: number, b?: number) => roundMoney((a ?? 0) + (b ?? 0));
    return {
        today,
        orders:
            classified || business
                ? {
                      todayTotal: (classified?.today ?? 0) + (business?.today ?? 0),
                      todayClassified: classified?.today ?? null,
                      todayBusiness: business?.today ?? null,
                      monthSales: sum(classified?.monthSales, business?.monthSales),
                      prevMonthSales: sum(classified?.prevMonthSales, business?.prevMonthSales),
                      due: sum(classified?.due, business?.due),
                      dueCount: (classified?.dueCount ?? 0) + (business?.dueCount ?? 0),
                      overdueCount: (classified?.overdueCount ?? 0) + (business?.overdueCount ?? 0),
                  }
                : null,
        expense: expense
            ? { total: expense.grandTotal, expenses: expense.expenses.total, salaryPaid: expense.salary.paid }
            : null,
        staffBonusDue: bonusDue ? roundMoney(bonusDue._sum.bonusDueAmount ?? 0) : null,
        chart: classified || business ? chart : null,
        recent: classified || business ? recent : null,
        tasks: tasks.items,
        unreadCount: tasks.unreadCount,
    };
};

export const dashboardService = { getSummary };
