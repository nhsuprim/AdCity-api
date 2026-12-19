import rateLimit from "express-rate-limit";

const createLimiter = (limit: number, message: string) =>
    rateLimit({
        windowMs: 15 * 60 * 1000, // ১৫ মিনিট
        limit,
        standardHeaders: "draft-7",
        legacyHeaders: false,
        message: { success: false, message },
    });

// সব API-তে সাধারণ সীমা
export const apiLimiter = createLimiter(500, "Too many requests, please try again later");

// Login / OTP-তে কড়া সীমা (brute-force ঠেকাতে)
export const authLimiter = createLimiter(20, "Too many attempts, please try again after 15 minutes");

// Classified অর্ডার জমা / ট্র্যাক — spam ঠেকাতে
export const orderLimiter = createLimiter(15, "Too many requests, please try again after 15 minutes");
