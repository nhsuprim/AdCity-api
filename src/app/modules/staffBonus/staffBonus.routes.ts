import express from "express";
import { staffBonusController } from "./staffBonus.controllers";
import { staffBonusValidation } from "./staffBonus.validation";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { validateRequest } from "../../middlewares/validateRequest";

const router = express.Router();

// দেখা: STAFF_BONUS_VIEW — বসানো / টাকা দেওয়া / মোছা: STAFF_BONUS_MANAGE
router.use(authenticate);

router.get("/summary", authorize("STAFF_BONUS_VIEW"), staffBonusController.getSummary);
router.get("/staff/:staffId", authorize("STAFF_BONUS_VIEW"), staffBonusController.getStaffBonus);
router.post(
    "/staff/:staffId/settle",
    authorize("STAFF_BONUS_MANAGE"),
    validateRequest(staffBonusValidation.settle),
    staffBonusController.settleStaff,
);

router.get("/orders/:orderId", authorize("STAFF_BONUS_VIEW"), staffBonusController.getOrderBonus);
router.put(
    "/orders/:orderId",
    authorize("STAFF_BONUS_MANAGE"),
    validateRequest(staffBonusValidation.setBonus),
    staffBonusController.setOrderBonus,
);
router.post(
    "/orders/:orderId/payments",
    authorize("STAFF_BONUS_MANAGE"),
    validateRequest(staffBonusValidation.addPayment),
    staffBonusController.addPayment,
);
router.delete("/payments/:paymentId", authorize("STAFF_BONUS_MANAGE"), staffBonusController.deletePayment);

export const staffBonusRoutes = router;
