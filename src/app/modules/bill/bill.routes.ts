import express, { NextFunction, Request, Response } from "express";
import { billService } from "./bill.services";
import { billValidation } from "./bill.validation";
import { authenticate } from "../../middlewares/authenticate";
import { authorize, authorizeAny } from "../../middlewares/authorize";
import { validateRequest } from "../../middlewares/validateRequest";
import { fileUploader } from "../../helpers/fileUploaders";
import { sendSuccess } from "../../helpers/ApiResponse";
import { IAuthUser } from "../../interface/auth";
import { IFile } from "../../interface/file";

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

const parseData =
    (schema: { parse: (v: unknown) => unknown }) => (req: Request, _res: Response, next: NextFunction) => {
        try {
            req.body = schema.parse(JSON.parse(req.body?.data ?? "{}"));
            next();
        } catch (error) {
            next(error);
        }
    };

router.use(authenticate);

const SETUP = authorize("BILL_SETUP");
const MANAGE = authorize("BILL_MANAGE");
const VIEW_ALL = authorize("BILL_VIEW_ALL");
// সব bill দেখা — Super Admin বা "BILL_VIEW_ALL" permission
const seesAll = (req: Request) =>
    req.user?.type === "SUPER_ADMIN" || Boolean(req.user?.permissions.includes("BILL_VIEW_ALL"));
const EITHER = authorizeAny("BILL_MANAGE", "BILL_SETUP");

// সেটআপ — captions, pages, রেট, প্রতিষ্ঠান, VAT/AIT
router.get(
    "/setup",
    EITHER,
    handle("Bill setup retrieved", () => billService.getSetup()),
);
router.put(
    "/settings",
    SETUP,
    validateRequest(billValidation.settings),
    handle("Bill settings saved", (req) => billService.saveSettings(req.body, req.user)),
);
router.put(
    "/rates",
    SETUP,
    validateRequest(billValidation.rates),
    handle("Rates saved successfully", (req) => billService.saveRates(req.body)),
);

// Caption / পাতা — bill লেখার সময়ও "＋ নতুন" দেওয়া যায়
router.post(
    "/captions",
    EITHER,
    validateRequest(billValidation.nameOnly),
    handle("Caption added", (req) => billService.createCaption(req.body.name), 201),
);
router.patch(
    "/captions/:id",
    SETUP,
    validateRequest(billValidation.nameOnly),
    handle("Caption updated", (req) => billService.updateCaption(req.params.id, req.body.name)),
);
router.delete(
    "/captions/:id",
    SETUP,
    handle("Caption deleted", (req) => billService.deleteCaption(req.params.id)),
);
router.post(
    "/pages",
    EITHER,
    validateRequest(billValidation.nameOnly),
    handle("Page added", (req) => billService.createPage(req.body.name), 201),
);
router.patch(
    "/pages/:id",
    SETUP,
    validateRequest(billValidation.nameOnly),
    handle("Page updated", (req) => billService.updatePage(req.params.id, req.body.name)),
);
router.delete(
    "/pages/:id",
    SETUP,
    handle("Page deleted", (req) => billService.deletePage(req.params.id)),
);

// প্রতিষ্ঠান — data = JSON, pad = প্যাডের ছবি
router.post(
    "/companies",
    SETUP,
    fileUploader.upload.single("pad"),
    parseData(billValidation.company),
    handle("Company added", (req) => billService.createCompany(req.body, req.file as IFile | undefined), 201),
);
router.patch(
    "/companies/:id",
    SETUP,
    fileUploader.upload.single("pad"),
    parseData(billValidation.companyUpdate),
    handle("Company updated", (req) =>
        billService.updateCompany(req.params.id, req.body, req.file as IFile | undefined),
    ),
);
router.delete(
    "/companies/:id",
    SETUP,
    handle("Company deleted", (req) => billService.deleteCompany(req.params.id)),
);

// Bill
router.get("/", MANAGE, async (req, res, next) => {
    try {
        const { items, meta } = await billService.listBills(req.query as Record<string, string>, seesAll(req));
        return sendSuccess(res, 200, { message: "Bills retrieved", data: items, meta });
    } catch (error) {
        next(error);
    }
});
// একই client-এর আগের bill-এর প্রতিষ্ঠান / VAT / AIT
router.get(
    "/last-for-client",
    MANAGE,
    handle("Last bill retrieved", (req) => billService.lastForClient(String(req.query.client ?? ""))),
);
router.post(
    "/",
    MANAGE,
    validateRequest(billValidation.createBill),
    handle("Bill created successfully", (req) => billService.createBill(req.body, req.user), 201),
);
router.get(
    "/:id",
    MANAGE,
    handle("Bill retrieved", (req) => billService.getBill(req.params.id)),
);
router.patch(
    "/:id",
    MANAGE,
    validateRequest(billValidation.updateBill),
    handle("Bill updated successfully", (req) => billService.updateBill(req.params.id, req.body, req.user)),
);
router.delete(
    "/:id",
    VIEW_ALL,
    handle("Bill deleted", (req) => billService.deleteBill(req.params.id)),
);

export const billRoutes = router;
