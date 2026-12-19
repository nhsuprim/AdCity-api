import crypto from "crypto";

// বিভ্রান্তিকর অক্ষর (0/O, 1/I/L) বাদ
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

/**
 * e.g. CA-261122-7K3P  (CA = Classified Ad, তারপর YYMMDD ঢাকা সময়, শেষে ৪ অক্ষর random)
 */
export const generateOrderNumber = (prefix = "CA") => {
    const ymd = new Date()
        .toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" }) // 2026-11-22
        .slice(2)
        .replace(/-/g, "");

    let rand = "";
    for (let i = 0; i < 4; i++) rand += ALPHABET[crypto.randomInt(ALPHABET.length)];

    return `${prefix}-${ymd}-${rand}`;
};

// ঢাকা সময়ে আজকের তারিখ "YYYY-MM-DD"
export const todayInDhaka = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" });
