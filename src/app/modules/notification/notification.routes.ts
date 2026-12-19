import express from "express";
import { authenticate } from "../../middlewares/authenticate";
import { notificationController } from "./notification.controllers";

const router = express.Router();

// লগইন করা যে কেউ — কী দেখবে সেটা তার permission ঠিক করে
router.use(authenticate);

router.get("/", notificationController.getMine);
router.get("/unread-count", notificationController.getUnreadCount);
router.patch("/read-all", notificationController.markAllRead);
router.patch("/:id/read", notificationController.markRead);

export const notificationRoutes = router;
