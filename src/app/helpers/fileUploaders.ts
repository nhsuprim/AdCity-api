import crypto from "crypto";
import multer from "multer";
import sharp from "sharp";
import { v2 as cloudinary, UploadApiResponse } from "cloudinary";
import { env } from "../config/env";
import { ApiError } from "./ApiError";
import { IFile } from "../interface/file";

cloudinary.config({
    cloud_name: env.cloudinary.cloudName,
    api_key: env.cloudinary.apiKey,
    api_secret: env.cloudinary.apiSecret,
});

const ALLOWED_MIME_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

// Memory storage — disk-এ কিছু লেখা হয় না
const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
    fileFilter: (_req, file, cb) => {
        if (ALLOWED_MIME_TYPES.includes(file.mimetype)) return cb(null, true);
        cb(ApiError.badRequest(`Unsupported file type: ${file.mimetype}`));
    },
});

// sharp দিয়ে compress → webp (GIF animation নষ্ট না করতে বাদ)
const compressImage = async (file: IFile) => {
    if (file.mimetype === "image/gif") return file.buffer;

    return sharp(file.buffer)
        .rotate() // EXIF অনুযায়ী ঘোরানো
        .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
        .webp({ quality: 80 })
        .toBuffer();
};

const uploadToCloudinary = async (file: IFile, folder = "uploads"): Promise<UploadApiResponse> => {
    const buffer = await compressImage(file);

    return new Promise((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream({ folder, resource_type: "image" }, (error, result) => {
            if (error || !result) return reject(toUploadError(error, "Image upload failed"));
            resolve(result);
        });
        stream.end(buffer);
    });
};

// Cloudinary-র আসল error শুধু server log-এ; browser পায় সহজ বার্তা
type CloudinaryError = { message?: string; http_code?: number } | undefined;

const toUploadError = (error: CloudinaryError, fallback: string) => {
    const message = error?.message ?? "";
    console.error("☁️  Cloudinary upload error:", message || error);

    const isAuthProblem =
        error?.http_code === 401 || /invalid signature|invalid api_key|api_secret|unknown api key/i.test(message);

    if (isAuthProblem) {
        console.error(
            "   ↳ .env-এর CLOUDINARY_CLOUD_NAME / CLOUDINARY_API_KEY / CLOUDINARY_API_SECRET মিলছে না। " +
                "Cloudinary dashboard → Settings → API Keys থেকে একই account-এর তিনটা মান আবার কপি করুন, তারপর server restart দিন।",
        );
        return ApiError.internal("File upload is not available right now. Please try again later.");
    }

    return ApiError.internal(fallback);
};

// server চালুর সময় Cloudinary-র key ঠিক আছে কিনা দেখা (ভুল হলেও server চলবে, শুধু সতর্কবার্তা)
export const checkCloudinary = async () => {
    const { cloudName, apiKey, apiSecret } = env.cloudinary;
    if (!cloudName || !apiKey || !apiSecret) {
        console.warn("⚠️  Cloudinary .env-এ নেই — ছবি/ফাইল upload কাজ করবে না।");
        return;
    }
    try {
        // signed API call — secret ভুল হলে এখানেই ধরা পড়ে
        await cloudinary.api.resources({ max_results: 1 });
        console.log("☁️  Cloudinary connected");
    } catch (error) {
        const e = error as { error?: { message?: string; http_code?: number } };
        console.warn(
            `⚠️  Cloudinary key ঠিক নেই (${e.error?.message ?? (error as Error).message}) — ` +
                "Settings → API Keys থেকে cloud name, API key, API secret একই account থেকে কপি করুন।",
        );
    }
};

const deleteFromCloudinary = async (publicIds: string[]) => {
    if (!publicIds.length) return;
    try {
        await cloudinary.api.delete_resources(publicIds);
    } catch (error) {
        console.error("Cloudinary delete failed:", error);
    }
};

export const fileUploader = {
    upload,
    uploadToCloudinary,
    deleteFromCloudinary,
};

