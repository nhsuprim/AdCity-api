import crypto from "crypto";

// ৬ সংখ্যার OTP (crypto দিয়ে, Math.random না)
export const generateOtp = (length = 6) => {
    const max = 10 ** length;
    return crypto.randomInt(0, max).toString().padStart(length, "0");
};
