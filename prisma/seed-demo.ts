/**
 * Demo data — সব feature হাতে-কলমে দেখার জন্য।
 *
 *   npm run seed:demo          → demo data যোগ করে (আগে থেকে থাকলে আবার যোগ করে না)
 *   npm run seed:demo -- --reset → শুধু demo data মুছে নতুন করে বসায়
 *
 * আসল ডেটা ছোঁয় না: demo অর্ডারগুলো createdByName = "Demo data" দিয়ে চেনা যায়,
 * আর staff-দের email @demo.adcity.local দিয়ে শেষ হয় (এরা login করতে পারবে না — OTP email যায় না)।
 * ব্যবহার: আগে `npm run seed` (super admin), তারপর এটা।
 */
import { BonusType, PrismaClient } from "@prisma/client";
import bcrypt from "bcrypt";
import dotenv from "dotenv";
import { randomBytes } from "crypto";

dotenv.config();

const prisma = new PrismaClient();
const DEMO = "Demo data";
const STAFF_DOMAIN = "@demo.adcity.local";
const reset = process.argv.includes("--reset");

// ---------------- সাহায্যকারী ----------------

const todayYmd = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" });
// ঢাকার আজ থেকে n দিন আগের দিনের শুরু
const daysAgo = (n: number) => new Date(new Date(`${todayYmd()}T00:00:00+06:00`).getTime() - n * 86_400_000);
const round = (n: number) => Math.round(n * 100) / 100;
const payOf = (total: number, paid: number) => {
    const due = round(Math.max(0, total - paid));
    return {
        dueAmount: due,
        paymentStatus: due <= 0 ? ("PAID" as const) : paid > 0 ? ("PARTIAL" as const) : ("DUE" as const),
    };
};

// ---------------- মুছে ফেলা (--reset) ----------------

const removeDemo = async () => {
    const orders = await prisma.adOrder.findMany({ where: { createdByName: DEMO }, select: { id: true } });
    const ids = orders.map((o) => o.id);
    const classified = await prisma.classifiedOrder.findMany({ where: { createdByName: DEMO }, select: { id: true } });
    const cids = classified.map((o) => o.id);
    await prisma.staffBonusPayment.deleteMany({ where: { orderId: { in: ids } } });
    await prisma.notification.deleteMany({ where: { refId: { in: [...ids, ...cids] } } });
    await prisma.adOrder.deleteMany({ where: { id: { in: ids } } });
    await prisma.classifiedOrder.deleteMany({ where: { id: { in: cids } } });
    await prisma.expense.deleteMany({ where: { createdByName: DEMO } });
    console.log(`🧹 আগের demo data মোছা হলো: ${ids.length}টা business order, ${cids.length}টা classified order`);
};

// ---------------- পত্রিকা, শিরোনাম ----------------

const NEWSPAPERS = [
    { name: "প্রথম আলো", baseWords: 16, basePrice: 750, extraWordPrice: 40, vatPercent: 15, maxWords: 40 },
    { name: "যুগান্তর", baseWords: 20, basePrice: 600, extraWordPrice: 30, vatPercent: null, maxWords: 30 },
    { name: "কালের কণ্ঠ", baseWords: 18, basePrice: 650, extraWordPrice: 35, vatPercent: 15, maxWords: 35 },
    { name: "ইত্তেফাক", baseWords: 20, basePrice: 550, extraWordPrice: 30, vatPercent: null, maxWords: 40 },
];

const ensureNewspapers = async () => {
    for (const [i, n] of NEWSPAPERS.entries()) {
        const found = await prisma.newspaper.findUnique({ where: { name: n.name } });
        if (!found) await prisma.newspaper.create({ data: { ...n, sortOrder: i } });
    }
    return prisma.newspaper.findMany({ where: { name: { in: NEWSPAPERS.map((n) => n.name) } } });
};

