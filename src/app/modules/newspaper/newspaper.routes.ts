import express from "express";
import { newspaperController } from "./newspaper.controllers";
import { newspaperValidation } from "./newspaper.validation";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { validateRequest } from "../../middlewares/validateRequest";

const router = express.Router();

// ---- Public ----
// নির্দিষ্ট পাথ "/:id"-এর উপরে থাকতে হবে
router.get("/", newspaperController.getPublicNewspapers);

// ---- Admin ----
router.get("/admin/all", authenticate, authorize("NEWSPAPER_VIEW"), newspaperController.getAllNewspapers);

router.get("/:id", authenticate, authorize("NEWSPAPER_VIEW"), newspaperController.getNewspaperById);

router.post(
    "/",
    authenticate,
    authorize("NEWSPAPER_CREATE"),
    validateRequest(newspaperValidation.addNewspaper),
    newspaperController.addNewspaper,
);

router.patch(
    "/:id/status",
    authenticate,
    authorize("NEWSPAPER_UPDATE"),
    validateRequest(newspaperValidation.updateStatus),
    newspaperController.updateStatus,
);

router.patch(
    "/:id",
    authenticate,
    authorize("NEWSPAPER_UPDATE"),
    validateRequest(newspaperValidation.updateNewspaper),
    newspaperController.updateNewspaper,
);

router.delete("/:id", authenticate, authorize("NEWSPAPER_DELETE"), newspaperController.deleteNewspaper);

export const newspaperRoutes = router;
