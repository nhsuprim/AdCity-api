import express from "express";
import { userController } from "./user.controllers";
import { userValidation } from "./user.validation";
import { authenticate, clearAuthCacheOnWrite } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { validateRequest } from "../../middlewares/validateRequest";

const router = express.Router();

// user / role / password বদলালে login cache মুছে যায়
router.use(clearAuthCacheOnWrite);

router.use(authenticate);

// নির্দিষ্ট পাথ "/:id"-এর উপরে
router.get("/stats", authorize("DASHBOARD_VIEW"), userController.getStats);

router.get("/", authorize("STAFF_VIEW"), userController.getAllStaff);
router.get("/:id", authorize("STAFF_VIEW"), userController.getStaffById);

router.post("/", authorize("STAFF_CREATE"), validateRequest(userValidation.createStaff), userController.createStaff);

router.patch(
    "/:id",
    authorize("STAFF_UPDATE"),
    validateRequest(userValidation.updateStaff),
    userController.updateStaff,
);

router.patch(
    "/:id/status",
    authorize("STAFF_UPDATE"),
    validateRequest(userValidation.updateStatus),
    userController.updateStatus,
);

router.patch(
    "/:id/reset-password",
    authorize("STAFF_UPDATE"),
    validateRequest(userValidation.resetStaffPassword),
    userController.resetStaffPassword,
);

router.delete("/:id", authorize("STAFF_DELETE"), userController.deleteStaff);

export const userRoutes = router;