const SAMPLE_ADS = [
    { title: "বাড়ি ভাড়া", slug: "বাড়ি-ভাড়া", description: "মিরপুর ১০-এ ৩ রুমের ফ্ল্যাট ভাড়া হবে। যোগাযোগ: ০১৭xxxxxxxx" },
    {
        title: "পাত্র/পাত্রী চাই",
        slug: "পাত্র-পাত্রী-চাই",
        description: "ঢাকায় বসবাসরত শিক্ষিত পাত্রের জন্য পাত্রী চাই। ০১৮xxxxxxxx",
    },
    { title: "হারানো বিজ্ঞপ্তি", slug: "হারানো-বিজ্ঞপ্তি", description: "আমার জাতীয় পরিচয়পত্র হারিয়ে গেছে। নং xxxxxxxx" },
    { title: "নিলাম বিজ্ঞপ্তি", slug: "নিলাম-বিজ্ঞপ্তি", description: "ব্যাংকের দায়ে বন্ধকী সম্পত্তি নিলামে বিক্রি হবে।" },
];

const ensureSampleAds = async () => {
    for (const [i, a] of SAMPLE_ADS.entries()) {
        const found = await prisma.sampleAd.findUnique({ where: { slug: a.slug } });
        if (!found) await prisma.sampleAd.create({ data: { ...a, language: "BN", sortOrder: i, isActive: true } });
    }
};

// ---------------- Staff ----------------

const ensureStaff = async () => {
    const perms = await prisma.permission.findMany({
        where: {
            key: { in: ["DASHBOARD_VIEW", "AD_ORDER_VIEW", "AD_ORDER_CREATE", "AD_ORDER_UPDATE", "STAFF_BONUS_VIEW"] },
        },
        select: { id: true },
    });
    const role =
        (await prisma.role.findUnique({ where: { name: "Demo — Order Staff" } })) ??
        (await prisma.role.create({
            data: {
                name: "Demo — Order Staff",
                description: "Demo data: Business Order দেখা/তৈরি/বদল",
                permissionIds: perms.map((p) => p.id),
            },
        }));

    const people = [
        { name: "Rahim Uddin", email: `rahim${STAFF_DOMAIN}`, phone: "01711000001" },
        { name: "Karim Hasan", email: `karim${STAFF_DOMAIN}`, phone: "01811000002" },
        { name: "Nasrin Akter", email: `nasrin${STAFF_DOMAIN}`, phone: "01911000003" },
    ];
    const staff = [];
    for (const p of people) {
        const found = await prisma.user.findUnique({ where: { email: p.email } });
        staff.push(
            found ??
                (await prisma.user.create({
                    data: {
                        ...p,
                        // কেউ জানে না এমন password — demo staff login করবে না
                        password: await bcrypt.hash(randomBytes(24).toString("hex"), 10),
                        type: "STAFF",
                        status: "ACTIVE",
                        roleId: role.id,
                    },
                })),
        );
    }
    return staff;
};

// ---------------- Module ----------------

const ensureModules = async () => {
    const wanted = [
        { name: "Highcourt", isActive: true },
        { name: "Bank", isActive: true },
        { name: "Embassy", isActive: true },
        { name: "পুরোনো Tender", isActive: false },
    ];
    for (const w of wanted) {
        if (await prisma.businessModule.findUnique({ where: { name: w.name } })) continue;
        const last = await prisma.businessModule.findFirst({
            orderBy: { sortOrder: "desc" },
            select: { sortOrder: true },
        });
        await prisma.businessModule.create({ data: { ...w, sortOrder: (last?.sortOrder ?? 0) + 1 } });
    }
    return prisma.businessModule.findMany({ where: { name: { in: wanted.map((w) => w.name) } } });
};

// ---------------- Business Order ----------------

