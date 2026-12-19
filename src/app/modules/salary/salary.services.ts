import { AdPaymentStatus } from "@prisma/client";
import { prisma } from "../../config/db";
import { ApiError } from "../../helpers/ApiError";
import { IAuthUser } from "../../interface/auth";
import { dhakaDay, roundMoney, thisMonth, YM } from "../../helpers/dhaka";

const assertMonth = (month: string) => {
    if (!YM.test(month)) throw ApiError.badRequest("Month must be YYYY-MM");
};

const statusOf = (payable: number, paid: number): AdPaymentStatus =>
    payable - paid <= 0 ? "PAID" : paid > 0 ? "PARTIAL" : "DUE";

// ---------------- advance-এর বাকি ----------------

// কর্মচারী ধরে: মোট advance − এ পর্যন্ত বেতন থেকে কাটা
const advanceBalances = async (employeeIds?: string[]) => {
    const where = employeeIds ? { employeeId: { in: employeeIds } } : {};
    const [given, cut] = await Promise.all([
        prisma.salaryAdvance.groupBy({ by: ["employeeId"], where, _sum: { amount: true } }),
        prisma.salaryRecord.groupBy({ by: ["employeeId"], where, _sum: { advanceDeducted: true } }),
    ]);
    const map = new Map<string, number>();
    for (const g of given) map.set(g.employeeId, g._sum.amount ?? 0);
    for (const c of cut) map.set(c.employeeId, (map.get(c.employeeId) ?? 0) - (c._sum.advanceDeducted ?? 0));
    return map;
};

const balanceOf = async (employeeId: string) => roundMoney((await advanceBalances([employeeId])).get(employeeId) ?? 0);

// ---------------- কর্মচারী ----------------

type EmployeeInput = {
    name: string;
    phone?: string | null;
    designation?: string | null;
    userId?: string | null;
    basicSalary: number;
    isActive?: boolean;
};

const findEmployee = async (id: string) => {
    const found = await prisma.employee.findUnique({ where: { id } });
    if (!found) throw ApiError.notFound("Employee not found");
    return found;
};

// Staff account একজন কর্মচারীর সাথেই জোড়া যায়
const assertUserFree = async (userId: string | null | undefined, exceptId?: string) => {
    if (!userId) return;
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
    if (!user) throw ApiError.badRequest("Selected staff not found");
    const taken = await prisma.employee.findFirst({
        where: { userId, ...(exceptId ? { id: { not: exceptId } } : {}) },
        select: { name: true },
    });
    if (taken) throw ApiError.conflict(`This staff is already added as "${taken.name}"`);
};

const getEmployees = async () => {
    const employees = await prisma.employee.findMany({ orderBy: [{ isActive: "desc" }, { name: "asc" }] });
    const balances = await advanceBalances();
    return employees.map((e) => ({ ...e, advanceBalance: roundMoney(balances.get(e.id) ?? 0) }));
};

// কর্মচারী হিসেবে যোগ করার মতো Staff
const getStaffOptions = async () => {
    const [users, linked] = await Promise.all([
        prisma.user.findMany({
            where: { status: "ACTIVE" },
            orderBy: { name: "asc" },
            select: { id: true, name: true, phone: true },
        }),
        prisma.employee.findMany({ where: { userId: { not: null } }, select: { userId: true } }),
    ]);
    const used = new Set(linked.map((l) => l.userId));
    return users.map((u) => ({ ...u, alreadyAdded: used.has(u.id) }));
};

const createEmployee = async (payload: EmployeeInput) => {
    await assertUserFree(payload.userId);
    return prisma.employee.create({
        data: {
            name: payload.name,
            phone: payload.phone || null,
            designation: payload.designation || null,
            userId: payload.userId || null,
            basicSalary: roundMoney(payload.basicSalary),
            isActive: payload.isActive ?? true,
        },
    });
};

const updateEmployee = async (id: string, payload: Partial<EmployeeInput>) => {
    await findEmployee(id);
    if (payload.userId !== undefined) await assertUserFree(payload.userId, id);
    const updated = await prisma.employee.update({
        where: { id },
        data: {
            ...payload,
            phone: payload.phone === undefined ? undefined : payload.phone || null,
            designation: payload.designation === undefined ? undefined : payload.designation || null,
            userId: payload.userId === undefined ? undefined : payload.userId || null,
            basicSalary: payload.basicSalary === undefined ? undefined : roundMoney(payload.basicSalary),
        },
    });
    if (payload.name) {
        await prisma.salaryRecord.updateMany({ where: { employeeId: id }, data: { employeeName: payload.name } });
    }
    return updated;
};

