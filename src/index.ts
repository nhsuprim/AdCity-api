import { Server } from "http";
import app from "./app";
import { env } from "./app/config/env";
import { connectDB, prisma } from "./app/config/db";
import { syncPermissions } from "./app/utils/syncPermissions";
import { migrateData } from "./app/utils/migrateData";
import { checkCloudinary } from "./app/helpers/fileUploaders";
import { emailService } from "./app/utils/emailService";
import { startRecycleBinJob } from "./app/jobs/recycleBinJob";

let server: Server;

const bootstrap = async () => {
    try {
        await connectDB();
        // নতুন permission যোগ হলে Roles page-এ আপনা-আপনি দেখাবে (seed না চালালেও)
        await syncPermissions(prisma);
        // পুরোনো business order একাধিক-পত্রিকার নিয়মে (একবারই কাজ করে)
        await migrateData(prisma);
        // অপেক্ষা না করে — শুধু log-এ জানাবে key ঠিক আছে কিনা
        void checkCloudinary();
        void emailService.verifyEmail();
        // Recycle Bin-এর মেয়াদ শেষ হওয়া ফাইল স্থায়ীভাবে মোছা
        startRecycleBinJob();

        server = app.listen(env.port, () => {
            console.log(`🚀 Server running on http://localhost:${env.port}`);
        });
    } catch (error) {
        console.error("❌ Failed to start server:", error);
        process.exit(1);
    }
};

const shutdown = async (signal: string) => {
    console.log(`\n${signal} received. Shutting down...`);
    server?.close(async () => {
        await prisma.$disconnect();
        process.exit(0);
    });
};

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

process.on("unhandledRejection", (reason) => {
    console.error("❌ Unhandled Rejection:", reason);
    server?.close(() => process.exit(1));
});

process.on("uncaughtException", (error) => {
    console.error("❌ Uncaught Exception:", error);
    process.exit(1);
});

bootstrap();

export default app;
