// ঢাকার সময় ধরে তারিখের হিসাব — সব module এখান থেকে নেয়

const DAY_MS = 24 * 60 * 60 * 1000;

export const YMD = /^\d{4}-\d{2}-\d{2}$/;
export const YM = /^\d{4}-(0[1-9]|1[0-2])$/;

// "2026-11-28" → সেদিন ঢাকার রাত ১২টা
export const dhakaDay = (ymd: string) => new Date(`${ymd}T00:00:00+06:00`);
export const dhakaNextDay = (ymd: string) => new Date(dhakaDay(ymd).getTime() + DAY_MS);

export const todayYmd = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" });
export const thisMonth = () => todayYmd().slice(0, 7);
export const toYmd = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" });

// "2026-11" → [১ নভেম্বর, ১ ডিসেম্বর)
export const monthRange = (ym: string) => {
    const [y, m] = ym.split("-").map(Number);
    const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
    return { start: dhakaDay(`${ym}-01`), end: dhakaDay(`${next}-01`) };
};

export const prevMonth = (ym: string) => {
    const [y, m] = ym.split("-").map(Number);
    return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
};

export const roundMoney = (n: number) => Math.round(n * 100) / 100;
