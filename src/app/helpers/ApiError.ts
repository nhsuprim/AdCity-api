export class ApiError extends Error {
    public readonly statusCode: number;
    public readonly errors?: unknown;

    constructor(statusCode: number, message: string, errors?: unknown) {
        super(message);
        this.statusCode = statusCode;
        this.errors = errors;
        Object.setPrototypeOf(this, ApiError.prototype);
        Error.captureStackTrace?.(this, this.constructor);
    }

    static badRequest(message = "Bad request", errors?: unknown) {
        return new ApiError(400, message, errors);
    }

    static unauthorized(message = "Unauthorized") {
        return new ApiError(401, message);
    }

    static forbidden(message = "You do not have permission to perform this action") {
        return new ApiError(403, message);
    }

    static notFound(message = "Resource not found") {
        return new ApiError(404, message);
    }

    static conflict(message = "Resource already exists") {
        return new ApiError(409, message);
    }

    static tooManyRequests(message = "Too many requests, please try again later") {
        return new ApiError(429, message);
    }

    static internal(message = "Internal server error") {
        return new ApiError(500, message);
    }
}
