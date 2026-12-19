/**
 * বাংলা সহ যেকোনো ভাষার জন্য slug।
 * "বাড়ি ভাড়া" → "বাড়ি-ভাড়া", "To-Let (Flat)" → "to-let-flat"
 * \p{M} রাখা হয়েছে যাতে বাংলা কার/ফলা (া, ি, ্ ইত্যাদি) মুছে না যায়।
 */
export const slugify = (text: string) =>
    text
        .normalize("NFC")
        .toLowerCase()
        .trim()
        .replace(/[\/|&+]/g, " ") // "পাত্র/পাত্রী" → "পাত্র পাত্রী"
        .replace(/[^\p{L}\p{M}\p{N}\s-]/gu, "") // চিহ্ন বাদ (। , ( ) ইত্যাদি)
        .replace(/[\s_]+/g, "-")
        .replace(/-+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 80);
