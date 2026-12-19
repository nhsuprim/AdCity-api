import express, { NextFunction, Request, Response } from "express";
import { sampleAdController } from "./sampleAd.controllers";
import { sampleAdValidation } from "./sampleAd.validation";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { validateRequest } from "../../middlewares/validateRequest";
import { fileUploader } from "../../helpers/fileUploaders";

const router = express.Router();

// ---- Public GET ----
// নির্দিষ্ট পাথ "/:id"-এর উপরে থাকতে হবে
router.get("/", sampleAdController.getPublicSampleAds);
router.get("/slug/:slug", sampleAdController.getPublicSampleAdBySlug);

// ---- Admin ----
router.get("/admin/all", authenticate, authorize("SAMPLE_AD_VIEW"), sampleAdController.getAllSampleAds);

router.get("/:id", authenticate, authorize("SAMPLE_AD_VIEW"), sampleAdController.getSampleAdById);

// multipart/form-data: data = JSON string, image = file (optional)
router.post(
    "/",
    authenticate,
    authorize("SAMPLE_AD_CREATE"),
    fileUploader.upload.single("image"),
    (req: Request, res: Response, next: NextFunction) => {
        try {
            req.body = sampleAdValidation.addSampleAd.parse(JSON.parse(req.body.data));
            return sampleAdController.addSampleAd(req, res, next);
        } catch (error) {
            next(error);
        }
    },
);

router.patch(
    "/:id",
    authenticate,
    authorize("SAMPLE_AD_UPDATE"),
    fileUploader.upload.single("image"),
    (req: Request, res: Response, next: NextFunction) => {
        try {
            req.body = sampleAdValidation.updateSampleAd.parse(JSON.parse(req.body.data));
            return sampleAdController.updateSampleAd(req, res, next);
        } catch (error) {
            next(error);
        }
    },
);

router.patch(
    "/:id/status",
    authenticate,
    authorize("SAMPLE_AD_UPDATE"),
    validateRequest(sampleAdValidation.updateStatus),
    sampleAdController.updateStatus,
);

router.delete("/:id", authenticate, authorize("SAMPLE_AD_DELETE"), sampleAdController.deleteSampleAd);

export const sampleAdRoutes = router;
