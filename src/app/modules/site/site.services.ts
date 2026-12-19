import { prisma } from "../../config/db";
import { ApiError } from "../../helpers/ApiError";
import { documentUploader, fileUploader } from "../../helpers/fileUploaders";
import { dhakaDay } from "../../helpers/dhaka";
import { revalidateFrontend } from "../../utils/revalidateFrontend";
import { IFile } from "../../interface/file";
import { IAuthUser } from "../../interface/auth";
import { AboutContent, DISPLAY_FIELDS, DisplayFieldKey, DisplayPageInput } from "./site.validation";

const CLOUDINARY_FOLDER = "client-logos";
// website-এর cache tag — admin কিছু বদলালে home / About / FAQ সাথে সাথে নতুন হয়
const SITE_TAG = "site-content";
const refreshSite = () => void revalidateFrontend([SITE_TAG]);

// প্রথমবার (database-এ কিছু না থাকলে) About-এ যা দেখাবে
const DEFAULT_ABOUT: AboutContent = {
    headline: "পত্রিকায় বিজ্ঞাপন, দৌড়ঝাঁপ ছাড়াই।",
    headlineEn: "Newspaper ads, without the running around.",
    body: "AdCity পুরানা পল্টন, ঢাকার একটি বিজ্ঞাপন সংস্থা। দেশের শীর্ষ পত্রিকাগুলোতে আমরা শ্রেণীভুক্ত বিজ্ঞাপন বুক করি — আদালত, ব্যাংক, দূতাবাস, প্রতিষ্ঠান আর পরিবারের জন্য। আপনি বেছে নিন, পত্রিকার কাজ আমাদের।",
    bodyEn: "AdCity is an advertising agency in Purana Paltan, Dhaka. We book classified ads in Bangladesh's leading newspapers — for courts, banks, embassies, businesses and families. You choose; we handle the newspaper.",
    stats: [],
    address: "Purana Paltan, Dhaka",
    phone: "+8801684946641",
    email: "adcitybd@gmail.com",
};

const getAbout = async (): Promise<AboutContent> => {
    const row = await prisma.siteSetting.findUnique({ where: { key: "about" } });
    return row ? { ...DEFAULT_ABOUT, ...(row.value as Partial<AboutContent>) } : DEFAULT_ABOUT;
};

// ---------------- ডিসপ্লে বিজ্ঞাপন পাতা ----------------

export type DisplayPage = {
    enabled: boolean;
    title: string;
    titleEn: string | null;
    body: string | null;
    bodyEn: string | null;
    imageUrl: string | null;
    imagePublicId: string | null;
    rateFileName: string | null;
    rateFilePublicId: string | null;
    rateFileMimeType: string | null;
    rateFileResourceType: string | null;
    fields: Record<DisplayFieldKey, { show: boolean; required: boolean }>;
};

const DEFAULT_FIELDS: DisplayPage["fields"] = {
    organization: { show: true, required: false },
    address: { show: true, required: false },
    papers: { show: true, required: true }, // পত্রিকা + সাইজ + প্রকাশের তারিখ
    message: { show: true, required: false },
    file: { show: true, required: false },
};

const DEFAULT_DISPLAY: DisplayPage = {
    enabled: true,
    title: "পত্রিকায় ডিসপ্লে বিজ্ঞাপন দিন",
    titleEn: "Place a display ad in the newspaper",
    body: "যে পত্রিকায় বিজ্ঞাপন দিতে চান সেগুলো বেছে নিন, সাইজ ও প্রকাশের তারিখ জানিয়ে নিচের ফর্মটি পূরণ করুন। আমাদের প্রতিনিধি ফোন করে দাম ও বিস্তারিত জানাবেন।",
    bodyEn: "Pick the newspaper, tell us the date and ad size, and fill in the form below. Our representative will contact you to confirm the ad.",
    imageUrl: null,
    imagePublicId: null,
    rateFileName: null,
    rateFilePublicId: null,
    rateFileMimeType: null,
    rateFileResourceType: null,
    fields: DEFAULT_FIELDS,
};

export const getDisplayPage = async (): Promise<DisplayPage> => {
    const row = await prisma.siteSetting.findUnique({ where: { key: "displayAd" } });
    const saved = (row?.value ?? {}) as Partial<DisplayPage>;
    // নতুন ঘর পরে যোগ হলেও default থেকে আসে
    const fields = Object.fromEntries(
        DISPLAY_FIELDS.map((k) => [k, { ...DEFAULT_FIELDS[k], ...(saved.fields?.[k] ?? {}) }]),
    ) as DisplayPage["fields"];
    return { ...DEFAULT_DISPLAY, ...saved, fields };
};

