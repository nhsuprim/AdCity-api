import express, { NextFunction, Request, Response } from "express";
import { siteService } from "./site.services";
import { siteValidation } from "./site.validation";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { validateRequest } from "../../middlewares/validateRequest";
import { documentUploader, fileUploader } from "../../helpers/fileUploaders";
import { sendSuccess } from "../../helpers/ApiResponse";
import { IFile } from "../../interface/file";
import { IAuthUser } from "../../interface/auth";
import { ApiError } from "../../helpers/ApiError";

type AuthRequest = Request & { user?: IAuthUser };

const router = express.Router();

const handle =
    (message: string, fn: (req: AuthRequest) => Promise<unknown>, status = 200) =>
    async (req: AuthRequest, res: Response, next: NextFunction) => {
        try {
            return sendSuccess(res, status, { message, data: await fn(req) });
        } catch (error) {
            next(error);
        }
    };

// multipart: data = JSON, image = file — JSON আগে যাচাই
const parseData =
    (schema: { parse: (v: unknown) => unknown }) => (req: Request, _res: Response, next: NextFunction) => {
        try {
            req.body = schema.parse(JSON.parse(req.body?.data ?? "{}"));
            next();
        } catch (error) {
            next(error);
        }
    };

// ---- public (login লাগে না) — home, About, FAQ ----
router.get(
    "/public",
    handle("Site content retrieved successfully", () => siteService.getPublic()),
);

// মূল্য তালিকা ডাউনলোড — অল্প সময়ের signed link-এ পাঠিয়ে দেয়
router.get("/display/rate-file", async (_req: Request, res: Response, next: NextFunction) => {
    try {
        res.redirect(302, await siteService.getRateFileUrl());
    } catch (error) {
        next(error);
    }
});

// ---- admin ----
router.use(authenticate, authorize("WEBSITE_MANAGE"));

// ডিসপ্লে পাতা — data = JSON, image = বড় ছবি, rateFile = মূল্য তালিকা (PDF / ছবি)
router.put(
    "/display",
    documentUploader.upload.fields([
        { name: "image", maxCount: 1 },
        { name: "rateFile", maxCount: 1 },
    ]),
    parseData(siteValidation.displayPage),
    (req: AuthRequest, res: Response, next: NextFunction) => {
        const files = (req.files ?? {}) as Record<string, IFile[]>;
        const image = files.image?.[0];
        if (image && !image.mimetype.startsWith("image/")) {
            return next(ApiError.badRequest("The big picture must be an image (JPG, PNG, WEBP)"));
        }
        if (image && image.size > 5 * 1024 * 1024) return next(ApiError.badRequest("Image must be 5MB or smaller"));
        return handle("Display ad page saved successfully", () =>
            siteService.saveDisplayPage(req.body, { image, rateFile: files.rateFile?.[0] }, req.user),
        )(req, res, next);
    },
);

// বিশেষ মুহূর্ত
router.post(
    "/moments",
    fileUploader.upload.single("image"),
    parseData(siteValidation.createMoment),
    handle(
        "Moment added successfully",
        (req) => siteService.createMoment(req.body, req.file as IFile | undefined),
        201,
    ),
);
router.patch(
    "/moments/:id",
    fileUploader.upload.single("image"),
    parseData(siteValidation.updateMoment),
    handle("Moment updated successfully", (req) =>
        siteService.updateMoment(req.params.id, req.body, req.file as IFile | undefined),
    ),
);
router.delete(
    "/moments/:id",
    handle("Moment deleted successfully", (req) => siteService.deleteMoment(req.params.id)),
);

router.get(
    "/admin",
    handle("Site content retrieved successfully", () => siteService.getAdmin()),
);

router.post(
    "/clients",
    fileUploader.upload.single("image"),
    parseData(siteValidation.createClient),
    handle(
        "Client logo added successfully",
        (req) => siteService.createClient(req.body, req.file as IFile | undefined),
        201,
    ),
);
router.patch(
    "/clients/:id",
    fileUploader.upload.single("image"),
    parseData(siteValidation.updateClient),
    handle("Client logo updated successfully", (req) =>
        siteService.updateClient(req.params.id, req.body, req.file as IFile | undefined),
    ),
);
router.delete(
    "/clients/:id",
    handle("Client logo deleted successfully", (req) => siteService.deleteClient(req.params.id)),
);

router.post(
    "/faqs",
    validateRequest(siteValidation.createFaq),
    handle("FAQ added successfully", (req) => siteService.createFaq(req.body), 201),
);
router.patch(
    "/faqs/:id",
    validateRequest(siteValidation.updateFaq),
    handle("FAQ updated successfully", (req) => siteService.updateFaq(req.params.id, req.body)),
);
router.delete(
    "/faqs/:id",
    handle("FAQ deleted successfully", (req) => siteService.deleteFaq(req.params.id)),
);

router.put(
    "/about",
    validateRequest(siteValidation.about),
    handle("About page saved successfully", (req) => siteService.saveAbout(req.body, req.user)),
);

export const siteRoutes = router;
