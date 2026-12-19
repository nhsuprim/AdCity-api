import { NextFunction, Request, Response } from "express";
import { notificationService } from "./notification.services";
import { sendSuccess } from "../../helpers/ApiResponse";
import { IAuthUser } from "../../interface/auth";

type AuthedRequest = Request & { user?: IAuthUser };

const getMine = async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
        const result = await notificationService.getMyNotifications(req.user as IAuthUser, {
            unread: req.query.unread as string,
            before: req.query.before as string,
            limit: req.query.limit as string,
        });
        return sendSuccess(res, 200, { message: "Notifications retrieved successfully", data: result });
    } catch (error) {
        next(error);
    }
};

const getUnreadCount = async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
        const result = await notificationService.getUnreadCount(req.user as IAuthUser);
        return sendSuccess(res, 200, { message: "Unread count retrieved successfully", data: result });
    } catch (error) {
        next(error);
    }
};

const markRead = async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
        const result = await notificationService.markRead(req.user as IAuthUser, req.params.id);
        return sendSuccess(res, 200, { message: "Notification marked as read", data: result });
    } catch (error) {
        next(error);
    }
};

const markAllRead = async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
        const result = await notificationService.markAllRead(req.user as IAuthUser);
        return sendSuccess(res, 200, { message: "All notifications marked as read", data: result });
    } catch (error) {
        next(error);
    }
};

export const notificationController = { getMine, getUnreadCount, markRead, markAllRead };
