import express, { Router } from "express";
import { authRoutes } from "../modules/auth/auth.routes";
import { roleRoutes } from "../modules/role/role.routes";
import { userRoutes } from "../modules/user/user.routes";
import { sampleAdRoutes } from "../modules/sampleAd/sampleAd.routes";
import { newspaperRoutes } from "../modules/newspaper/newspaper.routes";
import { classifiedOrderRoutes } from "../modules/classifiedOrder/classifiedOrder.routes";
import { adOrderRoutes } from "../modules/adOrder/adOrder.routes";
import { notificationRoutes } from "../modules/notification/notification.routes";
import { staffBonusRoutes } from "../modules/staffBonus/staffBonus.routes";
import { expenseRoutes } from "../modules/expense/expense.routes";
import { salaryRoutes } from "../modules/salary/salary.routes";
import { siteRoutes } from "../modules/site/site.routes";
import { billRoutes } from "../modules/bill/bill.routes";
import { displayRequestRoutes } from "../modules/displayRequest/displayRequest.routes";
import { dashboardRoutes } from "../modules/dashboard/dashboard.routes";

const router = express.Router();

const moduleRoutes: { path: string; route: Router }[] = [
    {
        path: "/auth",
        route: authRoutes,
    },
    {
        path: "/roles",
        route: roleRoutes,
    },
    {
        path: "/users",
        route: userRoutes,
    },
    {
        path: "/sample-ads",
        route: sampleAdRoutes,
    },
    {
        path: "/newspapers",
        route: newspaperRoutes,
    },
    {
        path: "/classified-orders",
        route: classifiedOrderRoutes,
    },
    {
        path: "/business-orders",
        route: adOrderRoutes,
    },
    {
        path: "/notifications",
        route: notificationRoutes,
    },
    {
        path: "/staff-bonus",
        route: staffBonusRoutes,
    },
    {
        path: "/expenses",
        route: expenseRoutes,
    },
    {
        path: "/salary",
        route: salaryRoutes,
    },
    {
        path: "/site",
        route: siteRoutes,
    },
    {
        path: "/bills",
        route: billRoutes,
    },
    {
        path: "/display-requests",
        route: displayRequestRoutes,
    },
    {
        path: "/dashboard",
        route: dashboardRoutes,
    },
];

moduleRoutes.forEach((route) => router.use(route.path, route.route));

export default router;
