import { Response } from "express";

export interface IMeta {
    page: number;
    limit: number;
    total: number;
    totalPages?: number;
    [extra: string]: unknown; // যেমন byStatus, payableSum
}

interface ISuccessPayload<T> {
    message: string;
    data?: T;
    meta?: IMeta;
}

export const sendSuccess = <T>(res: Response, statusCode: number, payload: ISuccessPayload<T>) => {
    return res.status(statusCode).json({
        success: true,
        message: payload.message,
        ...(payload.meta ? { meta: payload.meta } : {}),
        data: payload.data ?? null,
    });
};
