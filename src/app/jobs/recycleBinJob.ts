import { classifiedOrderService } from "../modules/classifiedOrder/classifiedOrder.services";
import { notificationService } from "../modules/notification/notification.services";

const HOUR_MS = 60 * 60 * 1000;
let running = false;

// একসাথে দুবার না চলে
const run = async () => {
    if (running) return;
    running = true;
    try {
        await classifiedOrderService.purgeExpiredFiles();
    } catch (error) {
        console.error("🗑️  Recycle Bin job failed:", (error as Error).message);
    }
    // 🔔 ১, ২, ৩… মাস ধরে বাকি থাকা অর্ডারের notification
    try {
        const created = await notificationService.checkDueOrders();
        if (created) console.log(`🔔 ${created} due-payment notification(s) created`);
    } catch (error) {
        console.error("🔔 Due-payment check failed:", (error as Error).message);
    } finally {
        running = false;
    }
};

/**
 * Recycle Bin-এর মেয়াদ (মোছার তারিখ + RECYCLE_BIN_DAYS দিন) এসে যাওয়া ফাইল স্থায়ীভাবে মোছে।
 * server চালুর ১ মিনিট পর একবার, তারপর প্রতি ঘণ্টায়।
 * (server বন্ধ থাকলে পরের বার চালু হলেই বাকিগুলো মুছে ফেলে)
 */
export const startRecycleBinJob = () => {
    setTimeout(run, 60 * 1000).unref();
    setInterval(run, HOUR_MS).unref();
};