type Row = {
    days: number; // কত দিন আগের অর্ডার
    mod: "Highcourt" | "Bank" | "Embassy" | null; // null = module ছাড়া (পুরোনো অর্ডার)
    paper: number;
    size: string;
    name: string;
    phone: string;
    org?: string;
    total: number;
    paid: number;
    staff?: number; // staff-এর index — না থাকলে অফিস
    status: "NEW" | "CONFIRMED" | "PROCESSING" | "PUBLISHED" | "CANCELLED";
    bonus?: [BonusType, number, number?]; // ধরন, মান, staff-কে দেওয়া টাকা
};

const ROWS: Row[] = [
    {
        days: 0,
        mod: "Highcourt",
        paper: 0,
        size: "২ কলাম × ৪ ইঞ্চি",
        name: "রহিম উদ্দিন",
        phone: "01711200001",
        org: "হাইকোর্ট বিভাগ",
        total: 5000,
        paid: 2000,
        staff: 0,
        status: "NEW",
        bonus: ["PERCENT", 5],
    },
    {
        days: 1,
        mod: "Bank",
        paper: 1,
        size: "৩ কলাম × ৫ ইঞ্চি",
        name: "সোনালী ব্যাংক",
        phone: "01811200002",
        org: "সোনালী ব্যাংক লিমিটেড",
        total: 12000,
        paid: 12000,
        status: "CONFIRMED",
    },
    {
        days: 3,
        mod: "Highcourt",
        paper: 2,
        size: "১ কলাম × ৬ ইঞ্চি",
        name: "আরিফ খান",
        phone: "01911200003",
        total: 3200,
        paid: 0,
        staff: 1,
        status: "PROCESSING",
    },
    {
        days: 5,
        mod: "Embassy",
        paper: 0,
        size: "২ কলাম × ৩ ইঞ্চি",
        name: "Canada Embassy",
        phone: "01611200004",
        org: "High Commission of Canada",
        total: 8500,
        paid: 8500,
        staff: 2,
        status: "PUBLISHED",
        bonus: ["FIXED", 500, 500],
    },
    {
        days: 8,
        mod: "Highcourt",
        paper: 3,
        size: "৪ কলাম × ৪ ইঞ্চি",
        name: "নাসির আহমেদ",
        phone: "01511200005",
        total: 10000,
        paid: 4000,
        staff: 0,
        status: "CONFIRMED",
        bonus: ["PERCENT", 4, 200],
    },
    {
        days: 12,
        mod: "Bank",
        paper: 0,
        size: "২ কলাম × ৬ ইঞ্চি",
        name: "জনতা ব্যাংক",
        phone: "01711200006",
        org: "জনতা ব্যাংক পিএলসি",
        total: 9000,
        paid: 3000,
        staff: 1,
        status: "PROCESSING",
        bonus: ["PERCENT", 3],
    },
    {
        days: 16,
        mod: "Highcourt",
        paper: 1,
        size: "২ কলাম × ২ ইঞ্চি",
        name: "সালমা বেগম",
        phone: "01811200007",
        total: 2500,
        paid: 2500,
        status: "PUBLISHED",
    },
    {
        days: 20,
        mod: "Embassy",
        paper: 2,
        size: "১ কলাম × ৪ ইঞ্চি",
        name: "Japan Embassy",
        phone: "01911200008",
        total: 4000,
        paid: 0,
        staff: 2,
        status: "NEW",
    },
    {
        days: 25,
        mod: "Bank",
        paper: 3,
        size: "৩ কলাম × ৩ ইঞ্চি",
        name: "ইসলামী ব্যাংক",
        phone: "01611200009",
        org: "ইসলামী ব্যাংক বাংলাদেশ",
        total: 7500,
        paid: 7500,
        staff: 0,
        status: "PUBLISHED",
        bonus: ["FIXED", 300, 300],
    },
    // ১ মাসের বেশি বাকি — notification আসবে
    {
        days: 38,
        mod: "Highcourt",
        paper: 0,
        size: "২ কলাম × ৫ ইঞ্চি",
        name: "করিম হোসেন",
        phone: "01511200010",
        total: 6000,
        paid: 1000,
        staff: 1,
        status: "PUBLISHED",
        bonus: ["PERCENT", 5],
    },
    {
        days: 45,
        mod: "Bank",
        paper: 1,
        size: "৪ কলাম × ৫ ইঞ্চি",
        name: "পূবালী ব্যাংক",
        phone: "01711200011",
        org: "পূবালী ব্যাংক পিএলসি",
        total: 15000,
        paid: 0,
        status: "PUBLISHED",
    },
    {
        days: 52,
        mod: "Highcourt",
        paper: 2,
        size: "১ কলাম × ৩ ইঞ্চি",
        name: "মাহমুদ হাসান",
        phone: "01811200012",
        total: 2800,
        paid: 2800,
        staff: 0,
        status: "PUBLISHED",
        bonus: ["PERCENT", 5, 140],
    },
    // ২ মাসের বেশি বাকি
    {
        days: 68,
        mod: "Bank",
        paper: 3,
        size: "৩ কলাম × ৪ ইঞ্চি",
        name: "অগ্রণী ব্যাংক",
        phone: "01911200013",
        total: 10500,
        paid: 0,
        staff: 2,
        status: "PUBLISHED",
        bonus: ["FIXED", 400],
    },
    {
        days: 75,
        mod: "Highcourt",
        paper: 0,
        size: "২ কলাম × ৪ ইঞ্চি",
        name: "তানভীর আলম",
        phone: "01611200014",
        total: 5500,
        paid: 5500,
        status: "PUBLISHED",
    },
    // ৩ মাসের বেশি বাকি
    {
        days: 96,
        mod: "Embassy",
        paper: 1,
        size: "২ কলাম × ৩ ইঞ্চি",
        name: "India Visa Centre",
        phone: "01511200015",
        total: 6500,
        paid: 2500,
        staff: 0,
        status: "PUBLISHED",
        bonus: ["PERCENT", 6],
    },
    {
        days: 100,
        mod: "Highcourt",
        paper: 3,
        size: "১ কলাম × ৫ ইঞ্চি",
        name: "ফারহানা ইসলাম",
        phone: "01711200016",
        total: 3000,
        paid: 0,
        status: "CANCELLED",
    },
    // module ছাড়া পুরোনো অর্ডার — মূল পাতায় হলুদ সতর্কবার্তা
    {
        days: 110,
        mod: null,
        paper: 0,
        size: "২ কলাম × ২ ইঞ্চি",
        name: "পুরোনো গ্রাহক",
        phone: "01811200017",
        total: 2000,
        paid: 1400,
        status: "PUBLISHED",
    },
    {
        days: 120,
        mod: null,
        paper: 1,
        size: "১ কলাম × ২ ইঞ্চি",
        name: "আরেক পুরোনো গ্রাহক",
        phone: "01911200018",
        total: 1500,
        paid: 1500,
        status: "PUBLISHED",
    },
];

