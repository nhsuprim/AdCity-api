import { NextFunction, Request, Response } from "express";
import { AnyZodObject, ZodEffects } from "zod";

type Schema = AnyZodObject | ZodEffects<AnyZodObject>;

/**
 * JSON body-র route-এ ব্যবহার করুন: validateRequest(authValidation.login)
 * (multipart/form-data route-এ আগের মতো req.body.data parse করবেন)
 */
export const validateRequest = (schema: Schema) => (req: Request, _res: Response, next: NextFunction) => {
    try {
        req.body = schema.parse(req.body);
        next();
    } catch (error) {
        next(error);
    }
};