// website-এ যা যায় — ফাইলের ভেতরের id নয়
const publicDisplay = (d: DisplayPage) => ({
    enabled: d.enabled,
    title: d.title,
    titleEn: d.titleEn,
    body: d.body,
    bodyEn: d.bodyEn,
    imageUrl: d.imageUrl,
    hasRateFile: Boolean(d.rateFilePublicId),
    rateFileName: d.rateFileName,
    fields: d.fields,
});

const saveDisplayPage = async (
    payload: DisplayPageInput,
    files: { image?: IFile; rateFile?: IFile },
    user?: IAuthUser,
) => {
    const current = await getDisplayPage();
    const next: DisplayPage = {
        ...current,
        enabled: payload.enabled,
        title: payload.title,
        titleEn: payload.titleEn || null,
        body: payload.body || null,
        bodyEn: payload.bodyEn || null,
        fields: payload.fields,
    };
    const oldImage = current.imagePublicId;
    const oldRate = current.rateFilePublicId
        ? { id: current.rateFilePublicId, type: current.rateFileResourceType }
        : null;
    let dropImage = false;
    let dropRate = false;

    if (files.image) {
        const up = await fileUploader.uploadToCloudinary(files.image, "display-ad");
        next.imageUrl = up.secure_url;
        next.imagePublicId = up.public_id;
        dropImage = Boolean(oldImage);
    } else if (payload.removeImage) {
        next.imageUrl = null;
        next.imagePublicId = null;
        dropImage = Boolean(oldImage);
    }

    if (files.rateFile) {
        const up = await documentUploader.uploadToCloudinary(files.rateFile, "display-ad");
        next.rateFilePublicId = up.public_id;
        next.rateFileResourceType = up.resource_type;
        next.rateFileName = files.rateFile.originalname;
        next.rateFileMimeType = files.rateFile.mimetype;
        dropRate = Boolean(oldRate);
    } else if (payload.removeRateFile) {
        next.rateFilePublicId = null;
        next.rateFileResourceType = null;
        next.rateFileName = null;
        next.rateFileMimeType = null;
        dropRate = Boolean(oldRate);
    }

    await prisma.siteSetting.upsert({
        where: { key: "displayAd" },
        create: { key: "displayAd", value: next, updatedByName: user?.name },
        update: { value: next, updatedByName: user?.name },
    });
    // পুরোনো ফাইল Cloudinary থেকে মোছা (ব্যর্থ হলেও সেভ থেমে থাকে না)
    if (dropImage && oldImage) void fileUploader.deleteFromCloudinary([oldImage]).catch(() => undefined);
    if (dropRate && oldRate) void documentUploader.destroyDocument(oldRate.id, oldRate.type).catch(() => undefined);
    refreshSite();
    return next;
};

// মূল্য তালিকা ডাউনলোড — free Cloudinary-তে PDF-এর public link বন্ধ, তাই অল্প সময়ের signed link
const getRateFileUrl = async () => {
    const d = await getDisplayPage();
    if (!d.enabled || !d.rateFilePublicId) throw ApiError.notFound("Rate list not found");
    return documentUploader.getPrivateFileUrl({
        publicId: d.rateFilePublicId,
        resourceType: d.rateFileResourceType,
        fileName: d.rateFileName,
        mimeType: d.rateFileMimeType,
    });
};

// ---------------- আমাদের বিশেষ মুহূর্ত ----------------

type MomentInput = {
    title: string;
    titleEn?: string | null;
    date: string;
    description: string;
    descriptionEn?: string | null;
    sortOrder?: number;
    isActive?: boolean;
};

const momentOrderFree = async (sortOrder: number, exceptId?: string) => {
    const taken = await prisma.specialMoment.findFirst({
        where: { sortOrder, ...(exceptId ? { id: { not: exceptId } } : {}) },
        select: { title: true },
    });
    if (taken) throw ApiError.conflict(`Order ${sortOrder} is already used by "${taken.title}"`);
};

