import { ClassifiedOrder } from "@prisma/client";
import { env } from "../../config/env";
import { emailService, emailHint } from "../../utils/emailService";

const bn = (n: number) => n.toLocaleString("bn-BD", { maximumFractionDigits: 2 });

const escapeHtml = (s: string) =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const trackUrl = (orderNumber: string) => `${env.clientUrl}/track-order?order=${encodeURIComponent(orderNumber)}`;

const wrap = (body: string) => `
<div style="font-family:Arial,'Noto Sans Bengali',sans-serif;max-width:560px;margin:auto;padding:24px;border:1px solid #e5e7eb;border-radius:12px;color:#111">
${body}
</div>`;

const summaryTable = (o: ClassifiedOrder) => `
<table style="width:100%;border-collapse:collapse;font-size:14px;margin:12px 0">
  <tr><td style="padding:6px 0;color:#666">অর্ডার নম্বর</td><td style="padding:6px 0;text-align:right"><b>${o.orderNumber}</b></td></tr>
  <tr><td style="padding:6px 0;color:#666">পত্রিকা</td><td style="padding:6px 0;text-align:right">${escapeHtml(o.newspaperName)}</td></tr>
  <tr><td style="padding:6px 0;color:#666">শিরোনাম</td><td style="padding:6px 0;text-align:right">${escapeHtml(o.adTitle)}</td></tr>
  <tr><td style="padding:6px 0;color:#666">শব্দ</td><td style="padding:6px 0;text-align:right">${bn(o.wordCount)}</td></tr>
  <tr><td style="padding:6px 0;color:#666">মোট মূল্য</td><td style="padding:6px 0;text-align:right"><b>${bn(o.totalAmount)} টাকা</b></td></tr>
</table>
<div style="background:#f6f6f6;border-radius:8px;padding:12px;font-size:14px;line-height:1.6;white-space:pre-line">${escapeHtml(o.adText)}</div>`;

// গ্রাহককে — শুধু email দিলে
const sendCustomerConfirmation = async (o: ClassifiedOrder) => {
    if (!o.email) return;

    const html = wrap(`
<h2 style="margin:0 0 8px;color:#15803d">আপনার বিজ্ঞাপন জমা হয়েছে ✅</h2>
<p>${o.name ? `প্রিয় ${escapeHtml(o.name)},` : "ধন্যবাদ!"} আপনার শ্রেণীভুক্ত বিজ্ঞাপনটি আমরা পেয়েছি।</p>
${summaryTable(o)}
<p style="font-size:14px">বিকাশে মূল্য পরিশোধ করে Transaction ID জমা দিলে আপনার অর্ডার নিশ্চিত হবে।</p>
<p><a href="${trackUrl(o.orderNumber)}" style="display:inline-block;background:#15803d;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">অর্ডারের অবস্থা দেখুন</a></p>
<p style="font-size:12px;color:#888">অর্ডার দেখতে অর্ডার নম্বর আর আপনার ফোন নম্বর লাগবে।</p>`);

    await emailService.sendEmail({
        to: o.email,
        subject: `বিজ্ঞাপন জমা হয়েছে — ${o.orderNumber}`,
        html,
        text: `আপনার বিজ্ঞাপন জমা হয়েছে। অর্ডার নম্বর: ${o.orderNumber}, মোট: ${o.totalAmount} টাকা। অবস্থা দেখুন: ${trackUrl(o.orderNumber)}`,
    });
};

// Admin-কে — নতুন অর্ডার
const sendAdminNewOrder = async (o: ClassifiedOrder) => {
    if (env.adminNotifyEmails.length === 0) return;

    const html = wrap(`
<h2 style="margin:0 0 8px">নতুন classified অর্ডার</h2>
${summaryTable(o)}
<p style="font-size:14px">
  নাম: ${escapeHtml(o.name ?? "—")}<br/>
  প্রতিষ্ঠান: ${escapeHtml(o.organization ?? "—")}<br/>
  ফোন: ${o.phone}<br/>
  ইমেইল: ${escapeHtml(o.email ?? "—")}<br/>
  ফাইল: ${o.fileUrl ? `${escapeHtml(o.fileName ?? "file")} (admin panel থেকে খুলুন)` : "—"}
</p>
<p><a href="${env.clientUrl}/admin/classified-orders/${o.id}">Admin panel-এ দেখুন</a></p>`);

    await emailService.sendEmail({
        to: env.adminNotifyEmails.join(","),
        subject: `নতুন অর্ডার ${o.orderNumber} — ${o.newspaperName} (${o.totalAmount} টাকা)`,
        html,
        text: `নতুন অর্ডার ${o.orderNumber}, ফোন ${o.phone}, মোট ${o.totalAmount} টাকা`,
    });
};

// Admin-কে — গ্রাহক TrxID দিয়েছে
const sendAdminPaymentSubmitted = async (o: ClassifiedOrder) => {
    if (env.adminNotifyEmails.length === 0) return;

    await emailService.sendEmail({
        to: env.adminNotifyEmails.join(","),
        subject: `পেমেন্ট যাচাই করুন — ${o.orderNumber} (TrxID ${o.bkashTrxId})`,
        html: wrap(`
<h2 style="margin:0 0 8px">বিকাশ পেমেন্ট জমা হয়েছে</h2>
<p>অর্ডার <b>${o.orderNumber}</b> — মোট <b>${bn(o.totalAmount)} টাকা</b><br/>
TrxID: <b>${escapeHtml(o.bkashTrxId ?? "")}</b><br/>ফোন: ${o.phone}</p>
<p>বিকাশ app-এ মিলিয়ে admin panel থেকে PAID করুন।</p>
<p><a href="${env.clientUrl}/admin/classified-orders/${o.id}">অর্ডার খুলুন</a></p>`),
        text: `অর্ডার ${o.orderNumber}-এর TrxID ${o.bkashTrxId} — যাচাই করে PAID করুন`,
    });
};

// email ব্যর্থ হলেও অর্ডার আটকাবে না — শুধু log
const safe = (fn: () => Promise<void>) => {
    fn().catch((error) => {
        console.error("📧 Order email failed:", (error as Error).message);
        console.error(`   ↳ ${emailHint(error)}`);
    });
};

export const orderEmails = {
    notifyNewOrder: (o: ClassifiedOrder) => {
        safe(() => sendCustomerConfirmation(o));
        safe(() => sendAdminNewOrder(o));
    },
    notifyCustomerOnly: (o: ClassifiedOrder) => safe(() => sendCustomerConfirmation(o)),
    notifyPaymentSubmitted: (o: ClassifiedOrder) => safe(() => sendAdminPaymentSubmitted(o)),
};
