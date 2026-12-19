import express from "express";
import { expenseController } from "./expense.controllers";
import { expenseValidation } from "./expense.validation";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { validateRequest } from "../../middlewares/validateRequest";

const router = express.Router();

// দেখা: EXPENSE_VIEW — লেখা / বদল / মোছা / ধরন: EXPENSE_MANAGE
router.use(authenticate);

router.get("/summary", authorize("EXPENSE_VIEW"), expenseController.getSummary);
router.get("/report", authorize("EXPENSE_VIEW"), expenseController.getReport);

router.get("/categories", authorize("EXPENSE_VIEW"), expenseController.getCategories);
router.post(
    "/categories",
    authorize("EXPENSE_MANAGE"),
    validateRequest(expenseValidation.createCategory),
    expenseController.createCategory,
);
router.patch(
    "/categories/:id",
    authorize("EXPENSE_MANAGE"),
    validateRequest(expenseValidation.updateCategory),
    expenseController.updateCategory,
);
router.delete("/categories/:id", authorize("EXPENSE_MANAGE"), expenseController.deleteCategory);

router.get("/", authorize("EXPENSE_VIEW"), expenseController.getExpenses);
router.post(
    "/",
    authorize("EXPENSE_MANAGE"),
    validateRequest(expenseValidation.createExpense),
    expenseController.createExpense,
);
router.patch(
    "/:id",
    authorize("EXPENSE_MANAGE"),
    validateRequest(expenseValidation.updateExpense),
    expenseController.updateExpense,
);
router.delete("/:id", authorize("EXPENSE_MANAGE"), expenseController.deleteExpense);

export const expenseRoutes = router;