// বেতন বা advance-এর হিসাব থাকলে মোছা যায় না — বন্ধ (inactive) করা যায়
const deleteEmployee = async (id: string) => {
    await findEmployee(id);
    const [records, advances] = await Promise.all([
        prisma.salaryRecord.count({ where: { employeeId: id } }),
        prisma.salaryAdvance.count({ where: { employeeId: id } }),
    ]);
    if (records || advances) {
        throw ApiError.conflict("This employee has salary or advance history. Mark them inactive instead.");
    }
    return prisma.employee.delete({ where: { id } });
};

// ---------------- মাসের খাতা ----------------

const getSheet = async (month: string = thisMonth()) => {
    assertMonth(month);
    const records = await prisma.salaryRecord.findMany({ where: { month } });
    const recordOf = new Map(records.map((r) => [r.employeeId, r]));
    // চালু কর্মচারী + এ মাসে যাদের হিসাব আছে (বন্ধ হলেও)
    const employees = await prisma.employee.findMany({
        where: { OR: [{ isActive: true }, { id: { in: [...recordOf.keys()] } }] },
        orderBy: { name: "asc" },
    });
    const balances = await advanceBalances(employees.map((e) => e.id));

    const rows = employees.map((e) => {
        const r = recordOf.get(e.id);
        const base = r?.baseSalary ?? e.basicSalary;
        const payable = r?.payableAmount ?? base;
        const paid = r?.paidAmount ?? 0;
        const deducted = r?.advanceDeducted ?? 0;
        return {
            employee: {
                id: e.id,
                name: e.name,
                designation: e.designation,
                phone: e.phone,
                userId: e.userId,
                isActive: e.isActive,
            },
            recordId: r?.id ?? null,
            baseSalary: base,
            extraAmount: r?.extraAmount ?? 0,
            deductionAmount: r?.deductionAmount ?? 0,
            advanceDeducted: deducted,
            // এ মাসে কাটার আগে কত advance বাকি ছিল
            advanceAvailable: roundMoney((balances.get(e.id) ?? 0) + deducted),
            advanceBalance: roundMoney(balances.get(e.id) ?? 0),
            payableAmount: payable,
            paidAmount: paid,
            dueAmount: roundMoney(Math.max(0, payable - paid)),
            paymentStatus: r?.paymentStatus ?? (payable <= 0 ? "PAID" : "DUE"),
            note: r?.note ?? null,
        };
    });

    const sum = (pick: (r: (typeof rows)[number]) => number) => roundMoney(rows.reduce((s, r) => s + pick(r), 0));
    return {
        month,
        rows,
        summary: {
            employees: rows.length,
            baseSalary: sum((r) => r.baseSalary),
            advanceDeducted: sum((r) => r.advanceDeducted),
            payableAmount: sum((r) => r.payableAmount),
            paidAmount: sum((r) => r.paidAmount),
            dueAmount: sum((r) => r.dueAmount),
            advanceBalance: sum((r) => r.advanceBalance),
        },
    };
};

type RecordInput = {
    baseSalary: number;
    extraAmount?: number;
    deductionAmount?: number;
    advanceDeducted?: number;
    note?: string | null;
};

// মাসের হিসাব বসায় — advance কাটা বাকির বেশি হবে না, "পাবে" দেওয়া টাকার কম হবে না
const saveRecord = async (employeeId: string, month: string, payload: RecordInput) => {
    assertMonth(month);
    const employee = await findEmployee(employeeId);
    const existing = await prisma.salaryRecord.findUnique({ where: { employeeId_month: { employeeId, month } } });

    const base = roundMoney(payload.baseSalary);
    const extra = roundMoney(payload.extraAmount ?? 0);
    const deduction = roundMoney(payload.deductionAmount ?? 0);
    const advanceCut = roundMoney(payload.advanceDeducted ?? 0);
    const available = roundMoney((await balanceOf(employeeId)) + (existing?.advanceDeducted ?? 0));
    if (advanceCut > available) {
        throw ApiError.badRequest(`Advance deduction cannot be more than the advance due (${available})`);
    }
    const payable = roundMoney(base + extra - deduction - advanceCut);
    if (payable < 0) throw ApiError.badRequest("Deductions cannot be more than the salary");
    const paid = existing?.paidAmount ?? 0;
    if (payable < paid)
        throw ApiError.conflict(`Payable (${payable}) cannot be less than what is already paid (${paid})`);

    const data = {
        employeeName: employee.name,
        baseSalary: base,
        extraAmount: extra,
        deductionAmount: deduction,
        advanceDeducted: advanceCut,
        payableAmount: payable,
        dueAmount: roundMoney(payable - paid),
        paymentStatus: statusOf(payable, paid),
        note: payload.note?.trim() || null,
    };
    return prisma.salaryRecord.upsert({
        where: { employeeId_month: { employeeId, month } },
        create: { employeeId, month, paidAmount: 0, ...data },
        update: data,
    });
};

