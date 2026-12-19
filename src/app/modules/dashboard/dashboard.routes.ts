import express, { NextFunction, Request, Response } from "express";
import { dashboardService } from "./dashboard.services";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { sendSuccess } from "../../helpers/ApiResponse";
import { IAuthUser } from "../../interface/auth";

const router = express.Router();

// এক নজরে হিসাব — ভেতরের প্রতিটা অংশ নিজের permission দেখে
router.get(
    "/summary",
    authenticate,
    authorize("DASHBOARD_VIEW"),
    async (req: Request & { user?: IAuthUser }, res: Response, next: NextFunction) => {
        try {
            const data = await dashboardService.getSummary(req.user as IAuthUser);
            return sendSuccess(res, 200, { message: "Dashboard retrieved successfully", data });
        } catch (error) {
            next(error);
        }
    },
);

export const dashboardRoutes = router;
