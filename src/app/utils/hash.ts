import bcrypt from "bcrypt";
import crypto from "crypto";

const SALT_ROUNDS = 12;

// Password / OTP — bcrypt
const hashPassword = (plain: string) => bcrypt.hash(plain, SALT_ROUNDS);

const comparePassword = (plain: string, hashed: string) => bcrypt.compare(plain, hashed);

// Refresh token — SHA-256 (token নিজেই লম্বা random, তাই দ্রুত hash যথেষ্ট)
const sha256 = (value: string) => crypto.createHash("sha256").update(value).digest("hex");

const safeEqual = (a: string, b: string) => {
    const bufA = Buffer.from(a);
    const bufB = Buffer.from(b);
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
};

export const hash = {
    hashPassword,
    comparePassword,
    sha256,
    safeEqual,
};
