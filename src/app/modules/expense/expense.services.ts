import { ExpenseFrequency, Prisma } from "@prisma/client";
import { prisma } from "../../config/db";
import { ApiError } from "../../helpers/ApiError";
import { IAuthUser } from "../../interface/auth";
import { salaryService } from "../salary/salary.services";
import {
    dhakaDay,
    dhakaNextDay,
    monthRange,
    prevMonth,
    roundMoney,
    thisMonth,
    todayYmd,
    toYmd,
    YM,
    YMD,
} from "../../helpers/dhaka";

// ---------------- খরচের ধরন ----------------

type CategoryInput = {
    name: string;
    icon?: string | null;
    defaultAmount?: number | null;
    frequency?: ExpenseFrequency;
    sortOrder?: number;
    isActive?: boolean;
};

const assertSortOrderFree = async (sortOrder: number, exceptId?: string) => {
    const taken = await prisma.expenseCategory.findFirst({
        where: { sortOrder, ...(exceptId ? { id: { not: exceptId } } : {}) },
        select: { name: true },
    });
    if (taken) throw ApiError.conflict(`Order ${sortOrder} is already used by "${taken.name}"`);
};

const nextSortOrder = async () => {
    const last = await prisma.expenseCategory.findFirst({
        orderBy: { sortOrder: "desc" },
        select: { sortOrder: true },
    });
    return (last?.sortOrder ?? 0) + 1;
};

const rethrowDuplicateName = (error: unknown): never => {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw ApiError.conflict("A category with this name already exists");
    }
    throw error;
};

// ?all=true → লুকানো সহ, কতটা খরচ লেখা আছে সহ (পরিচালনা পাতা)
const getCategories = async (includeHidden: boolean) => {
    const categories = await prisma.expenseCategory.findMany({
        where: includeHidden ? {} : { isActive: true },
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
        include: includeHidden ? { _count: { select: { expenses: true } } } : undefined,
    });
    return categories.map((c) => {
        const { _count, ...rest } = c as typeof c & { _count?: { expenses: number } };
        return _count ? { ...rest, expenseCount: _count.expenses } : rest;
    });
};

const findCategory = async (id: string) => {
    const found = await prisma.expenseCategory.findUnique({ where: { id } });
    if (!found) throw ApiError.notFound("Category not found");
    return found;
};

const createCategory = async (payload: CategoryInput) => {
    const sortOrder = payload.sortOrder ?? (await nextSortOrder());
    await assertSortOrderFree(sortOrder);
    try {
        return await prisma.expenseCategory.create({
            data: {
                name: payload.name,
                icon: payload.icon || null,
                defaultAmount: payload.defaultAmount ?? null,
                frequency: payload.frequency ?? "OTHER",
                sortOrder,
                isActive: payload.isActive ?? true,
            },
        });
    } catch (error) {
        return rethrowDuplicateName(error);
    }
};

const updateCategory = async (id: string, payload: Partial<CategoryInput>) => {
    const before = await findCategory(id);
    if (payload.sortOrder !== undefined && payload.sortOrder !== before.sortOrder) {
        await assertSortOrderFree(payload.sortOrder, id);
    }
    try {
        const updated = await prisma.expenseCategory.update({
            where: { id },
            data: { ...payload, icon: payload.icon === undefined ? undefined : payload.icon || null },
        });
        if (payload.name && payload.name !== before.name) {
            await prisma.expense.updateMany({ where: { categoryId: id }, data: { categoryName: payload.name } });
        }
        return updated;
    } catch (error) {
        return rethrowDuplicateName(error);
    }
};

// খরচ লেখা থাকলে মোছা যায় না — শুধু লুকানো
const deleteCategory = async (id: string) => {
    await findCategory(id);
    const used = await prisma.expense.count({ where: { categoryId: id } });
    if (used > 0) throw ApiError.conflict(`This category has ${used} expense(s). Hide it instead of deleting.`);
    return prisma.expenseCategory.delete({ where: { id } });
};

// ---------------- খরচ ----------------

type ExpenseInput = {
    date: string;
    categoryId: string;
    amount: number;
    note?: string | null;
    saveAsDefault?: boolean;
};

export type ExpenseQuery = {
    month?: string;
    from?: string;
    to?: string;
    categoryId?: string;
    search?: string;
    page?: string;
    limit?: string;
};