// ================= Document upload (অর্ডারের ফাইল) =================
// pdf, ছবি, Word — ছবি compress হয় না (আসল ফাইলই পত্রিকায় যাবে)

export const DOCUMENT_MIME_TYPES: Record<string, string> = {
    "application/pdf": "PDF",
    "image/jpeg": "JPG",
    "image/png": "PNG",
    "image/webp": "WEBP",
    "application/msword": "DOC",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "DOCX",
};

const documentUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
    fileFilter: (_req, file, cb) => {
        if (DOCUMENT_MIME_TYPES[file.mimetype]) return cb(null, true);
        cb(ApiError.badRequest("Only PDF, JPG, PNG, WEBP, DOC or DOCX files are allowed"));
    },
});

// ছবি → "image"; PDF ও Word → "raw"
// (free Cloudinary account "image" হিসেবে রাখা PDF খুলতে দেয় না — "deny or ACL failure";
//  "raw" ফাইল সরাসরি খোলে/ডাউনলোড হয়)
const uploadDocumentToCloudinary = (file: IFile, folder = "documents"): Promise<UploadApiResponse> => {
    const isImage = file.mimetype.startsWith("image/");
    const ext = (file.originalname.split(".").pop() ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

    // ফাইলের নাম link-এ রাখা (বাংলা/বিশেষ অক্ষর বাদ) + random অংশ যেন একই নাম না হয়
    const base =
        file.originalname
            .replace(/\.[^.]+$/, "")
            .normalize("NFKD")
            .replace(/[^\w-]+/g, "-")
            .replace(/^-+|-+$/g, "")
            .slice(0, 40) || "file";
    const unique = crypto.randomBytes(3).toString("hex");

    return new Promise((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
            isImage
                ? { folder, resource_type: "image", public_id: `${base}-${unique}` }
                : // raw ফাইলে extension public_id-এর অংশ — তবেই link .pdf / .docx দিয়ে শেষ হয়
                  { folder, resource_type: "raw", public_id: `${base}-${unique}${ext ? `.${ext}` : ""}` },
            (error, result) => {
                if (error || !result) return reject(toUploadError(error, "File upload failed"));
                resolve(result);
            },
        );
        stream.end(file.buffer);
    });
};

// Free Cloudinary account PDF/ZIP-এর public link খুলতে দেয় না ("deny or ACL failure")।
// তাই admin-এর জন্য API দিয়ে অল্প সময়ের signed download link — setting ছাড়াই কাজ করে,
// আর গ্রাহকের ফাইল public link জানলেও কেউ খুলতে পারে না।
const getPrivateFileUrl = (file: {
    publicId: string;
    resourceType?: string | null;
    fileName?: string | null;
    mimeType?: string | null;
}) => {
    const resourceType = file.resourceType === "raw" ? "raw" : "image";
    const isPdf = file.mimeType === "application/pdf" || /\.pdf$/i.test(file.fileName ?? "");

    // raw ফাইলে extension public_id-এর ভেতরেই; image হিসেবে রাখা পুরোনো PDF-এর format "pdf"
    const format = resourceType === "raw" ? "" : isPdf ? "pdf" : (file.fileName?.split(".").pop() ?? "").toLowerCase();

    return cloudinary.utils.private_download_url(file.publicId, format, {
        resource_type: resourceType,
        type: "upload",
        expires_at: Math.floor(Date.now() / 1000) + 10 * 60, // ১০ মিনিট
    });
};

// Cloudinary থেকে স্থায়ীভাবে মোছা ("not found" মানে আগেই নেই — সেটাও ঠিক আছে)
const destroyDocument = async (publicId: string, resourceType?: string | null) => {
    const result = await cloudinary.uploader.destroy(publicId, {
        resource_type: resourceType === "raw" ? "raw" : "image",
        invalidate: true,
    });
    if (result?.result !== "ok" && result?.result !== "not found") {
        throw new Error(`Cloudinary delete failed: ${JSON.stringify(result)}`);
    }
};

export const documentUploader = {
    upload: documentUpload,
    uploadToCloudinary: uploadDocumentToCloudinary,
    getPrivateFileUrl,
    destroyDocument,
};
