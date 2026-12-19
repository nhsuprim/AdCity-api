import { env } from "../config/env";

/**
 * Admin কিছু বদলালে frontend-এর cache (tag) মুছে দেয়, যাতে site-এ সাথে সাথে নতুন data দেখায়।
 * ব্যর্থ হলেও main কাজ আটকায় না — শুধু log।
 */
export const revalidateFrontend = async (tags: string[]) => {
    if (!env.revalidateSecret) return;

    try {
        const res = await fetch(`${env.clientUrl}/api/revalidate`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "x-revalidate-secret": env.revalidateSecret,
            },
            body: JSON.stringify({ tags }),
            signal: AbortSignal.timeout(5000),
        });

        if (!res.ok) console.error(`⚠️ Revalidate failed (${res.status}) for tags:`, tags);
    } catch (error) {
        console.error("⚠️ Revalidate request error:", (error as Error).message);
    }
};