const PREFIX: Record<string, string> = { Highcourt: "HC", Bank: "BK", Embassy: "EM" };

const seedBusinessOrders = async (
    papers: { id: string; name: string }[],
    staff: { id: string; name: string }[],
    modules: { id: string; name: string }[],
    adminName: string,
) => {
    let n = 0;
    for (const [i, r] of ROWS.entries()) {
        const matterNumber = `DEMO-${r.mod ? PREFIX[r.mod] : "OLD"}-${String(1001 + i)}`;
        if (await prisma.adOrder.findFirst({ where: { matterNumber } })) continue;
        const paper = papers[r.paper % papers.length];
        const st = r.staff !== undefined ? staff[r.staff] : null;
        const mod = r.mod ? modules.find((m) => m.name === r.mod) : null;
        const orderDate = daysAgo(r.days);
        // প্রতি তৃতীয় অর্ডারে দুটো পত্রিকা — টাকা ভাগ করে
        const second = i % 3 === 1 ? papers[(r.paper + 1) % papers.length] : null;
        const publishDate = daysAgo(Math.max(0, r.days - 2));
        const items = [
            {
                newspaperId: paper.id,
                newspaperName: paper.name,
                size: r.size,
                publishDate,
                amount: second ? round(r.total * 0.6) : r.total,
                publisherPayment: r.status === "PUBLISHED" ? ("PAID" as const) : ("DUE" as const),
            },
            ...(second
                ? [
                      {
                          newspaperId: second.id,
                          newspaperName: second.name,
                          size: r.size,
                          publishDate,
                          amount: round(r.total - round(r.total * 0.6)),
                          publisherPayment: null,
                      },
                  ]
                : []),
        ];
        const bonusAmount =
            r.bonus && st ? round(r.bonus[0] === "PERCENT" ? (r.total * r.bonus[1]) / 100 : r.bonus[1]) : null;
        const bonusPaid = r.bonus && st ? (r.bonus[2] ?? 0) : null;

        const order = await prisma.adOrder.create({
            data: {
                orderDate,
                matterNumber,
                moduleId: mod?.id ?? null,
                moduleName: mod?.name ?? null,
                items,
                newspaperIds: items.map((x) => x.newspaperId),
                newspaperId: paper.id,
                newspaperName: items.map((x) => x.newspaperName).join(", "),
                size: r.size,
                description: i % 3 === 0 ? "আদালতের নোটিশ — প্রথম পাতার নিচে" : null,
                publishDate,
                name: r.org ? r.name : null,
                phone: r.phone,
                organization: r.org ?? r.name,
                address: i % 2 === 0 ? "মতিঝিল, ঢাকা" : null,
                totalAmount: r.total,
                paidAmount: r.paid,
                ...payOf(r.total, r.paid),
                givenByOffice: st ? null : "CEO",
                givenByStaffId: st?.id ?? null,
                givenByStaffName: st?.name ?? null,
                status: r.status !== "CANCELLED" && r.paid >= r.total ? "PAYMENT_DONE" : r.status,
                bonusType: r.bonus && st ? r.bonus[0] : null,
                bonusValue: r.bonus && st ? r.bonus[1] : null,
                bonusAmount,
                bonusPaidAmount: bonusPaid,
                bonusDueAmount: bonusAmount !== null ? round(bonusAmount - (bonusPaid ?? 0)) : null,
                createdByName: DEMO,
                createdAt: orderDate,
            },
        });
        if (st && bonusPaid) {
            await prisma.staffBonusPayment.create({
                data: {
                    orderId: order.id,
                    staffId: st.id,
                    staffName: st.name,
                    amount: bonusPaid,
                    paidAt: daysAgo(Math.max(0, r.days - 3)),
                    note: "bKash",
                    createdByName: adminName,
                },
            });
        }
        // সাম্প্রতিক অর্ডারের "নতুন অর্ডার" notification
        if (r.days <= 5) {
            await prisma.notification.create({
                data: {
                    type: "BUSINESS_ORDER_NEW",
                    title: `${mod?.name ?? "Business Order"}-এ নতুন অর্ডার ${matterNumber} — ${r.name}`,
                    titleEn: `New order ${matterNumber} in ${mod?.name ?? "Business Order"} — ${r.name}`,
                    link: `/admin/business-orders/${order.id}`,
                    permission: "AD_ORDER_VIEW",
                    refId: order.id,
                    createdAt: new Date(Date.now() - r.days * 86_400_000 - (i + 1) * 3_600_000),
                },
            });
        }
        n++;
    }
    return n;
};

