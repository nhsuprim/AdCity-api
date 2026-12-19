import { NextFunction, Request, Response } from "express";
import { sampleAdService } from "./sampleAd.services";
import { sendSuccess } from "../../helpers/ApiResponse";

const addSampleAd = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await sampleAdService.addSampleAd(req);

        return sendSuccess(res, 201, {
            message: "Sample ad added successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const getPublicSampleAds = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await sampleAdService.getPublicSampleAds({
            language: req.query.language as string,
        });

        return sendSuccess(res, 200, {
            message: "Sample ads retrieved successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const getPublicSampleAdBySlug = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await sampleAdService.getPublicSampleAdBySlug(req.params.slug);

        return sendSuccess(res, 200, {
            message: "Sample ad retrieved successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const getAllSampleAds = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { language, search, status } = req.query;

        const result = await sampleAdService.getAllSampleAds({
            language: language as string,
            search: search as string,
            status: status as string,
        });

        return sendSuccess(res, 200, {
            message: "Sample ads retrieved successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const getSampleAdById = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await sampleAdService.getSampleAdById(req.params.id);

        return sendSuccess(res, 200, {
            message: "Sample ad retrieved successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const updateSampleAd = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await sampleAdService.updateSampleAd(req);

        return sendSuccess(res, 200, {
            message: "Sample ad updated successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const updateStatus = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await sampleAdService.updateStatus(req.params.id, req.body.isActive);

        return sendSuccess(res, 200, {
            message: `Sample ad ${result.isActive ? "published" : "hidden"} successfully`,
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const deleteSampleAd = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await sampleAdService.deleteSampleAd(req.params.id);

        return sendSuccess(res, 200, {
            message: "Sample ad deleted successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

export const sampleAdController = {
    addSampleAd,
    getPublicSampleAds,
    getPublicSampleAdBySlug,
    getAllSampleAds,
    getSampleAdById,
    updateSampleAd,
    updateStatus,
    deleteSampleAd,
};
