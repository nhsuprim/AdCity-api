import crypto from "crypto";
import { Prisma } from "@prisma/client";
import sanitizeHtml from "sanitize-html";
import { prisma } from "../../config/db";
import { ApiError } from "../../helpers/ApiError";
import { fileUploader } from "../../helpers/fileUploaders";
import { dhakaDay } from "../../helpers/dhaka";
import { IAuthUser } from "../../interface/auth";
import { IFile } from "../../interface/file";
import { BillBody, BillSettings, CompanyInput } from "./bill.validation";

// ---------------- লেখা সাজানো — শুধু নিরাপদ tag ----------------
const cleanHtml = (html?: string | null) =>
    html
        ? sanitizeHtml(html, {
              allowedTags: ["b", "strong", "i", "em", "u", "br", "div", "p", "span", "font"],
              allowedAttributes: { div: ["style"], p: ["style"], span: ["style"], font: ["size"] },
              allowedStyles: {
                  "*": {
                      "text-align": [/^(left|right|center|justify)$/],
                      "font-size": [/^\d{1,2}(\.\d)?(px|pt|em|rem)$/],
                      "font-weight": [/^(bold|normal|[1-9]00)$/],
                      "font-style": [/^(italic|normal)$/],
                      "text-decoration": [/^(underline|none)$/],
                  },
              },
          }).trim()
        : null;

const plain = (html: string) => sanitizeHtml(html, { allowedTags: [], allowedAttributes: {} }).trim();

// ---------------- VAT / AIT সেটিং ----------------
const DEFAULT_SETTINGS: BillSettings = {
    vatOptions: [5, 7.5, 10, 15],
    vatDefault: 15,
    vatOn: true,
    aitOptions: [2, 3, 5, 7, 10],
    aitDefault: 5,
    aitOn: true,
};

const getSettings = async (): Promise<BillSettings> => {
    const row = await prisma.siteSetting.findUnique({ where: { key: "billSettings" } });
    return { ...DEFAULT_SETTINGS, ...((row?.value ?? {}) as Partial<BillSettings>) };
};

const saveSettings = async (payload: BillSettings, user?: IAuthUser) => {
    const value = {
        ...payload,
        vatOptions: [...new Set(payload.vatOptions)].sort((a, b) => a - b),
        aitOptions: [...new Set(payload.aitOptions)].sort((a, b) => a - b),
    };
    await prisma.siteSetting.upsert({
        where: { key: "billSettings" },
        create: { key: "billSettings", value, updatedByName: user?.name },
        update: { value, updatedByName: user?.name },
    });
    return value;
};

// ---------------- নম্বর: BA-01/27 ----------------
const yearOf = (d: Date) => Number(d.toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" }).slice(0, 4));
const formatNumber = (prefix: string, seq: number, year: number) =>
    `${prefix}-${String(seq).padStart(2, "0")}/${String(year).slice(-2)}`;

const peekNext = async (companyId: string, prefix: string, year: number) => {
    const c = await prisma.billCounter.findUnique({ where: { companyId_year: { companyId, year } } });
    return formatNumber(prefix, (c?.seq ?? 0) + 1, year);
};

// পরের নম্বর নেওয়া — একসাথে দুজন হলেও আলাদা (atomic increment)
const takeNumber = async (companyId: string, prefix: string, year: number) => {
    for (let i = 0; i < 5; i++) {
        try {
            const c = await prisma.billCounter.upsert({
                where: { companyId_year: { companyId, year } },
                create: { companyId, year, seq: 1 },
                update: { seq: { increment: 1 } },
            });
            const number = formatNumber(prefix, c.seq, year);
            // হাতে ক্রম পেছালে আগের নম্বরের সাথে না মেলে
            if (!(await prisma.bill.findUnique({ where: { billNumber: number }, select: { id: true } }))) return number;
        } catch (error) {
            if ((error as { code?: string }).code !== "P2002") throw error;
        }
    }
    throw ApiError.conflict("Could not create a bill number — please try again");
};

// ---------------- Caption / পাতা ----------------
const listCaptions = () => prisma.billCaption.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
const listPages = () => prisma.billPage.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });

const dupName = (error: unknown, what: string): never => {
    if ((error as { code?: string }).code === "P2002") throw ApiError.conflict(`This ${what} already exists`);
    throw error;
};

const createCaption = async (name: string) => {
    const last = await prisma.billCaption.findFirst({ orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
    return prisma.billCaption
        .create({ data: { name, sortOrder: (last?.sortOrder ?? 0) + 1 } })
        .catch((e) => dupName(e, "caption"));
};
const updateCaption = (id: string, name: string) =>
    prisma.billCaption.update({ where: { id }, data: { name } }).catch((e) => dupName(e, "caption"));
const deleteCaption = (id: string) => prisma.billCaption.delete({ where: { id } });

const createPage = async (name: string) => {
    const last = await prisma.billPage.findFirst({ orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
    return prisma.billPage
        .create({ data: { name, sortOrder: (last?.sortOrder ?? 0) + 1 } })
        .catch((e) => dupName(e, "page"));
};
const updatePage = (id: string, name: string) =>
    prisma.billPage.update({ where: { id }, data: { name } }).catch((e) => dupName(e, "page"));
const deletePage = (id: string) => prisma.billPage.delete({ where: { id } }); // রেটও মুছে যায় (cascade)

// ---------------- রেট চার্ট ----------------
const saveRates = async (payload: {
    rates: { newspaperId: string; pageId: string; bwRate: number | null; colorRate: number | null }[];
    discounts: { newspaperId: string; discount: number | null }[];
}) => {
    await prisma.$transaction([
        ...payload.rates.map((r) =>
            r.bwRate == null && r.colorRate == null
                ? prisma.billRate.deleteMany({ where: { newspaperId: r.newspaperId, pageId: r.pageId } })
                : prisma.billRate.upsert({
                      where: { newspaperId_pageId: { newspaperId: r.newspaperId, pageId: r.pageId } },
                      create: r,
                      update: { bwRate: r.bwRate, colorRate: r.colorRate },
                  }),
        ),
        ...payload.discounts.map((d) =>
            prisma.newspaper.update({ where: { id: d.newspaperId }, data: { billDiscount: d.discount } }),
        ),
    ]);
    return getSetup();
};

// ---------------- প্রতিষ্ঠান ----------------
const withNext = async <T extends { id: string; prefix: string }>(c: T) => ({
    ...c,
    nextNumber: await peekNext(c.id, c.prefix, yearOf(new Date())),
});

const listCompanies = async () => {
    const rows = await prisma.billCompany.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] });
    return Promise.all(rows.map(withNext));
};

const setNextSeq = async (companyId: string, nextSeq: number) => {
    const year = yearOf(new Date());
    await prisma.billCounter.upsert({
        where: { companyId_year: { companyId, year } },
        create: { companyId, year, seq: nextSeq - 1 },
        update: { seq: nextSeq - 1 },
    });
};

const companyData = (p: Partial<CompanyInput>) => ({
    name: p.name,
    prefix: p.prefix?.toUpperCase(),
    tin: p.tin === undefined ? undefined : p.tin || null,
    bin: p.bin === undefined ? undefined : p.bin || null,
    banks:
        p.banks === undefined
            ? undefined
            : p.banks.map((b) => ({
                  id: b.id || crypto.randomBytes(6).toString("hex"),
                  accountNo: b.accountNo || null,
                  bankName: b.bankName,
                  branch: b.branch || null,
              })),
    // পুরোনো এক-ব্যাংকের ঘর আর ব্যবহার হয় না
    ...(p.banks === undefined ? {} : { accountNo: null, bankName: null, branch: null }),
    padTopMm: p.padTopMm,
    padBottomMm: p.padBottomMm,
    sortOrder: p.sortOrder,
    isActive: p.isActive,
});

const uploadPad = async (file?: IFile) => {
    if (!file) return undefined;
    if (!file.mimetype.startsWith("image/")) throw ApiError.badRequest("Pad must be an image (PNG / JPG / WEBP)");
    const up = await fileUploader.uploadToCloudinary(file, "bill-pads");
    return { padImageUrl: up.secure_url, padImagePublicId: up.public_id };
};

const createCompany = async (payload: CompanyInput, file?: IFile) => {
    const pad = await uploadPad(file);
    const created = await prisma.billCompany
        .create({ data: { ...(companyData(payload) as { name: string; prefix: string }), ...pad } })
        .catch((e) => dupName(e, "prefix"));
    if (payload.nextSeq) await setNextSeq(created.id, payload.nextSeq);
    return withNext(created);
};

const updateCompany = async (id: string, payload: Partial<CompanyInput>, file?: IFile) => {
    const existing = await prisma.billCompany.findUnique({ where: { id } });
    if (!existing) throw ApiError.notFound("Company not found");
    if (payload.prefix && payload.prefix.toUpperCase() !== existing.prefix) {
        const used = await prisma.bill.count({ where: { companyId: id } });
        if (used)
            throw ApiError.badRequest("Prefix can't change after bills are made with it — add a new company instead");
    }
    const pad = await uploadPad(file);
    const updated = await prisma.billCompany
        .update({
            where: { id },
            data: {
                ...companyData(payload),
                ...(pad ?? (payload.removePad ? { padImageUrl: null, padImagePublicId: null } : {})),
            },
        })
        .catch((e) => dupName(e, "prefix"));
    if ((pad || payload.removePad) && existing.padImagePublicId) {
        void fileUploader.deleteFromCloudinary([existing.padImagePublicId]).catch(() => undefined);
    }
    if (payload.nextSeq) await setNextSeq(id, payload.nextSeq);
    return withNext(updated);
};

const deleteCompany = async (id: string) => {
    const used = await prisma.bill.count({ where: { companyId: id } });
    if (used) throw ApiError.conflict(`This company has ${used} bill(s). Hide it instead of deleting.`);
    const existing = await prisma.billCompany.delete({ where: { id } });
    await prisma.billCounter.deleteMany({ where: { companyId: id } });
    if (existing.padImagePublicId)
        void fileUploader.deleteFromCloudinary([existing.padImagePublicId]).catch(() => undefined);
    return existing;
};

// ---------------- সেটআপ — bill editor একবারেই সব পায় ----------------
const getSetup = async () => {
    const [captions, pages, newspapers, rates, companies, settings] = await Promise.all([
        listCaptions(),
        listPages(),
        prisma.newspaper.findMany({
            where: { isActive: true },
            orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
            select: { id: true, name: true, billDiscount: true },
        }),
        prisma.billRate.findMany({ select: { newspaperId: true, pageId: true, bwRate: true, colorRate: true } }),
        listCompanies(),
        getSettings(),
    ]);
    return { captions, pages, newspapers, rates, companies, settings };
};

// ---------------- হিসাব — server নিজেই করে ----------------
type ItemIn = BillBody["items"][number];

export const calcBill = (items: ItemIn[], vat: { on: boolean; pct: number }, ait: { on: boolean; pct: number }) => {
    const lines = items.map((i) => {
        const total = Math.round(i.rate * i.inches * i.columns);
        const discountAmount = Math.round((total * (i.discountPercent ?? 0)) / 100);
        return {
            newspaperId: i.newspaperId ?? null,
            newspaperName: i.newspaperName,
            publishDate: i.publishDate ?? "",
            caption: i.caption ?? null,
            page: i.page ?? null,
            color: i.color ?? null,
            inches: i.inches,
            columns: i.columns,
            rate: i.rate,
            total,
            discountPercent: i.discountPercent ?? 0,
            discountAmount,
            net: total - discountAmount,
        };
    });
    const subtotal = lines.reduce((s, l) => s + l.net, 0);
    const vatAmount = vat.on ? Math.round((subtotal * vat.pct) / 100) : 0;
    const aitAmount = ait.on ? Math.round((subtotal * ait.pct) / 100) : 0; // AIT — ছাড়ের পরে, VAT ছাড়া টাকা থেকে
    return {
        items: lines,
        subtotal,
        vatAmount,
        totalAmount: subtotal + vatAmount,
        aitAmount,
        payableAmount: subtotal - aitAmount,
    };
};

const toData = (p: BillBody) => {
    const sums = calcBill(p.items, { on: p.vatEnabled, pct: p.vatPercent }, { on: p.aitEnabled, pct: p.aitPercent });
    const clientName = cleanHtml(p.clientName) ?? "";
    if (!plain(clientName)) throw ApiError.badRequest("Client name is required");
    return {
        billDate: dhakaDay(p.billDate),
        orderNumber: p.orderNumber?.trim().toUpperCase() || null,
        banks: (p.banks ?? []).map((b) => ({
            accountNo: b.accountNo || null,
            bankName: b.bankName,
            branch: b.branch || null,
        })),
        clientName,
        advertiser: cleanHtml(p.advertiser),
        organization: cleanHtml(p.organization),
        contactInfo: cleanHtml(p.contactInfo),
        // খোঁজার জন্য সাধারণ লেখা
        searchText: [clientName, p.organization, p.advertiser, p.contactInfo]
            .map((h) => (h ? plain(h) : ""))
            .filter(Boolean)
            .join(" | ")
            .slice(0, 2000),
        vatEnabled: p.vatEnabled,
        vatPercent: p.vatPercent,
        aitEnabled: p.aitEnabled,
        aitPercent: p.aitPercent,
        ...sums,
    };
};

const findCompany = async (id: string) => {
    const c = await prisma.billCompany.findUnique({ where: { id } });
    if (!c) throw ApiError.badRequest("Company not found");
    return c;
};

// ---------------- Bill — আলাদা, কোনো অর্ডারের সাথে যুক্ত নয় ----------------
type BillQuery = {
    search?: string;
    companyId?: string;
    from?: string;
    to?: string;
    page?: string;
    limit?: string;
    all?: string;
};

const listSelect = {
    id: true,
    billNumber: true,
    billDate: true,
    orderNumber: true,
    clientName: true,
    searchText: true,
    items: { select: { newspaperName: true } },
    payableAmount: true,
    totalAmount: true,
    company: { select: { id: true, name: true, prefix: true } },
    createdByName: true,
} satisfies Prisma.BillSelect;

const listRow = ({ items: lines, ...b }: Prisma.BillGetPayload<{ select: typeof listSelect }>) => ({
    ...b,
    newspapers: [...new Set(lines.map((l) => l.newspaperName))].join(", "),
});

// canSeeAll না থাকলে (শুধু "Bill বানানো") — পুরো তালিকা না, Bill নম্বর / অর্ডার নম্বর হুবহু মিললে শুধু সেটা
const listBills = async (q: BillQuery, canSeeAll = true) => {
    if (!canSeeAll) {
        const code = q.search?.trim().toUpperCase();
        if (!code) return { items: [], meta: { page: 1, limit: 20, total: 0, totalPages: 0, restricted: true } };
        const rows = await prisma.bill.findMany({
            where: { OR: [{ billNumber: code }, { orderNumber: code }] },
            orderBy: { createdAt: "desc" },
            take: 20,
            select: listSelect,
        });
        return {
            items: rows.map(listRow),
            meta: { page: 1, limit: 20, total: rows.length, totalPages: 1, restricted: true },
        };
    }
    const page = Math.max(1, Number(q.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(q.limit) || 20));
    const where: Prisma.BillWhereInput = {};
    const search = q.search?.trim();
    if (search) {
        where.OR = [
            { billNumber: { contains: search, mode: "insensitive" } },
            { orderNumber: { contains: search, mode: "insensitive" } },
            { searchText: { contains: search, mode: "insensitive" } },
        ];
    }
    if (q.companyId && /^[a-f\d]{24}$/i.test(q.companyId)) where.companyId = q.companyId;
    if (q.from || q.to) {
        where.billDate = {
            ...(q.from ? { gte: dhakaDay(q.from) } : {}),
            ...(q.to ? { lt: new Date(dhakaDay(q.to).getTime() + 86_400_000) } : {}),
        };
    }
    const [items, total, sum] = await Promise.all([
        prisma.bill.findMany({
            where,
            orderBy: [{ billDate: "desc" }, { createdAt: "desc" }],
            skip: (page - 1) * limit,
            take: limit,
            select: listSelect,
        }),
        prisma.bill.count({ where }),
        prisma.bill.aggregate({ where, _sum: { payableAmount: true } }),
    ]);
    return {
        items: items.map(listRow),
        meta: { page, limit, total, totalPages: Math.ceil(total / limit), payableSum: sum._sum.payableAmount ?? 0 },
    };
};

// একই client-এর আগের bill — প্রতিষ্ঠান, VAT, AIT আগে থেকে বসাতে
const lastForClient = async (client: string) => {
    const text = client.trim().slice(0, 200);
    if (text.length < 3) return null;
    return prisma.bill.findFirst({
        where: { searchText: { startsWith: text, mode: "insensitive" } },
        orderBy: { createdAt: "desc" },
        select: { companyId: true, vatEnabled: true, vatPercent: true, aitEnabled: true, aitPercent: true },
    });
};

const createBill = async (payload: BillBody, user?: IAuthUser) => {
    const company = await findCompany(payload.companyId);
    if (!company.isActive) throw ApiError.badRequest("This company is inactive");
    const data = toData(payload);
    const billNumber = await takeNumber(company.id, company.prefix, yearOf(data.billDate));
    return prisma.bill.create({
        data: { ...data, billNumber, companyId: company.id, createdById: user?.id, createdByName: user?.name },
    });
};

const updateBill = async (id: string, payload: BillBody, user?: IAuthUser) => {
    const existing = await prisma.bill.findUnique({ where: { id } });
    if (!existing) throw ApiError.notFound("Bill not found");
    const data = toData(payload);
    // প্রতিষ্ঠান বদলালে সেই প্রতিষ্ঠানের নতুন নম্বর
    let billNumber = existing.billNumber;
    if (payload.companyId !== existing.companyId) {
        const company = await findCompany(payload.companyId);
        billNumber = await takeNumber(company.id, company.prefix, yearOf(data.billDate));
    }
    return prisma.bill.update({
        where: { id },
        data: { ...data, billNumber, companyId: payload.companyId, updatedByName: user?.name ?? null },
    });
};

const getBill = async (id: string) => {
    const bill = await prisma.bill.findUnique({ where: { id }, include: { company: true } });
    if (!bill) throw ApiError.notFound("Bill not found");
    return bill;
};

const deleteBill = async (id: string) => {
    const bill = await prisma.bill.findUnique({ where: { id } });
    if (!bill) throw ApiError.notFound("Bill not found");
    await prisma.bill.delete({ where: { id } });
    return bill;
};

export const billService = {
    getSetup,
    getSettings,
    saveSettings,
    createCaption,
    updateCaption,
    deleteCaption,
    createPage,
    updatePage,
    deletePage,
    saveRates,
    createCompany,
    updateCompany,
    deleteCompany,
    listBills,
    lastForClient,
    createBill,
    updateBill,
    getBill,
    deleteBill,
};
