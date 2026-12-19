import express, { NextFunction, Request, Response } from "express";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../../config/db";
import { ApiError } from "../../helpers/ApiError";
import { sendSuccess } from "../../helpers/ApiResponse";
import { documentUploader } from "../../helpers/fileUploaders";
import { dhakaDay } from "../../helpers/dhaka";
import { orderLimiter } from "../../middlewares/rateLimiter";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { validateRequest } from "../../middlewares/validateRequest";
import { IFile } from "../../interface/file";
import { generateOrderNumber } from "../../utils/orderNumber";
import { getDisplayPage } from "../site/site.services";
import { notificationService } from "../notification/notification.services";

// ওয়েবসাইটের "ডিসপ্লে অর্ডার" — Business Order থেকে আলাদা
const router = express.Router();
const text = (max: number) => z.string().trim().max(max).optional().nullable();
const objectId = /^[a-f\d]{24}$/i;

const createSchema = z.object({
    name: z.string({ required_error: "Name is required" }).trim().min(1, "Name is required").max(100),
    phone: z
        .string({ required_error: "Phone is required" })
        .trim()
        .regex(/^(?:\+?88)?01[3-9]\d{8}$/, "Enter a valid Bangladeshi phone number"),
    organization: text(150),
    address: text(300),
    items: z
        .array(
            z.object({
                newspaperId: z.string().regex(objectId, "Select a newspaper"),
                size: text(80),
                publishDate: z
                    .string()
                    .regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date")
                    .optional()
                    .nullable(),
            }),
        )
        .max(10, "Too many newspapers")
        .default([]),
    message: text(2000),
});

const updateSchema = z.object({
    status: z.enum(["NEW", "CONTACTED", "CONFIRMED", "CANCELLED"]).optional(),
    adminNote: z.string().trim().max(2000).optional().nullable(),
});

const LABEL: Record<string, string> = {
    organization: "Organization",
    address: "Address",
    papers: "Newspaper",
    message: "Message",
    file: "File",
};

const wrap =
    (fn: (req: Request, res: Response) => Promise<unknown>) =>
    async (req: Request, res: Response, next: NextFunction) => {
        try {
            await fn(req, res);
        } catch (error) {
            next(error);
        }
    };

// ---------------- website থেকে জমা ----------------
router.post(
    "/",
    orderLimiter,
    documentUploader.upload.single("file"),
    wrap(async (req, res) => {
        const page = await getDisplayPage();
        if (!page.enabled) throw ApiError.notFound("Display ads are not available right now");
        const body = createSchema.parse(JSON.parse(req.body?.data ?? "{}"));
        const file = req.file as IFile | undefined;

        // admin যেগুলো লুকিয়েছে সেগুলো নেওয়া হয় না; বাধ্যতামূলকগুলো লাগবেই
        const show = (k: keyof typeof page.fields) => page.fields[k].show;
        const given: Record<string, unknown> = {
            organization: body.organization,
            address: body.address,
            papers: body.items.length ? body.items : null,
            message: body.message,
            file,
        };
        for (const [key, rule] of Object.entries(page.fields)) {
            if (rule.show && rule.required && !given[key]) throw ApiError.badRequest(`${LABEL[key]} is required`);
        }

        const rows = show("papers") ? body.items : [];
        const ids = [...new Set(rows.map((i) => i.newspaperId))];
        const papers = ids.length
            ? await prisma.newspaper.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })
            : [];
        if (papers.length !== ids.length) throw ApiError.badRequest("Newspaper not found");
        const nameOf = new Map(papers.map((p) => [p.id, p.name]));
        const items = rows.map((i) => ({
            newspaperId: i.newspaperId,
            newspaperName: nameOf.get(i.newspaperId) as string,
            size: i.size || null,
            publishDate: i.publishDate ? dhakaDay(i.publishDate) : null,
        }));

        const uploaded =
            file && show("file") ? await documentUploader.uploadToCloudinary(file, "display-orders") : null;

        const data = {
            name: body.name,
            phone: body.phone,
            organization: show("organization") ? body.organization || null : null,
            address: show("address") ? body.address || null : null,
            message: show("message") ? body.message || null : null,
            items,
            newspaperIds: ids,
            newspaperName: [...new Set(items.map((i) => i.newspaperName))].join(", ") || null,
            ...(uploaded && file
                ? {
                      fileUrl: uploaded.secure_url,
                      filePublicId: uploaded.public_id,
                      fileName: file.originalname,
                      fileMimeType: file.mimetype,
                      fileResourceType: uploaded.resource_type,
                  }
                : {}),
        };

        // একই নম্বর হলে আবার চেষ্টা
        let created;
        for (let i = 0; ; i++) {
            try {
                created = await prisma.displayAdRequest.create({
                    data: { ...data, requestNumber: generateOrderNumber("DA") },
                });
                break;
            } catch (error) {
                const dup = error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
                if (!dup || i >= 4) throw error;
            }
        }
        void notificationService.displayRequestCreated(created);
        return sendSuccess(res, 201, {
            message: "Your order has been submitted successfully",
            data: { requestNumber: created.requestNumber },
        });
    }),
);

