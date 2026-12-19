import { adOrderService } from "./adOrder.services";
import { sendSuccess } from "../../helpers/ApiResponse";
import express from "express";
import { adOrderController } from "./adOrder.controllers";
import { adOrderValidation } from "./adOrder.validation";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { validateRequest } from "../../middlewares/validateRequest";

const router = express.Router();

// পুরো module শুধু admin panel-এর জন্য
router.use(authenticate);

// নির্দিষ্ট পাথ "/:id"-এর উপরে থাকতে হবে
router.get("/overview", authorize("AD_ORDER_VIEW"), adOrderController.getOverview);

// Module (Highcourt, Bank…) — দেখা: অর্ডার দেখার permission; তৈরি/বদল/মোছা: Module পরিচালনা permission
router.get("/modules", authorize("AD_ORDER_VIEW"), adOrderController.getModules);
router.get("/modules/:id", authorize("AD_ORDER_VIEW"), adOrderController.getModuleById);
router.post(
    "/modules",
    authorize("AD_ORDER_MODULE_MANAGE"),
    validateRequest(adOrderValidation.createModule),
    adOrderController.createModule,
);
router.patch(
    "/modules/:id",
    authorize("AD_ORDER_MODULE_MANAGE"),
    validateRequest(adOrderValidation.updateModule),
    adOrderController.updateModule,
);
router.delete("/modules/:id", authorize("AD_ORDER_MODULE_MANAGE"), adOrderController.deleteModule);

router.get("/summary", authorize("AD_ORDER_VIEW"), adOrderController.getSummary);
router.get("/report", authorize("AD_ORDER_VIEW"), adOrderController.getReport);
router.get("/form-options", authorize("AD_ORDER_VIEW"), adOrderController.getFormOptions);

router.get("/", authorize("AD_ORDER_VIEW"), adOrderController.getAllAdOrders);
router.get("/:id", authorize("AD_ORDER_VIEW"), adOrderController.getAdOrderById);
router.post(
    "/",
    authorize("AD_ORDER_CREATE"),
    validateRequest(adOrderValidation.createAdOrder),
    adOrderController.createAdOrder,
);

router.patch(
    "/:id",
    authorize("AD_ORDER_UPDATE"),
    validateRequest(adOrderValidation.updateAdOrder),
    adOrderController.updateAdOrder,
);

router.delete("/:id", authorize("AD_ORDER_DELETE"), adOrderController.deleteAdOrder);

export const adOrderRoutes = router;
