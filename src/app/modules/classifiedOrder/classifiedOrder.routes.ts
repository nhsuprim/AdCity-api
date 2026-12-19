import express, { NextFunction, Request, Response } from "express";
import { classifiedOrderController } from "./classifiedOrder.controllers";
import { classifiedOrderValidation } from "./classifiedOrder.validation";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { validateRequest } from "../../middlewares/validateRequest";
import { orderLimiter } from "../../middlewares/rateLimiter";
import { documentUploader } from "../../helpers/fileUploaders";

const router = express.Router();

// ---- Public ----

// multipart/form-data: data = JSON string, file = pdf/jpg/png/doc (ঐচ্ছিক, সর্বোচ্চ 10MB)
router.post(
    "/",
    orderLimiter,
    documentUploader.upload.single("file"),
    (req: Request, res: Response, next: NextFunction) => {
        try {
            req.body = classifiedOrderValidation.createOrder.parse(JSON.parse(req.body.data ?? "{}"));
            return classifiedOrderController.createOrder(req, res, next);
        } catch (error) {
            next(error);
        }
    },
);

// শুধু অর্ডার নম্বর দিয়ে অবস্থা দেখা (নাম/ফোন আংশিক লুকানো)
router.post(
    "/track",
    orderLimiter,
    validateRequest(classifiedOrderValidation.trackOrder),
    classifiedOrderController.trackOrder,
);

// বিকাশ Transaction ID জমা
router.post(
    "/pay",
    orderLimiter,
    validateRequest(classifiedOrderValidation.submitPayment),
    classifiedOrderController.submitPayment,
);

// ---- Admin ----
// নির্দিষ্ট পাথ "/admin/:id"-এর উপরে
router.get("/admin/stats", authenticate, authorize("CLASSIFIED_ORDER_VIEW"), classifiedOrderController.getOrderStats);

// Admin নিজে অর্ডার দেয় — multipart: data = JSON, file = ঐচ্ছিক
router.post(
    "/admin",
    authenticate,
    authorize("CLASSIFIED_ORDER_CREATE"),
    documentUploader.upload.single("file"),
    (req: Request, res: Response, next: NextFunction) => {
        try {
            req.body = classifiedOrderValidation.adminCreateOrder.parse(JSON.parse(req.body.data ?? "{}"));
            return classifiedOrderController.adminCreateOrder(req, res, next);
        } catch (error) {
            next(error);
        }
    },
);

// Recycle Bin-এর তালিকা ("/admin/:id"-এর উপরে রাখতে হবে)
router.get(
    "/admin/recycle-bin",
    authenticate,
    authorize("CLASSIFIED_ORDER_VIEW"),
    classifiedOrderController.getRecycleBin,
);

router.get("/admin", authenticate, authorize("CLASSIFIED_ORDER_VIEW"), classifiedOrderController.getAllOrders);

// সংযুক্ত ফাইলের signed link (PDF / Word)
router.get(
    "/admin/:id/file",
    authenticate,
    authorize("CLASSIFIED_ORDER_VIEW"),
    classifiedOrderController.getOrderFileUrl,
);

// ফাইল Recycle Bin-এ পাঠানো
router.delete(
    "/admin/:id/file",
    authenticate,
    authorize("CLASSIFIED_ORDER_FILE_DELETE"),
    classifiedOrderController.deleteOrderFile,
);

// Recycle Bin থেকে ফেরত
router.post(
    "/admin/:id/file/restore",
    authenticate,
    authorize("CLASSIFIED_ORDER_FILE_DELETE"),
    classifiedOrderController.restoreOrderFile,
);

// এখনই স্থায়ীভাবে মোছা
router.delete(
    "/admin/:id/file/permanent",
    authenticate,
    authorize("CLASSIFIED_ORDER_FILE_DELETE"),
    classifiedOrderController.purgeOrderFileNow,
);

router.get("/admin/:id", authenticate, authorize("CLASSIFIED_ORDER_VIEW"), classifiedOrderController.getOrderById);

router.patch(
    "/admin/:id",
    authenticate,
    authorize("CLASSIFIED_ORDER_UPDATE"),
    validateRequest(classifiedOrderValidation.updateOrder),
    classifiedOrderController.updateOrder,
);

export const classifiedOrderRoutes = router;