// "প্রতি মাসে" ধরনের খরচ মাসে একবারই
const assertMonthlyFree = async (categoryId: string, categoryName: string, date: string, exceptId?: string) => {
    const { start, end } = monthRange(date.slice(0, 7));
    const existing = await prisma.expense.findFirst({
        where: { categoryId, date: { gte: start, lt: end }, ...(exceptId ? { id: { not: exceptId } } : {}) },
        select: { date: true, amount: true },
    });
    if (existing) {
        const [y, m, d] = toYmd(existing.date).split("-");
        throw ApiError.conflict(
            `${categoryName} for this month is already entered on ${d}/${m}/${y} (${existing.amount} Tk). A monthly expense can be entered only once a month — edit that one instead.`,
        );
    }
};

const toData = async (payload: ExpenseInput, exceptId?: string) => {
    const category = await findCategory(payload.categoryId);
    if (category.frequency === "MONTHLY") await assertMonthlyFree(category.id, category.name, payload.date, exceptId);
    return {
        date: dhakaDay(payload.date),
        categoryId: category.id,
        categoryName: category.name,
        amount: roundMoney(payload.amount),
        note: payload.note?.trim() || null,
    };
};

// টিক দেওয়া থাকলে টাকাটা ধরনের default হয় — পরের বার নিজে বসে
const rememberDefault = async (payload: ExpenseInput) => {
    if (payload.saveAsDefault) {
        await prisma.expenseCategory.update({
            where: { id: payload.categoryId },
            data: { defaultAmount: roundMoney(payload.amount) },
        });
    }
};

const createExpense = async (payload: ExpenseInput, user?: IAuthUser) => {
    const created = await prisma.expense.create({
        data: { ...(await toData(payload)), createdById: user?.id, createdByName: user?.name },
    });
    await rememberDefault(payload);
    return created;
};

const findExpense = async (id: string) => {
    const found = await prisma.expense.findUnique({ where: { id } });
    if (!found) throw ApiError.notFound("Expense not found");
    return found;
};

const updateExpense = async (id: string, payload: ExpenseInput, user?: IAuthUser) => {
    await findExpense(id);
    const updated = await prisma.expense.update({
        where: { id },
        data: { ...(await toData(payload, id)), updatedByName: user?.name ?? null },
    });
    await rememberDefault(payload);
    return updated;
};

const deleteExpense = async (id: string) => {
    await findExpense(id);
    return prisma.expense.delete({ where: { id } });
};

// মাস দিলে সেই মাস; থেকে/পর্যন্ত দিলে সেটা (দুটোই দিলে দুটোর মিল)
const buildWhere = (q: ExpenseQuery): Prisma.ExpenseWhereInput => {
    const and: Prisma.ExpenseWhereInput[] = [];
    if (q.month && YM.test(q.month)) {
        const { start, end } = monthRange(q.month);
        and.push({ date: { gte: start, lt: end } });
    }
    if (q.from && YMD.test(q.from)) and.push({ date: { gte: dhakaDay(q.from) } });
    if (q.to && YMD.test(q.to)) and.push({ date: { lt: dhakaNextDay(q.to) } });
    if (q.categoryId && /^[a-f\d]{24}$/i.test(q.categoryId)) and.push({ categoryId: q.categoryId });
    if (q.search?.trim()) {
        const s = q.search.trim();
        and.push({
            OR: [
                { note: { contains: s, mode: "insensitive" } },
                { categoryName: { contains: s, mode: "insensitive" } },
            ],
        });
    }
    return and.length ? { AND: and } : {};
};

const orderBy: Prisma.ExpenseOrderByWithRelationInput[] = [{ date: "desc" }, { createdAt: "desc" }];

