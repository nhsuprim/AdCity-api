import dotenv from "dotenv";
import path from "path";
import { z } from "zod";

dotenv.config({ path: path.join(process.cwd(), ".env") });

// সামনে-পেছনের space আর "..." / '...' বাদ
const cleanString = z
    .string()
    .default("")
    .transform((v) =>
        v
            .trim()
            .replace(/^(["'])(.*)\1$/, "$2")
            .trim(),
    );

// "My Shop <no-reply@example.com>" → Gmail হলে "My Shop <smtp_user@gmail.com>"
const buildFrom = (from: string, user: string, host: string) => {
    if (!user) return from || "no-reply@example.com";
    const name = from.match(/^\s*"?([^"<]*?)"?\s*</)?.[1]?.trim();
    if (/gmail\.com$/i.test(host) || !from) return name ? `"${name}" <${user}>` : user;
    return from;
};

const envSchema = z.object({
    NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
    PORT: z.coerce.number().default(5000),
    DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
    CLIENT_URL: z.string().min(1, "CLIENT_URL is required"),

    JWT_ACCESS_SECRET: z.string().min(32),
    JWT_REFRESH_SECRET: z.string().min(32),
    JWT_ACCESS_EXPIRES_IN: z.string().default("15m"),
    JWT_REFRESH_EXPIRES_IN: z.string().default("30d"), // পুরোনো — এখন SESSION_IDLE_DAYS
    // এত দিন একদম ব্যবহার না হলে logout; নিয়মিত ব্যবহার করলে কখনো না
    SESSION_IDLE_DAYS: z.coerce.number().int().min(1).max(365).default(30),
    // OTP দিয়ে login করা device এত দিন মনে থাকে (ব্যবহার করলে বাড়ে)
    TRUSTED_DEVICE_DAYS: z.coerce.number().int().min(1).max(730).default(180),

    // backend → frontend cache refresh (/api/revalidate) — দুই দিকে একই মান
    REVALIDATE_SECRET: z.string().default(""),

    COOKIE_SAME_SITE: z.enum(["lax", "strict", "none"]).default("lax"),

    // Resend (https://resend.com) — থাকলে email এটা দিয়েই যায়; ব্যর্থ হলে SMTP (Gmail) দিয়ে
    RESEND_API_KEY: cleanString,
    // Resend-এর "from" — domain verify না হওয়া পর্যন্ত onboarding@resend.dev
    EMAIL_FROM: cleanString,

    SMTP_HOST: cleanString,
    SMTP_PORT: z.coerce.number().default(465),
    SMTP_USER: cleanString,
    SMTP_PASS: cleanString,
    SMTP_FROM: cleanString,
    // নতুন অর্ডারের খবর যাবে — একাধিক হলে কমা দিয়ে
    ADMIN_NOTIFY_EMAIL: z.string().default(""),

    OTP_EXPIRES_MINUTES: z.coerce.number().default(5),
    OTP_MAX_ATTEMPTS: z.coerce.number().default(5),
    OTP_RESEND_COOLDOWN_SECONDS: z.coerce.number().default(60),

    // .env-এ ভুল করে space বা "quote" থাকলে signature ভুল হয় — তাই পরিষ্কার করে নেওয়া
    CLOUDINARY_CLOUD_NAME: cleanString,
    CLOUDINARY_API_KEY: cleanString,
    CLOUDINARY_API_SECRET: cleanString,

    // অর্ডারের মোছা ফাইল Recycle Bin-এ কত দিন থাকবে (মোছার তারিখ থেকে গুনে)
    RECYCLE_BIN_DAYS: z.coerce.number().int().min(1).default(8),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
    console.error("❌ Invalid environment variables:");
    console.error(parsed.error.flatten().fieldErrors);
    process.exit(1);
}

const e = parsed.data;

export const env = {
    nodeEnv: e.NODE_ENV,
    isProduction: e.NODE_ENV === "production",
    port: e.PORT,
    databaseUrl: e.DATABASE_URL,

    clientUrl: e.CLIENT_URL.split(",")[0].trim(),
    allowedOrigins: e.CLIENT_URL.split(",").map((url) => url.trim()),

    jwt: {
        accessSecret: e.JWT_ACCESS_SECRET,
        refreshSecret: e.JWT_REFRESH_SECRET,
        accessExpiresIn: e.JWT_ACCESS_EXPIRES_IN,
        refreshExpiresIn: `${e.SESSION_IDLE_DAYS}d`,
    },

    cookie: {
        sameSite: e.COOKIE_SAME_SITE,
    },

    revalidateSecret: e.REVALIDATE_SECRET,
    session: {
        idleDays: e.SESSION_IDLE_DAYS,
        trustedDeviceDays: e.TRUSTED_DEVICE_DAYS,
    },

    adminNotifyEmails: e.ADMIN_NOTIFY_EMAIL.split(",")
        .map((x) => x.trim())
        .filter(Boolean),

    resend: {
        apiKey: e.RESEND_API_KEY,
        from: e.EMAIL_FROM || "AdCityBd <onboarding@resend.dev>",
    },

    smtp: {
        host: e.SMTP_HOST,
        port: e.SMTP_PORT,
        user: e.SMTP_USER,
        // Gmail App Password "abcd efgh ijkl mnop" — space ছাড়া পাঠানো নিরাপদ
        pass: /gmail\.com$/i.test(e.SMTP_HOST) ? e.SMTP_PASS.replace(/\s+/g, "") : e.SMTP_PASS,
        // Gmail অন্য ঠিকানা থেকে পাঠাতে দেয় না — তাই from-এর ঠিকানা SMTP_USER-ই
        from: buildFrom(e.SMTP_FROM, e.SMTP_USER, e.SMTP_HOST),
    },

    otp: {
        expiresMinutes: e.OTP_EXPIRES_MINUTES,
        maxAttempts: e.OTP_MAX_ATTEMPTS,
        resendCooldownSeconds: e.OTP_RESEND_COOLDOWN_SECONDS,
    },

    recycleBinDays: e.RECYCLE_BIN_DAYS,

    cloudinary: {
        cloudName: e.CLOUDINARY_CLOUD_NAME,
        apiKey: e.CLOUDINARY_API_KEY,
        apiSecret: e.CLOUDINARY_API_SECRET,
    },
} as const;
