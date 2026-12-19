import { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import { Prisma } from "@prisma/client";
import { JsonWebTokenError, TokenExpiredError } from "jsonwebtoken";
import { MulterError } from "multer";
import { ApiError } from "../helpers/ApiError";
import { env } from "../config/env";

interface IErrorDetail {
    path: string;
    message: string;
}

export const globalErrorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
    let statusCode = 500;
    let message = "Something went wrong";
    let errors: IErrorDetail[] | unknown = undefined;

    if (err instanceof ApiError) {
        statusCode = err.statusCode;
        message = err.message;
        errors = err.errors;
    } else if (err instanceof ZodError) {
        statusCode = 400;
        message = "Validation failed";
        errors = err.issues.map((issue) => ({
            path: issue.path.join("."),
            message: issue.message,
        }));
    } else if (err instanceof TokenExpiredError) {
        statusCode = 401;
        message = "Session expired";
    } else if (err instanceof JsonWebTokenError) {
        statusCode = 401;
        message = "Invalid token";
    } else if (err instanceof MulterError) {
        statusCode = 400;
        message = err.code === "LIMIT_FILE_SIZE" ? "File is too large" : err.message;
    } else if (err instanceof Prisma.PrismaClientKnownRequestError) {
        switch (err.code) {
            case "P2002": {
                statusCode = 409;
                const target = (err.meta?.target as string | string[]) ?? "field";
                message = `Duplicate value for ${Array.isArray(target) ? target.join(", ") : target}`;
                break;
            }
            case "P2025":
                statusCode = 404;
                message = "Record not found";
                break;
            case "P2023":
                statusCode = 400;
                message = "Invalid ID format";
                break;
            default:
                statusCode = 400;
                message = "Database request error";
        }
    } else if (err instanceof Prisma.PrismaClientValidationError) {
        statusCode = 400;
        message = "Invalid data sent to database";
    } else if (err instanceof SyntaxError && "body" in err) {
        // ভাঙা JSON body বা req.body.data
        statusCode = 400;
        message = "Invalid JSON payload";
    } else if (err instanceof Error) {
        message = err.message;
    }

    if (statusCode >= 500) console.error("🔥", err);

    res.status(statusCode).json({
        success: false,
        message,
        data: null,
        ...(errors ? { errors } : {}),
        ...(env.isProduction ? {} : { stack: err?.stack }),
    });
};