const getExpenses = async (q: ExpenseQuery) => {
    const page = Math.max(1, Number(q.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(q.limit) || 20));
    const where = buildWhere(q);
    const [items, agg] = await Promise.all([
        prisma.expense.findMany({ where, orderBy, skip: (page - 1) * limit, take: limit }),
        prisma.expense.aggregate({ where, _sum: { amount: true }, _count: true }),
    ]);
    const total = agg._count;
    return {
        items,
        totalAmount: roundMoney(agg._sum.amount ?? 0),
        meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
};

const REPORT_LIMIT = 5000;
const getReport = async (q: ExpenseQuery) => {
    const where = buildWhere(q);
    const [items, agg] = await Promise.all([
        prisma.expense.findMany({ where, orderBy, take: REPORT_LIMIT }),
        prisma.expense.aggregate({ where, _sum: { amount: true }, _count: true }),
    ]);
    return {
        items,
        summary: { count: agg._count, totalAmount: roundMoney(agg._sum.amount ?? 0) },
        truncated: agg._count > items.length,
    };
};

// ---------------- মাসের হিসাব ----------------

const monthExpenseTotal = async (ym: string) => {
    const { start, end } = monthRange(ym);
    const agg = await prisma.expense.aggregate({
        where: { date: { gte: start, lt: end } },
        _sum: { amount: true },
        _count: true,
    });
    return { total: roundMoney(agg._sum.amount ?? 0), count: agg._count };
};

// বেতনের খাতার সাথে একই হিসাব — যাদের এ মাসে এখনো কিছু দেওয়া হয়নি তারাও "দেওয়া বাকি"-তে ধরা
const monthSalary = async (ym: string) => {
    const { summary } = await salaryService.getSheet(ym);
    return {
        payable: summary.payableAmount,
        paid: summary.paidAmount,
        due: summary.dueAmount,
        records: summary.employees,
    };
};

// আগের মাসের তুলনার জন্য শুধু যা দেওয়া হয়েছে
const monthSalaryPaid = async (ym: string) => {
    const agg = await prisma.salaryRecord.aggregate({ where: { month: ym }, _sum: { paidAmount: true } });
    return roundMoney(agg._sum.paidAmount ?? 0);
};

// আজ, চলতি মাস, বেতন, আগের মাসের সাথে তুলনা, ধরন আর দিন অনুযায়ী
const getSummary = async (month?: string) => {
    const ym = month && YM.test(month) ? month : thisMonth();
    const today = todayYmd();
    const { start, end } = monthRange(ym);
    const prev = prevMonth(ym);

    const [todayAgg, current, previous, salary, prevSalary, byCategory, byDay, monthlyCats] = await Promise.all([
        prisma.expense.aggregate({
            where: { date: { gte: dhakaDay(today), lt: dhakaNextDay(today) } },
            _sum: { amount: true },
            _count: true,
        }),
        monthExpenseTotal(ym),
        monthExpenseTotal(prev),
        monthSalary(ym),
        monthSalaryPaid(prev),
        prisma.expense.groupBy({
            by: ["categoryId", "categoryName"],
            where: { date: { gte: start, lt: end } },
            _sum: { amount: true },
            _count: true,
        }),
        prisma.expense.groupBy({
            by: ["date"],
            where: { date: { gte: start, lt: end } },
            _sum: { amount: true },
        }),
        prisma.expenseCategory.findMany({
            where: { isActive: true, frequency: "MONTHLY" },
            orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
            select: { id: true, name: true, icon: true, defaultAmount: true },
        }),
    ]);

    // প্রতি মাসের খরচ — এ মাসে কোনটা লেখা হয়েছে, কোনটা বাকি
    const monthlyEntries = monthlyCats.length
        ? await prisma.expense.findMany({
              where: { categoryId: { in: monthlyCats.map((c) => c.id) }, date: { gte: start, lt: end } },
              orderBy: { date: "asc" },
              select: { id: true, categoryId: true, date: true, amount: true, note: true },
          })
        : [];
    const monthly = monthlyCats.map((c) => {
        const e = monthlyEntries.find((x) => x.categoryId === c.id);
        return {
            ...c,
            expense: e ? { id: e.id, date: toYmd(e.date), amount: e.amount, note: e.note } : null,
        };
    });

    // সব মিলিয়ে = খরচ + বেতন (দেওয়া)
    const grandTotal = roundMoney(current.total + salary.paid);
    const prevGrandTotal = roundMoney(previous.total + prevSalary);

    return {
        month: ym,
        today: { date: today, total: roundMoney(todayAgg._sum.amount ?? 0), count: todayAgg._count },
        expenses: current,
        salary,
        grandTotal,
        previous: { month: prev, grandTotal: prevGrandTotal },
        byCategory: byCategory
            .map((c) => ({
                categoryId: c.categoryId,
                name: c.categoryName,
                total: roundMoney(c._sum.amount ?? 0),
                count: c._count,
            }))
            .sort((a, b) => b.total - a.total),
        monthly,
        byDay: byDay
            .map((d) => ({ date: toYmd(d.date), total: roundMoney(d._sum.amount ?? 0) }))
            .sort((a, b) => a.date.localeCompare(b.date)),
    };
};

export const expenseService = {
    getCategories,
    createCategory,
    updateCategory,
    deleteCategory,
    createExpense,
    updateExpense,
    deleteExpense,
    getExpenses,
    getReport,
    getSummary,
};