// ---------------- Classified order ----------------

const seedClassifiedOrders = async (
    papers: {
        id: string;
        name: string;
        baseWords: number;
        basePrice: number;
        extraWordPrice: number;
        vatPercent: number | null;
    }[],
) => {
    const rows = [
        {
            days: 0,
            title: "বাড়ি ভাড়া",
            text: "মিরপুর ১০-এ ৩ রুমের ফ্ল্যাট ভাড়া হবে। যোগাযোগ ০১৭১১০০০০০০",
            name: "জামাল",
            phone: "01711300001",
            paid: false,
            status: "NEW" as const,
        },
        {
            days: 2,
            title: "পাত্র/পাত্রী চাই",
            text: "ঢাকায় বসবাসরত শিক্ষিত পাত্রের জন্য পাত্রী চাই",
            name: "রফিক",
            phone: "01811300002",
            paid: true,
            status: "CONFIRMED" as const,
        },
        {
            days: 10,
            title: "হারানো বিজ্ঞপ্তি",
            text: "আমার জাতীয় পরিচয়পত্র হারিয়ে গেছে",
            name: null,
            phone: "01911300003",
            paid: true,
            status: "PUBLISHED" as const,
        },
        {
            days: 40,
            title: "বাড়ি ভাড়া",
            text: "উত্তরা ৭ নং সেক্টরে সাবলেট ভাড়া হবে",
            name: "শাহীন",
            phone: "01611300004",
            paid: false,
            status: "CONFIRMED" as const,
        },
        {
            days: 70,
            title: "নিলাম বিজ্ঞপ্তি",
            text: "বন্ধকী সম্পত্তি নিলামে বিক্রি হবে",
            name: "আলম",
            phone: "01511300005",
            paid: false,
            status: "PUBLISHED" as const,
        },
    ];
    let n = 0;
    for (const [i, r] of rows.entries()) {
        const orderNumber = `CA-DEMO-${String(i + 1).padStart(3, "0")}`;
        if (await prisma.classifiedOrder.findUnique({ where: { orderNumber } })) continue;
        const p = papers[i % papers.length];
        const words = r.text.split(/\s+/).length;
        const subtotal = p.basePrice + Math.max(0, words - p.baseWords) * p.extraWordPrice;
        const vat = p.vatPercent ? (subtotal * p.vatPercent) / 100 : 0;
        const created = daysAgo(r.days);
        const order = await prisma.classifiedOrder.create({
            data: {
                orderNumber,
                newspaperId: p.id,
                newspaperName: p.name,
                baseWords: p.baseWords,
                basePrice: p.basePrice,
                extraWordPrice: p.extraWordPrice,
                vatPercent: p.vatPercent,
                adTitle: r.title,
                adText: r.text,
                wordCount: words,
                subtotal,
                vatAmount: round(vat),
                totalAmount: Math.ceil(subtotal + vat),
                name: r.name,
                phone: r.phone,
                publishDate: daysAgo(Math.max(0, r.days - 3)),
                status: r.status,
                paymentStatus: r.paid ? "PAID" : "UNPAID",
                paidAt: r.paid ? created : null,
                source: "CUSTOMER",
                createdByName: DEMO,
                createdAt: created,
            },
        });
        if (r.days <= 2) {
            await prisma.notification.create({
                data: {
                    type: "CLASSIFIED_ORDER_NEW",
                    title: `Website-এ নতুন classified order ${orderNumber} (${p.name})`,
                    titleEn: `New classified order ${orderNumber} (${p.name}) from the website`,
                    link: `/admin/classified-orders/${order.id}`,
                    permission: "CLASSIFIED_ORDER_VIEW",
                    refId: order.id,
                    createdAt: new Date(Date.now() - r.days * 86_400_000 - 30 * 60_000),
                },
            });
        }
        n++;
    }
    return n;
};