const recalcRecord = async (recordId: string) => {
    const record = await prisma.salaryRecord.findUnique({ where: { id: recordId } });
    if (!record) return null;
    const agg = await prisma.salaryPayment.aggregate({ where: { recordId }, _sum: { amount: true } });
    const paid = roundMoney(agg._sum.amount ?? 0);
    return prisma.salaryRecord.update({
        where: { id: recordId },
        data: {
            paidAmount: paid,
            dueAmount: roundMoney(Math.max(0, record.payableAmount - paid)),
            paymentStatus: statusOf(record.payableAmount, paid),
        },
    });
};

// "বেতন দিন" — হিসাব বসিয়ে টাকা দেওয়া লেখে
const pay = async (
    employeeId: string,
    month: string,
    payload: RecordInput & { amount: number; date: string; paymentNote?: string | null },
    user?: IAuthUser,
) => {
    const record = await saveRecord(employeeId, month, payload);
    const amount = roundMoney(payload.amount);
    if (amount > record.dueAmount) {
        throw ApiError.badRequest(`Amount cannot be more than the salary due (${record.dueAmount})`);
    }
    await prisma.salaryPayment.create({
        data: {
            recordId: record.id,
            employeeId,
            month,
            amount,
            date: dhakaDay(payload.date),
            note: payload.paymentNote?.trim() || null,
            createdByName: user?.name,
        },
    });
    return recalcRecord(record.id);
};

const deletePayment = async (paymentId: string) => {
    const payment = await prisma.salaryPayment.findUnique({ where: { id: paymentId } });
    if (!payment) throw ApiError.notFound("Payment not found");
    await prisma.salaryPayment.delete({ where: { id: paymentId } });
    return recalcRecord(payment.recordId);
};

// ---------------- advance ----------------

const addAdvance = async (
    employeeId: string,
    payload: { amount: number; date: string; note?: string | null },
    user?: IAuthUser,
) => {
    await findEmployee(employeeId);
    await prisma.salaryAdvance.create({
        data: {
            employeeId,
            amount: roundMoney(payload.amount),
            date: dhakaDay(payload.date),
            note: payload.note?.trim() || null,
            createdByName: user?.name,
        },
    });
    return getEmployeeDetail(employeeId);
};

// মুছলে বাকি advance ঋণাত্মক হলে (মানে আগেই বেতন থেকে কাটা হয়ে গেছে) আটকায়
const deleteAdvance = async (advanceId: string) => {
    const advance = await prisma.salaryAdvance.findUnique({ where: { id: advanceId } });
    if (!advance) throw ApiError.notFound("Advance not found");
    const balance = await balanceOf(advance.employeeId);
    if (balance - advance.amount < -0.001) {
        throw ApiError.conflict("This advance was already deducted from salary — change that month's deduction first");
    }
    await prisma.salaryAdvance.delete({ where: { id: advanceId } });
    return getEmployeeDetail(advance.employeeId);
};

// কর্মচারীর পাতা: advance-এর ইতিহাস, মাস ধরে বেতন আর দেওয়া
const getEmployeeDetail = async (employeeId: string) => {
    const employee = await findEmployee(employeeId);
    const [advances, records, payments, balance] = await Promise.all([
        prisma.salaryAdvance.findMany({ where: { employeeId }, orderBy: [{ date: "desc" }, { createdAt: "desc" }] }),
        prisma.salaryRecord.findMany({ where: { employeeId }, orderBy: { month: "desc" }, take: 24 }),
        prisma.salaryPayment.findMany({
            where: { employeeId },
            orderBy: [{ date: "desc" }, { createdAt: "desc" }],
            take: 100,
        }),
        balanceOf(employeeId),
    ]);
    return { employee, advanceBalance: balance, advances, records, payments };
};

const getRecordPayments = async (employeeId: string, month: string) => {
    assertMonth(month);
    return prisma.salaryPayment.findMany({
        where: { employeeId, month },
        orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    });
};

export const salaryService = {
    getEmployees,
    getStaffOptions,
    createEmployee,
    updateEmployee,
    deleteEmployee,
    getEmployeeDetail,
    getSheet,
    saveRecord,
    pay,
    deletePayment,
    getRecordPayments,
    addAdvance,
    deleteAdvance,
};
