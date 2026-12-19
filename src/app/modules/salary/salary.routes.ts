import express from "express";
import { salaryController } from "./salary.controllers";
import { salaryValidation } from "./salary.validation";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { validateRequest } from "../../middlewares/validateRequest";

const router = express.Router();

// দেখা: SALARY_VIEW — কর্মচারী, বেতন, advance বসানো/দেওয়া: SALARY_MANAGE
router.use(authenticate);

router.get("/sheet", authorize("SALARY_VIEW"), salaryController.getSheet);

router.get("/employees", authorize("SALARY_VIEW"), salaryController.getEmployees);
router.get("/staff-options", authorize("SALARY_MANAGE"), salaryController.getStaffOptions);
router.get("/employees/:id", authorize("SALARY_VIEW"), salaryController.getEmployeeDetail);
router.post(
    "/employees",
    authorize("SALARY_MANAGE"),
    validateRequest(salaryValidation.createEmployee),
    salaryController.createEmployee,
);
router.patch(
    "/employees/:id",
    authorize("SALARY_MANAGE"),
    validateRequest(salaryValidation.updateEmployee),
    salaryController.updateEmployee,
);
router.delete("/employees/:id", authorize("SALARY_MANAGE"), salaryController.deleteEmployee);

router.put(
    "/employees/:id/months/:month",
    authorize("SALARY_MANAGE"),
    validateRequest(salaryValidation.record),
    salaryController.saveRecord,
);
router.post(
    "/employees/:id/months/:month/pay",
    authorize("SALARY_MANAGE"),
    validateRequest(salaryValidation.pay),
    salaryController.pay,
);
router.get("/employees/:id/months/:month/payments", authorize("SALARY_VIEW"), salaryController.getRecordPayments);
router.delete("/payments/:paymentId", authorize("SALARY_MANAGE"), salaryController.deletePayment);

router.post(
    "/employees/:id/advances",
    authorize("SALARY_MANAGE"),
    validateRequest(salaryValidation.advance),
    salaryController.addAdvance,
);
router.delete("/advances/:advanceId", authorize("SALARY_MANAGE"), salaryController.deleteAdvance);

export const salaryRoutes = router;
