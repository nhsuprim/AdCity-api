import express, { Application, Request, Response } from "express";
import cors from "cors";
import helmet from "helmet";
import compression from "compression";
import morgan from "morgan";
import cookieParser from "cookie-parser";
import { env } from "./app/config/env";
import router from "./app/routes";
import { globalErrorHandler } from "./app/middlewares/globalErrorHandler";
import { notFound } from "./app/middlewares/notFound";
import { apiLimiter } from "./app/middlewares/rateLimiter";

const app: Application = express();

// LiteSpeed / Passenger proxy-র পেছনে আসল IP পেতে (rate limit, secure cookie)
app.set("trust proxy", 1);

app.use(helmet());
// JSON উত্তর gzip করে পাঠায় — তালিকা/report অনেক ছোট হয়, তাড়াতাড়ি আসে
app.use(compression({ threshold: 1024 }));
app.use(
    cors({
        origin: (origin, callback) => {
            if (!origin || env.allowedOrigins.includes(origin)) {
                return callback(null, true);
            }
            callback(new Error(`CORS blocked for origin: ${origin}`));
        },
        credentials: true, // cookie পাঠানোর জন্য বাধ্যতামূলক
    }),
);
// production-এ শুধু ভুল (400+) আর ধীর নয় এমন সাধারণ request-এর log বাদ — log file ছোট থাকে
app.use(
    morgan(env.isProduction ? "combined" : "dev", {
        skip: (req, res) => env.isProduction && res.statusCode < 400 && req.method === "GET",
    }),
);
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

app.get("/", (_req: Request, res: Response) => {
    res.status(200).json({ success: true, message: "Server is running 🚀", data: null });
});

app.get("/api/v1/health", (_req: Request, res: Response) => {
    res.status(200).json({
        success: true,
        message: "OK",
        data: { uptime: process.uptime(), timestamp: new Date().toISOString() },
    });
});

app.use("/api/v1", apiLimiter, router);

app.use(notFound);
app.use(globalErrorHandler);

export default app;
