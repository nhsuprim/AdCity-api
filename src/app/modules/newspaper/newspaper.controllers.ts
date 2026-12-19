import { NextFunction, Request, Response } from "express";
import { newspaperService } from "./newspaper.services";
import { sendSuccess } from "../../helpers/ApiResponse";

const addNewspaper = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await newspaperService.addNewspaper(req.body, req.user?.id);

        return sendSuccess(res, 201, {
            message: "Newspaper added successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const getPublicNewspapers = async (_req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await newspaperService.getPublicNewspapers();

        return sendSuccess(res, 200, {
            message: "Newspapers retrieved successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const getAllNewspapers = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { search, status } = req.query;

        const result = await newspaperService.getAllNewspapers({
            search: search as string,
            status: status as string,
        });

        return sendSuccess(res, 200, {
            message: "Newspapers retrieved successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const getNewspaperById = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await newspaperService.getNewspaperById(req.params.id);

        return sendSuccess(res, 200, {
            message: "Newspaper retrieved successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const updateNewspaper = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await newspaperService.updateNewspaper(req.params.id, req.body);

        return sendSuccess(res, 200, {
            message: "Newspaper updated successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const updateStatus = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await newspaperService.updateStatus(req.params.id, req.body.isActive);

        return sendSuccess(res, 200, {
            message: `Newspaper ${result.isActive ? "activated" : "hidden"} successfully`,
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const deleteNewspaper = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await newspaperService.deleteNewspaper(req.params.id);

        return sendSuccess(res, 200, {
            message: "Newspaper deleted successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

export const newspaperController = {
    addNewspaper,
    getPublicNewspapers,
    getAllNewspapers,
    getNewspaperById,
    updateNewspaper,
    updateStatus,
    deleteNewspaper,
};