// ---------------- Office খরচ আর বেতন ----------------

const seedExpensesAndSalary = async (
    staff: { id: string; name: string; phone: string | null }[],
    adminName: string,
) => {
    const wanted = [
        { name: "অফিস নাস্তা", icon: "☕", defaultAmount: 200, frequency: "DAILY" as const },
        { name: "ইন্টারনেট বিল", icon: "🌐", defaultAmount: 1000, frequency: "MONTHLY" as const },
        { name: "অফিস ভাড়া", icon: "🏢", defaultAmount: 10000, frequency: "MONTHLY" as const },
        { name: "বিদ্যুৎ বিল", icon: "💡", defaultAmount: null, frequency: "MONTHLY" as const },
        { name: "যাতায়াত", icon: "🚕", defaultAmount: null, frequency: "DAILY" as const },
    ];
    for (const w of wanted) {
        if (await prisma.expenseCategory.findUnique({ where: { name: w.name } })) continue;
        const last = await prisma.expenseCategory.findFirst({
            orderBy: { sortOrder: "desc" },
            select: { sortOrder: true },
        });
        await prisma.expenseCategory.create({ data: { ...w, sortOrder: (last?.sortOrder ?? 0) + 1 } });
    }
    const cats = await prisma.expenseCategory.findMany({ where: { name: { in: wanted.map((w) => w.name) } } });
    const cat = (name: string) => cats.find((c) => c.name === name)!;

    let expenses = 0;
    if (!(await prisma.expense.findFirst({ where: { createdByName: DEMO } }))) {
        const rows: [number, string, number, string | null][] = [
            [0, "অফিস নাস্তা", 200, "৫ জনের সকালের নাস্তা"],
            [0, "যাতায়াত", 350, "কোর্টে কাগজ জমা — রিকশা ও CNG"],
            [1, "অফিস নাস্তা", 200, null],
            [2, "বিদ্যুৎ বিল", 2840, "এ মাসের বিল"],
            [2, "অফিস নাস্তা", 250, "অতিথি ছিল"],
            [4, "অফিস নাস্তা", 200, null],
            [6, "যাতায়াত", 450, "ব্যাংকে চেক জমা"],
            [9, "অফিস নাস্তা", 200, null],
            [15, "অফিস ভাড়া", 10000, "এ মাসের ভাড়া"],
            [18, "ইন্টারনেট বিল", 1000, "Link3"],
            [33, "অফিস নাস্তা", 200, null],
            [40, "অফিস ভাড়া", 10000, "আগের মাসের ভাড়া"],
            [45, "ইন্টারনেট বিল", 1000, "Link3"],
            [47, "বিদ্যুৎ বিল", 2650, null],
        ];
        for (const [days, name, amount, note] of rows) {
            const c = cat(name);
            await prisma.expense.create({
                data: {
                    date: daysAgo(days),
                    categoryId: c.id,
                    categoryName: c.name,
                    amount,
                    note,
                    createdByName: DEMO,
                },
            });
            expenses++;
        }
    }

    // কর্মচারী — demo staff আর login ছাড়া একজন
    const people = [
        { name: staff[0].name, userId: staff[0].id, designation: "Order Staff", basicSalary: 20000 },
        { name: staff[1].name, userId: staff[1].id, designation: "Order Staff", basicSalary: 15000 },
        { name: staff[2].name, userId: staff[2].id, designation: "Accounts", basicSalary: 12000 },
        { name: "জসিম (Demo)", userId: null, designation: "পিয়ন", basicSalary: 8000 },
    ];
    let employees = 0;
    for (const person of people) {
        const exists = await prisma.employee.findFirst({
            where: person.userId ? { userId: person.userId } : { name: person.name },
        });
        if (exists) continue;
        const e = await prisma.employee.create({ data: { ...person, isActive: true } });
        employees++;
        // Accounts-এর জন্য একটা advance — বেতন দেওয়ার সময় কাটা দেখা যাবে
        if (person.designation === "Accounts") {
            await prisma.salaryAdvance.create({
                data: {
                    employeeId: e.id,
                    amount: 5000,
                    date: daysAgo(20),
                    note: "Demo — চিকিৎসার জন্য",
                    createdByName: adminName,
                },
            });
        }
    }
    return { expenses, employees };
};

