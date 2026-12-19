import { IAuthUser } from "./auth";

declare global {
    namespace Express {
        interface Request {
            user?: IAuthUser;
        }
    }
}

export {};