const createMoment = async (payload: MomentInput, file?: IFile) => {
    if (!file) throw ApiError.badRequest("Image is required");
    const last = await prisma.specialMoment.findFirst({ orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
    const sortOrder = payload.sortOrder ?? (last?.sortOrder ?? 0) + 1;
    await momentOrderFree(sortOrder);
    const up = await fileUploader.uploadToCloudinary(file, "special-moments");
    const created = await prisma.specialMoment.create({
        data: {
            title: payload.title,
            titleEn: payload.titleEn || null,
            date: dhakaDay(payload.date),
            description: payload.description,
            descriptionEn: payload.descriptionEn || null,
            sortOrder,
            isActive: payload.isActive ?? true,
            imageUrl: up.secure_url,
            imagePublicId: up.public_id,
        },
    });
    refreshSite();
    return created;
};

const updateMoment = async (id: string, payload: Partial<MomentInput>, file?: IFile) => {
    const existing = await prisma.specialMoment.findUnique({ where: { id } });
    if (!existing) throw ApiError.notFound("Moment not found");
    if (payload.sortOrder !== undefined && payload.sortOrder !== existing.sortOrder) {
        await momentOrderFree(payload.sortOrder, id);
    }
    let image: { imageUrl: string; imagePublicId: string } | undefined;
    if (file) {
        const up = await fileUploader.uploadToCloudinary(file, "special-moments");
        image = { imageUrl: up.secure_url, imagePublicId: up.public_id };
    }
    const updated = await prisma.specialMoment.update({
        where: { id },
        data: {
            ...payload,
            date: payload.date ? dhakaDay(payload.date) : undefined,
            titleEn: payload.titleEn === undefined ? undefined : payload.titleEn || null,
            descriptionEn: payload.descriptionEn === undefined ? undefined : payload.descriptionEn || null,
            ...image,
        },
    });
    if (image) void fileUploader.deleteFromCloudinary([existing.imagePublicId]).catch(() => undefined);
    refreshSite();
    return updated;
};

const deleteMoment = async (id: string) => {
    const existing = await prisma.specialMoment.findUnique({ where: { id } });
    if (!existing) throw ApiError.notFound("Moment not found");
    await prisma.specialMoment.delete({ where: { id } });
    void fileUploader.deleteFromCloudinary([existing.imagePublicId]).catch(() => undefined);
    refreshSite();
    return existing;
};

// ---------------- public — home, About, FAQ, ডিসপ্লে, বিশেষ মুহূর্ত একটা request-এ ----------------

const momentSelect = {
    id: true,
    title: true,
    titleEn: true,
    date: true,
    description: true,
    descriptionEn: true,
    imageUrl: true,
} as const;

const getPublic = async () => {
    const [clients, faqs, about, display, moments] = await Promise.all([
        prisma.clientLogo.findMany({
            where: { isActive: true },
            orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
            select: { id: true, name: true, imageUrl: true, website: true },
        }),
        prisma.faq.findMany({
            where: { isActive: true },
            orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
            select: { id: true, question: true, questionEn: true, answer: true, answerEn: true },
        }),
        getAbout(),
        getDisplayPage(),
        prisma.specialMoment.findMany({
            where: { isActive: true },
            orderBy: [{ sortOrder: "asc" }, { date: "desc" }],
            select: momentSelect,
        }),
    ]);
    return { clients, faqs, about, display: publicDisplay(display), moments };
};

const getAdmin = async () => {
    const [clients, faqs, about] = await Promise.all([
        prisma.clientLogo.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] }),
        prisma.faq.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] }),
        getAbout(),
    ]);
    const [display, moments] = await Promise.all([
        getDisplayPage(),
        prisma.specialMoment.findMany({ orderBy: [{ sortOrder: "asc" }, { date: "desc" }] }),
    ]);
    return { clients, faqs, about, display: { ...publicDisplay(display), imagePublicId: undefined }, moments };
};

// ---------------- ক্রম — পরের খালি নম্বর, একই হলে আটকায় ----------------

type Kind = "client" | "faq";

const takenOrder = async (kind: Kind, sortOrder: number, exceptId?: string) => {
    const where = { sortOrder, ...(exceptId ? { id: { not: exceptId } } : {}) };
    return kind === "client"
        ? prisma.clientLogo.findFirst({ where, select: { name: true } }).then((r) => r?.name)
        : prisma.faq.findFirst({ where, select: { question: true } }).then((r) => r?.question);
};

const assertOrderFree = async (kind: Kind, sortOrder: number, exceptId?: string) => {
    const name = await takenOrder(kind, sortOrder, exceptId);
    if (name) throw ApiError.conflict(`Order ${sortOrder} is already used by "${name}"`);
};