// ---------------- চালানো ----------------

// Website-এর FAQ — একটাও না থাকলে কয়েকটা নমুনা (Our Clients-এর logo admin থেকে ছবি দিয়ে যোগ করুন)
const ensureFaqs = async () => {
    if ((await prisma.faq.count()) > 0) return 0;
    const faqs = [
        [
            "বিজ্ঞাপন কতদিনে প্রকাশ হয়?",
            "How soon is my ad published?",
            "পেমেন্ট পাওয়ার পর সাধারণত ১–২ দিনের মধ্যে আপনার বাছাই করা পত্রিকায় প্রকাশ হয়।",
            "Usually within 1–2 days of payment, in the newspaper you chose.",
        ],
        [
            "কীভাবে পেমেন্ট করব?",
            "How do I pay?",
            "অর্ডার জমার পর বিকাশে টাকা পাঠিয়ে Transaction ID দিন।",
            "After submitting, send the amount by bKash and enter the Transaction ID.",
        ],
        [
            "দাম কীভাবে হিসাব হয়?",
            "How is the price calculated?",
            "প্রতিটি পত্রিকার নির্দিষ্ট শব্দ পর্যন্ত একটি মূল দাম, এরপর প্রতি শব্দে বাড়তি টাকা, সাথে ভ্যাট।",
            "Each paper has a base price up to a set number of words, then a per-word charge, plus VAT.",
        ],
        [
            "অর্ডারের অবস্থা কোথায় দেখব?",
            "Where can I track my order?",
            '"বিজ্ঞাপনের অবস্থা" পাতায় অর্ডার নম্বর আর ফোন নম্বর দিন।',
            "On the Track order page, enter your order number and phone.",
        ],
    ];
    await prisma.faq.createMany({
        data: faqs.map(([question, questionEn, answer, answerEn], i) => ({
            question,
            questionEn,
            answer,
            answerEn,
            sortOrder: i + 1,
        })),
    });
    return faqs.length;
};

