import { NextFunction, Request, Response } from "express";
import { ApiError } from "../helpers/ApiError";
import { Permission } from "../shared/permissions";

/**
 * সবগুলো permission লাগবে: authorize("PRODUCT_CREATE")
 * SUPER_ADMIN সব পারে। অবশ্যই authenticate-এর পরে বসাতে হবে।
 */
export const authorize =
    (...required: Permission[]) =>
    (req: Request, _res: Response, next: NextFunction) => {
        const user = req.user;
        if (!user) return next(ApiError.unauthorized("You are not logged in"));
        if (user.type === "SUPER_ADMIN") return next();

        const hasAll = required.every((p) => user.permissions.includes(p));
        if (!hasAll) return next(ApiError.forbidden());

        next();
    };

// যেকোনো একটা permission থাকলেই হবে: authorizeAny("STAFF_CREATE", "STAFF_UPDATE")
export const authorizeAny =
    (...required: Permission[]) =>
    (req: Request, _res: Response, next: NextFunction) => {
        const user = req.user;
        if (!user) return next(ApiError.unauthorized("You are not logged in"));
        if (user.type === "SUPER_ADMIN") return next();

        const hasAny = required.some((p) => user.permissions.includes(p));
        if (!hasAny) return next(ApiError.forbidden());

        next();
    };
