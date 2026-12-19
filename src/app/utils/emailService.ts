import nodemailer from "nodemailer";
import { Resend } from "resend";
import { env } from "../config/env";

/**
 * Email পাঠানোর ব্যবস্থা:
 * 1. RESEND_API_KEY থাকলে Resend দিয়ে
 * 2. Resend ব্যর্থ হলে (বা key না থাকলে) SMTP / Gmail দিয়ে — যাতে OTP কখনো আটকে না যায়
 * 3. দুটোর কোনোটাই না থাকলে development-এ console-এ দেখায়
 */

const resend = env.resend.apiKey ? new Resend(env.resend.apiKey) : null;
const usesTestDomain = /@resend\.dev>?$/i.test(env.resend.from);

const smtpConfigured = Boolean(env.smtp.host && env.smtp.user && env.smtp.pass);

const transporter = smtpConfigured
    ? nodemailer.createTransport({
          host: env.smtp.host,
          port: env.smtp.port,
          secure: env.smtp.port === 465,
          auth: { user: env.smtp.user, pass: env.smtp.pass },
          // সংযোগ না পেলে অনেকক্ষণ আটকে না থেকে ২০ সেকেন্ডে ছেড়ে দেয়
          connectionTimeout: 20_000,
          greetingTimeout: 20_000,
      })
    : null;

type EmailOptions = {
    to: string;
    subject: string;
    html: string;
    text?: string;
};

// Resend-এর error — name দিয়ে কারণ বোঝা যায়
class ResendSendError extends Error {
    constructor(
        message: string,
        public code: string,
        public statusCode: number | null,
    ) {
        super(message);
    }
}

// error থেকে সহজ বাংলা পরামর্শ (Resend ও SMTP দুটোরই)
export const emailHint = (error: unknown) => {
    const e = error as { code?: string; responseCode?: number; statusCode?: number; message?: string };
    const msg = e?.message ?? String(error);

    // ---- Resend ----
    if (/only send testing emails to your own email/i.test(msg)) {
        return 'Resend-এ domain verify না হওয়া পর্যন্ত শুধু আপনার Resend account-এর email-এ পাঠানো যায়। resend.com/domains-এ domain যোগ করে verify করুন, তারপর .env-এ EMAIL_FROM="AdCityBd <noreply@আপনার-domain>" দিন।';
    }
    if (e?.code === "invalid_api_key" || e?.code === "missing_api_key") {
        return "RESEND_API_KEY ভুল — resend.com/api-keys থেকে নতুন key বানিয়ে .env-এ বসান।";
    }
    if (e?.code === "invalid_from_address" || /domain is not verified/i.test(msg)) {
        return "EMAIL_FROM-এর domain Resend-এ verify হয়নি — resend.com/domains-এ verify করুন, নয়তো EMAIL_FROM খালি রাখুন (onboarding@resend.dev)।";
    }
    if (e?.code === "daily_quota_exceeded" || e?.code === "rate_limit_exceeded") {
        return "Resend-এর দৈনিক/মাসিক সীমা শেষ — পরে আবার চেষ্টা হবে, অথবা plan বাড়ান।";
    }

    // ---- SMTP ----
    if (e?.responseCode === 535 || /535|Invalid login|BadCredentials|Username and Password not accepted/i.test(msg)) {
        return "Gmail login হয়নি — SMTP_USER ঠিক আছে কিনা দেখুন, আর SMTP_PASS-এ Google-এর 16 অক্ষরের App Password দিন (সাধারণ Gmail password না)।";
    }
    if (/ETIMEDOUT|ECONNREFUSED|ENOTFOUND|ESOCKET|Greeting never received/i.test(msg)) {
        return "Email server-এ সংযোগ হয়নি — internet / firewall / antivirus দেখুন।";
    }
    return "RESEND_API_KEY / EMAIL_FROM অথবা SMTP_* মানগুলো আবার দেখুন।";
};

// পুরোনো নাম — আগের কোড যেন না ভাঙে
export const smtpHint = emailHint;

const sendWithResend = async (options: EmailOptions) => {
    const { data, error } = await resend!.emails.send({
        from: env.resend.from,
        to: options.to
            .split(",")
            .map((x) => x.trim())
            .filter(Boolean),
        subject: options.subject,
        html: options.html,
        text: options.text,
    });
    if (error) throw new ResendSendError(error.message, error.name, error.statusCode);
    return data?.id;
};