const main = async () => {
    const admin = await prisma.user.findFirst({ where: { type: "SUPER_ADMIN" }, select: { name: true } });
    if (!admin) throw new Error("আগে `npm run seed` চালিয়ে super admin তৈরি করুন");

    if (reset) await removeDemo();

    const papers = await ensureNewspapers();
    await ensureSampleAds();
    const staff = await ensureStaff();
    const modules = await ensureModules();
    const bo = await seedBusinessOrders(papers, staff, modules, admin.name);
    const co = await seedClassifiedOrders(papers);
    const ex = await seedExpensesAndSalary(staff, admin.name);
    const faq = await ensureFaqs();

    // ১, ২, ৩ মাস ধরে বাকির notification এখনই তৈরি (server চালু থাকলে প্রতি ঘণ্টায় নিজেও করে)
    const { notificationService } = await import("../src/app/modules/notification/notification.services");
    const due = await notificationService.checkDueOrders();

    console.log(`✅ Demo data তৈরি: ${bo}টা business order, ${co}টা classified order, ${due}টা বাকির notification`);
    if (faq) console.log(`   Website: ${faq}টা FAQ`);
    console.log(`   Office খরচ: ${ex.expenses}টা খরচ · বেতন: ${ex.employees}জন কর্মচারী`);
    console.log(`   Module: Highcourt, Bank, Embassy (+ লুকানো "পুরোনো Tender") · Staff: Rahim, Karim, Nasrin`);
    console.log("   Super admin দিয়ে login করে দেখুন। মুছতে: npm run seed:demo -- --reset (মুছে আবার বসায়)");
};

main()
    .catch((error) => {
        console.error("❌ Demo seed failed:", error);
        process.exit(1);
    })
    .finally(() => prisma.$disconnect());