// ---------------- admin ----------------
router.use(authenticate);

const STATUSES = ["NEW", "CONTACTED", "CONFIRMED", "CANCELLED"] as const;

const findOne = async (id: string) => {
    if (!objectId.test(id)) throw ApiError.notFound("Display order not found");
    const r = await prisma.displayAdRequest.findUnique({ where: { id } });
    if (!r) throw ApiError.notFound("Display order not found");
    return r;
};
const publicView = ({ filePublicId: _p, fileUrl: _u, ...r }: Awaited<ReturnType<typeof findOne>>) => r;

router.get(
    "/",
    authorize("DISPLAY_ORDER_VIEW"),
    wrap(async (req, res) => {
        const q = req.query as Record<string, string | undefined>;
        const page = Math.max(1, Number(q.page) || 1);
        const limit = Math.min(100, Math.max(1, Number(q.limit) || 20));
        const base: Prisma.DisplayAdRequestWhereInput = {};
        const search = q.search?.trim();
        if (search) {
            base.OR = [
                { requestNumber: { contains: search, mode: "insensitive" } },
                { name: { contains: search, mode: "insensitive" } },
                { organization: { contains: search, mode: "insensitive" } },
                { phone: { contains: search } },
                { newspaperName: { contains: search, mode: "insensitive" } },
            ];
        }
        const where: Prisma.DisplayAdRequestWhereInput = { ...base };
        if (q.status && (STATUSES as readonly string[]).includes(q.status))
            where.status = q.status as (typeof STATUSES)[number];
        const [items, total, groups] = await Promise.all([
            prisma.displayAdRequest.findMany({
                where,
                orderBy: { createdAt: "desc" },
                skip: (page - 1) * limit,
                take: limit,
            }),
            prisma.displayAdRequest.count({ where }),
            prisma.displayAdRequest.groupBy({ by: ["status"], where: base, _count: { _all: true } }),
        ]);
        const byStatus = Object.fromEntries(groups.map((g) => [g.status, g._count._all]));
        return sendSuccess(res, 200, {
            message: "Display orders retrieved",
            data: items.map(publicView),
            meta: { page, limit, total, totalPages: Math.ceil(total / limit), byStatus },
        });
    }),
);

router.get(
    "/:id",
    authorize("DISPLAY_ORDER_VIEW"),
    wrap(async (req, res) =>
        sendSuccess(res, 200, { message: "Display order retrieved", data: publicView(await findOne(req.params.id)) }),
    ),
);

// ডিজাইন ফাইল — ১০ মিনিটের signed link
router.get(
    "/:id/file",
    authorize("DISPLAY_ORDER_VIEW"),
    wrap(async (req, res) => {
        const r = await findOne(req.params.id);
        if (!r.filePublicId) throw ApiError.notFound("No file attached");
        const url = documentUploader.getPrivateFileUrl({
            publicId: r.filePublicId,
            resourceType: r.fileResourceType,
            fileName: r.fileName,
            mimeType: r.fileMimeType,
        });
        return sendSuccess(res, 200, { message: "File link created", data: { url, fileName: r.fileName } });
    }),
);

router.patch(
    "/:id",
    authorize("DISPLAY_ORDER_UPDATE"),
    validateRequest(updateSchema),
    wrap(async (req, res) => {
        await findOne(req.params.id);
        const body = req.body as z.infer<typeof updateSchema>;
        const updated = await prisma.displayAdRequest.update({
            where: { id: req.params.id },
            data: {
                ...(body.status ? { status: body.status } : {}),
                ...(body.adminNote !== undefined ? { adminNote: body.adminNote || null } : {}),
                updatedByName: req.user?.name ?? null,
            },
        });
        return sendSuccess(res, 200, { message: "Display order updated", data: publicView(updated) });
    }),
);

router.delete(
    "/:id",
    authorize("DISPLAY_ORDER_DELETE"),
    wrap(async (req, res) => {
        const r = await findOne(req.params.id);
        if (r.filePublicId) {
            await documentUploader.destroyDocument(r.filePublicId, r.fileResourceType).catch(() => undefined);
        }
        await prisma.displayAdRequest.delete({ where: { id: r.id } });
        await prisma.notification.deleteMany({ where: { type: "DISPLAY_REQUEST_NEW", refId: r.id } });
        return sendSuccess(res, 200, { message: "Display order deleted", data: null });
    }),
);

export const displayRequestRoutes = router;