const sendWithSmtp = async (options: EmailOptions) => {
    await transporter!.sendMail({
        from: env.smtp.from,
        to: options.to,
        subject: options.subject,
        html: options.html,
        text: options.text,
    });
};

const sendEmail = async (options: EmailOptions) => {
    if (resend) {
        try {
            const id = await sendWithResend(options);
            console.log(`📧 Email sent (Resend) → ${options.to} (${options.subject}) id=${id}`);
            return;
        } catch (error) {
            console.warn(`⚠️  Resend ব্যর্থ: ${(error as Error).message}`);
            console.warn(`   ↳ ${emailHint(error)}`);
            // SMTP না থাকলে আর উপায় নেই
            if (!transporter) throw error;
            console.warn("   ↳ Gmail (SMTP) দিয়ে পাঠানো হচ্ছে...");
        }
    }

    if (transporter) {
        await sendWithSmtp(options);
        console.log(`📧 Email sent (SMTP) → ${options.to} (${options.subject})`);
        return;
    }

    if (env.isProduction) {
        throw new Error("Email is not configured (RESEND_API_KEY or SMTP)");
    }
    // Development-এ কিছুই না থাকলে console-এ দেখানো হয়
    console.log("📧 [DEV EMAIL]", {
        to: options.to,
        subject: options.subject,
        text: options.text,
    });
};

// server চালুর সময় email ব্যবস্থা পরীক্ষা — ভুল হলেও server চলবে, শুধু সতর্কবার্তা
const verifyEmail = async () => {
    if (resend) {
        console.log(`📧 Email: Resend (from: ${env.resend.from})${transporter ? " — ব্যর্থ হলে Gmail/SMTP" : ""}`);
        if (usesTestDomain) {
            console.warn(
                "⚠️  onboarding@resend.dev দিয়ে শুধু আপনার Resend account-এর email-এ যায়। " +
                    "গ্রাহক/অন্য ঠিকানায় পাঠাতে resend.com/domains-এ domain verify করে EMAIL_FROM বদলান" +
                    (transporter ? " (ততদিন বাকিগুলো Gmail দিয়ে যাবে)।" : "।"),
            );
        }
    }

    if (transporter) {
        try {
            await transporter.verify();
            console.log(`📧 SMTP connected (${env.smtp.user})${resend ? " — backup হিসেবে" : ""}`);
        } catch (error) {
            console.warn(`⚠️  SMTP login ব্যর্থ: ${(error as Error).message}`);
            console.warn(`   ↳ ${emailHint(error)}`);
        }
    }

    if (!resend && !transporter) {
        console.warn("⚠️  RESEND_API_KEY বা SMTP .env-এ নেই — email যাবে না (development-এ console-এ দেখাবে)।");
    }
    if (env.adminNotifyEmails.length === 0) {
        console.warn("⚠️  ADMIN_NOTIFY_EMAIL .env-এ নেই — নতুন অর্ডারের email admin পাবে না।");
    }
};

const otpTemplate = (params: {
    name: string;
    otp: string;
    purpose: "LOGIN" | "RESET_PASSWORD";
    expiresMinutes: number;
}) => {
    const title = params.purpose === "LOGIN" ? "Login verification code" : "Password reset code";

    const html = `
<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;padding:24px;border:1px solid #eee;border-radius:12px">
  <h2 style="margin:0 0 12px">${title}</h2>
  <p>Hi ${params.name},</p>
  <p>Your verification code is:</p>
  <p style="font-size:32px;font-weight:bold;letter-spacing:8px;margin:16px 0">${params.otp}</p>
  <p>This code will expire in ${params.expiresMinutes} minutes.</p>
  <p style="color:#888;font-size:12px">If you did not request this, please ignore this email.</p>
</div>`;

    const text = `${title}: ${params.otp} (expires in ${params.expiresMinutes} minutes)`;

    return { subject: title, html, text };
};

export const emailService = {
    sendEmail,
    verifyEmail,
    // পুরোনো নাম
    verifySmtp: verifyEmail,
    otpTemplate,
};