const nextOrder = async (kind: Kind) => {
    const last =
        kind === "client"
            ? await prisma.clientLogo.findFirst({ orderBy: { sortOrder: "desc" }, select: { sortOrder: true } })
            : await prisma.faq.findFirst({ orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
    return (last?.sortOrder ?? 0) + 1;
};

// ---------------- Client logo ----------------

type ClientInput = { name: string; website?: string | null; sortOrder?: number; isActive?: boolean };

const createClient = async (payload: ClientInput, file?: IFile) => {
    if (!file) throw ApiError.badRequest("Logo image is required");
    const sortOrder = payload.sortOrder ?? (await nextOrder("client"));
    await assertOrderFree("client", sortOrder);
    const uploaded = await fileUploader.uploadToCloudinary(file, CLOUDINARY_FOLDER);
    const created = await prisma.clientLogo.create({
        data: {
            name: payload.name,
            website: payload.website || null,
            sortOrder,
            isActive: payload.isActive ?? true,
            imageUrl: uploaded.secure_url,
            imagePublicId: uploaded.public_id,
        },
    });
    refreshSite();
    return created;
};

const findClient = async (id: string) => {
    const found = await prisma.clientLogo.findUnique({ where: { id } });
    if (!found) throw ApiError.notFound("Client logo not found");
    return found;
};

const updateClient = async (id: string, payload: Partial<ClientInput>, file?: IFile) => {
    const existing = await findClient(id);
    if (payload.sortOrder !== undefined && payload.sortOrder !== existing.sortOrder) {
        await assertOrderFree("client", payload.sortOrder, id);
    }
    let image: { imageUrl: string; imagePublicId: string } | undefined;
    if (file) {
        const uploaded = await fileUploader.uploadToCloudinary(file, CLOUDINARY_FOLDER);
        image = { imageUrl: uploaded.secure_url, imagePublicId: uploaded.public_id };
    }
    const updated = await prisma.clientLogo.update({
        where: { id },
        data: {
            ...payload,
            website: payload.website === undefined ? undefined : payload.website || null,
            ...image,
        },
    });
    // নতুন ছবি বসলে পুরোনোটা Cloudinary থেকে মোছা
    if (image) void fileUploader.deleteFromCloudinary([existing.imagePublicId]).catch(() => undefined);
    refreshSite();
    return updated;
};

const deleteClient = async (id: string) => {
    const existing = await findClient(id);
    await prisma.clientLogo.delete({ where: { id } });
    void fileUploader.deleteFromCloudinary([existing.imagePublicId]).catch(() => undefined);
    refreshSite();
    return existing;
};

// ---------------- FAQ ----------------

type FaqInput = {
    question: string;
    questionEn?: string | null;
    answer: string;
    answerEn?: string | null;
    sortOrder?: number;
    isActive?: boolean;
};

const createFaq = async (payload: FaqInput) => {
    const sortOrder = payload.sortOrder ?? (await nextOrder("faq"));
    await assertOrderFree("faq", sortOrder);
    const created = await prisma.faq.create({
        data: {
            question: payload.question,
            questionEn: payload.questionEn || null,
            answer: payload.answer,
            answerEn: payload.answerEn || null,
            sortOrder,
            isActive: payload.isActive ?? true,
        },
    });
    refreshSite();
    return created;
};

const updateFaq = async (id: string, payload: Partial<FaqInput>) => {
    const existing = await prisma.faq.findUnique({ where: { id } });
    if (!existing) throw ApiError.notFound("FAQ not found");
    if (payload.sortOrder !== undefined && payload.sortOrder !== existing.sortOrder) {
        await assertOrderFree("faq", payload.sortOrder, id);
    }
    const updated = await prisma.faq.update({
        where: { id },
        data: {
            ...payload,
            questionEn: payload.questionEn === undefined ? undefined : payload.questionEn || null,
            answerEn: payload.answerEn === undefined ? undefined : payload.answerEn || null,
        },
    });
    refreshSite();
    return updated;
};

const deleteFaq = async (id: string) => {
    const existing = await prisma.faq.findUnique({ where: { id } });
    if (!existing) throw ApiError.notFound("FAQ not found");
    await prisma.faq.delete({ where: { id } });
    refreshSite();
    return existing;
};

// ---------------- About ----------------

const saveAbout = async (payload: AboutContent, user?: IAuthUser) => {
    await prisma.siteSetting.upsert({
        where: { key: "about" },
        create: { key: "about", value: payload, updatedByName: user?.name },
        update: { value: payload, updatedByName: user?.name },
    });
    refreshSite();
    return getAbout();
};

export const siteService = {
    getPublic,
    getAdmin,
    createClient,
    updateClient,
    deleteClient,
    createFaq,
    updateFaq,
    deleteFaq,
    saveAbout,
    saveDisplayPage,
    getRateFileUrl,
    createMoment,
    updateMoment,
    deleteMoment,
};
