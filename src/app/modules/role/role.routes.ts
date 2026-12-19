import express from "express";
import { roleController } from "./role.controllers";
import { roleValidation } from "./role.validation";
import { authenticate, clearAuthCacheOnWrite } from "../../middlewares/authenticate";
import { authorize, authorizeAny } from "../../middlewares/authorize";
import { validateRequest } from "../../middlewares/validateRequest";

const router = express.Router();

// user / role / password বদলালে login cache মুছে যায়
router.use(clearAuthCacheOnWrite);

router.use(authenticate);

// নির্দিষ্ট পাথ "/:id"-এর উপরে
router.get("/permissions", authorize("ROLE_VIEW"), roleController.getAllPermissions);

router.get("/options", authorizeAny("ROLE_VIEW", "STAFF_CREATE", "STAFF_UPDATE"), roleController.getRoleOptions);

router.get("/", authorize("ROLE_VIEW"), roleController.getAllRoles);
router.get("/:id", authorize("ROLE_VIEW"), roleController.getRoleById);

router.post("/", authorize("ROLE_CREATE"), validateRequest(roleValidation.createRole), roleController.createRole);

router.patch("/:id", authorize("ROLE_UPDATE"), validateRequest(roleValidation.updateRole), roleController.updateRole);

router.delete("/:id", authorize("ROLE_DELETE"), roleController.deleteRole);

export const roleRoutes = router;
