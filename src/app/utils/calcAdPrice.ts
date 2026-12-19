/**
 * শ্রেণীভুক্ত বিজ্ঞাপনের দাম — পরে অর্ডার নেওয়ার সময় backend এটা দিয়েই আবার হিসাব করবে
 * (browser থেকে আসা দাম কখনো বিশ্বাস করা হবে না)।
 * frontend-এর src/lib/calcAdPrice.ts-এ হুবহু একই হিসাব আছে।
 */
export interface IPriceRule {
    baseWords: number;
    basePrice: number;
    extraWordPrice: number;
    vatPercent: number | null;
    maxWords: number;
}

export const countWords = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;

export const calcAdPrice = (rule: IPriceRule, words: number) => {
    if (words <= 0) {
        return { words: 0, extraWords: 0, subtotal: 0, vat: 0, total: 0, isOverLimit: false };
    }

    const extraWords = Math.max(0, words - rule.baseWords);
    const subtotal = rule.basePrice + extraWords * rule.extraWordPrice;
    const vat = rule.vatPercent ? (subtotal * rule.vatPercent) / 100 : 0;
    // দশমিক এলে উপরের দিকে পূর্ণ টাকা
    const total = Math.ceil(subtotal + vat);

    return { words, extraWords, subtotal, vat, total, isOverLimit: words > rule.maxWords };
};
